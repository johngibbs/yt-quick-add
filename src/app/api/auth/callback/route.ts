import { NextResponse } from "next/server";
import { exchangeCode, googleConfigured, YoutubeError } from "@/lib/google";
import { requestOrigin, safeCallbackUri } from "@/lib/origin";
import { saveSession, sessionFromTokens, takeOauthPending } from "@/lib/session";

function home(origin: string, auth?: string) {
  const url = new URL("/", origin);
  if (auth) url.searchParams.set("auth", auth);
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const origin = requestOrigin(request);
  if (!googleConfigured()) return home(origin, "unconfigured");

  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    await takeOauthPending("discard");
    return home(origin, oauthError === "access_denied" ? "denied" : "exchange");
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || code.length > 2048 || state.length > 256) {
    return home(origin, "mismatch");
  }

  const pending = await takeOauthPending(state);
  if (!pending) return home(origin, "mismatch");
  const redirectUri = safeCallbackUri(pending.redirectUri, origin);
  const returnOrigin = new URL(redirectUri).origin;

  try {
    const tokens = await exchangeCode(code, redirectUri, pending.verifier);
    if (!tokens.refreshToken) return home(returnOrigin, "exchange");
    const session = await sessionFromTokens(tokens.accessToken, tokens.refreshToken, tokens.expiresAt);
    await saveSession(session);
    return home(returnOrigin);
  } catch (error) {
    if (error instanceof YoutubeError && (error.reason === "accessNotConfigured" || error.status === 403)) {
      return home(returnOrigin, "api");
    }
    return home(returnOrigin, "exchange");
  }
}
