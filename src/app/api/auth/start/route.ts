import { NextResponse } from "next/server";
import { authorizationUrl, googleConfigured } from "@/lib/google";
import { callbackUri, requestOrigin } from "@/lib/origin";
import { randomToken, sha256Base64Url } from "@/lib/seal";
import { saveOauthPending } from "@/lib/session";

export async function GET(request: Request) {
  const origin = requestOrigin(request);
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL("/?auth=unconfigured", origin));
  }

  const state = randomToken(24);
  const verifier = randomToken(32);
  const redirectUri = callbackUri(origin);
  await saveOauthPending({ state, verifier, redirectUri });
  const challenge = await sha256Base64Url(verifier);
  return NextResponse.redirect(authorizationUrl(redirectUri, state, challenge));
}
