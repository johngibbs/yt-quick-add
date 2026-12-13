import { sameOrigin } from "./origin";

/** HttpOnly session cookie. The extension reads it with the cookies permission; page script cannot. */
export const SESSION_COOKIE = "quickadd_session";

/** Returned only to a caller that already presented the sealed session, when that seal changed. */
export const SESSION_HEADER = "X-Quickadd-Session";

const BEARER = /^Bearer\s+([A-Za-z0-9_-]{16,8192})$/;

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  return BEARER.exec(header.trim())?.[1] ?? null;
}

export function extensionPage(request: Request): boolean {
  const origin = request.headers.get("origin") ?? "";
  return origin.startsWith("chrome-extension://");
}

/**
 * Website actions must be same-origin. The extension may call too: either with the
 * sealed session, or with no session at all (sample mode). A foreign website still cannot.
 */
export function actionAllowed(request: Request): boolean {
  return sameOrigin(request) || bearerToken(request) !== null || extensionPage(request);
}

/** Cookie sessions stay on same-origin requests. Extension requests must present the seal. */
export function sessionSource(request: Request): "bearer" | "cookie" | "none" {
  if (bearerToken(request)) return "bearer";
  if (sameOrigin(request)) return "cookie";
  return "none";
}
