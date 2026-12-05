import { cookies } from "next/headers";
import { fetchChannel, googleClientSecret, googleConfigured, refreshAccessToken, YoutubeError } from "./google";
import { safeEqual, seal, unseal } from "./seal";

const SESSION_COOKIE = "fanout_session";
const OAUTH_COOKIE = "fanout_oauth";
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

type OauthPending = {
  state: string;
  verifier: string;
  redirectUri?: string;
};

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

export async function saveSession(session: Session): Promise<void> {
  const key = secret();
  if (!key) return;
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await seal(session, key), cookieOptions(SESSION_MAX_AGE));
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", cookieOptions(0));
}

export async function readSession(): Promise<Session | null> {
  const key = secret();
  if (!key) return null;
  const jar = await cookies();
  const raw = jar.get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  const session = await unseal<Session>(raw, key);
  if (!session?.refreshToken || !session.accessToken) return null;

  if (session.expiresAt > Date.now() + 60_000) {
    jar.set(SESSION_COOKIE, raw, cookieOptions(SESSION_MAX_AGE));
    return session;
  }

  try {
    const refreshed = await refreshAccessToken(session.refreshToken);
    session.accessToken = refreshed.accessToken;
    session.expiresAt = refreshed.expiresAt;
    if (refreshed.refreshToken) session.refreshToken = refreshed.refreshToken;
    await saveSession(session);
    return session;
  } catch (error) {
    if (error instanceof YoutubeError && (error.status === 400 || error.status === 401)) {
      await clearSession();
    }
    return null;
  }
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

export async function ensureChannelThumbnail(session: Session): Promise<Session> {
  if (session.channelThumbnail !== undefined) return session;
  try {
    const channel = await fetchChannel(session.accessToken);
    const next = { ...session, channelThumbnail: channel.thumbnail ?? "" };
    await saveSession(next);
    return next;
  } catch {
    return session;
  }
}
