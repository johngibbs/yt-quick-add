import { cookies } from "next/headers";
import { fetchChannel, googleClientSecret, googleConfigured, refreshAccessToken, YoutubeError } from "./google";
import { bearerToken, SESSION_COOKIE, SESSION_HEADER, sessionSource } from "./extension-auth";
import { safeEqual, seal, unseal } from "./seal";

const OAUTH_COOKIE = "quickadd_oauth";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
const OAUTH_MAX_AGE = 60 * 10;

export type Session = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  channelTitle: string;
  channelId: string;
  channelThumbnail?: string;
};

export type RequestSession = {
  session: Session | null;
  nextSeal: string | null;
};

type OauthPending = {
  state: string;
  verifier: string;
  redirectUri?: string;
};

type OpenedSession = {
  session: Session;
  seal: string;
  changed: boolean;
};

const refreshInFlight = new Map<string, Promise<OpenedSession | null>>();

/** True only when Google says this refresh token will not work again. */
export function refreshDropsSession(error: unknown): boolean {
  return error instanceof YoutubeError && error.reason === "invalid_grant";
}

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

function secret(): string | null {
  if (!googleConfigured()) return null;
  return googleClientSecret();
}

export async function saveOauthPending(pending: OauthPending): Promise<void> {
  const key = secret();
  if (!key) return;
  const jar = await cookies();
  jar.set(OAUTH_COOKIE, await seal(pending, key), cookieOptions(OAUTH_MAX_AGE));
}

export async function takeOauthPending(state: string): Promise<OauthPending | null> {
  const key = secret();
  const jar = await cookies();
  const raw = jar.get(OAUTH_COOKIE)?.value;
  jar.set(OAUTH_COOKIE, "", cookieOptions(0));
  if (!key || !raw) return null;
  const pending = await unseal<OauthPending>(raw, key);
  if (!pending?.state || !pending.verifier || !safeEqual(pending.state, state)) return null;
  return pending;
}

export async function saveSession(session: Session): Promise<string | null> {
  const key = secret();
  if (!key) return null;
  const jar = await cookies();
  const sealed = await seal(session, key);
  jar.set(SESSION_COOKIE, sealed, cookieOptions(SESSION_MAX_AGE));
  return sealed;
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", cookieOptions(0));
}

async function cookieRaw(): Promise<string | null> {
  if (!secret()) return null;
  const jar = await cookies();
  return jar.get(SESSION_COOKIE)?.value ?? null;
}

async function slideCookie(raw: string): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, raw, cookieOptions(SESSION_MAX_AGE));
}

async function openSeal(raw: string): Promise<OpenedSession | null> {
  const key = secret();
  if (!key) return null;
  const session = await unseal<Session>(raw, key);
  if (!session?.refreshToken || !session.accessToken) return null;

  if (session.expiresAt > Date.now() + 60_000) {
    return { session, seal: raw, changed: false };
  }

  const token = session.refreshToken;
  const current = refreshInFlight.get(token);
  if (current) return current;
  const pending = refreshExpired(session).finally(() => {
    if (refreshInFlight.get(token) === pending) refreshInFlight.delete(token);
  });
  refreshInFlight.set(token, pending);
  return pending;
}

async function refreshExpired(session: Session): Promise<OpenedSession | null> {
  try {
    const refreshed = await refreshAccessToken(session.refreshToken);
    session.accessToken = refreshed.accessToken;
    session.expiresAt = refreshed.expiresAt;
    if (refreshed.refreshToken) session.refreshToken = refreshed.refreshToken;
    const sealed = await saveSession(session);
    if (!sealed) return null;
    return { session, seal: sealed, changed: true };
  } catch (error) {
    // A timeout, a 500, or a 400 that is not invalid_grant leaves the cookie in place.
    if (refreshDropsSession(error)) await clearSession();
    return null;
  }
}

export async function readSession(): Promise<Session | null> {
  const raw = await cookieRaw();
  if (!raw) return null;
  const opened = await openSeal(raw);
  if (!opened) return null;
  if (!opened.changed) await slideCookie(raw);
  return opened.session;
}

export async function readRequestSession(request: Request): Promise<RequestSession> {
  const token = bearerToken(request);
  if (token) {
    const opened = await openSeal(token);
    if (!opened) return { session: null, nextSeal: null };
    // Leave an unchanged cookie alone. The website may already have a newer seal.
    return { session: opened.session, nextSeal: opened.changed ? opened.seal : null };
  }
  if (sessionSource(request) !== "cookie") return { session: null, nextSeal: null };
  return { session: await readSession(), nextSeal: null };
}

export function withSessionSeal(response: Response, sealValue: string | null): Response {
  if (!sealValue) return response;
  const headers = new Headers(response.headers);
  headers.set(SESSION_HEADER, sealValue);
  return new Response(response.body, { status: response.status, headers });
}

export function jsonWithSession(body: unknown, auth: RequestSession, status = 200): Response {
  return withSessionSeal(Response.json(body, { status }), auth.nextSeal);
}

export async function sessionFromTokens(
  accessToken: string,
  refreshToken: string,
  expiresAt: number,
): Promise<Session> {
  const channel = await fetchChannel(accessToken);
  return {
    accessToken,
    refreshToken,
    expiresAt,
    channelTitle: channel.title,
    channelId: channel.id,
    channelThumbnail: channel.thumbnail ?? "",
  };
}

export async function ensureChannelThumbnail(session: Session): Promise<{ session: Session; seal: string | null }> {
  if (session.channelThumbnail !== undefined) return { session, seal: null };
  try {
    const channel = await fetchChannel(session.accessToken);
    const next = { ...session, channelThumbnail: channel.thumbnail ?? "" };
    const sealed = await saveSession(next);
    return { session: next, seal: sealed };
  } catch {
    return { session, seal: null };
  }
}
