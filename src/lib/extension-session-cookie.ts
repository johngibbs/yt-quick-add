import { SESSION_COOKIE } from "./extension-auth";

/**
 * A session cookie as the extension cookies API reports it.
 * `chrome.cookies.get` without a partition key only returns unpartitioned cookies.
 * The hosted app is HTTPS, so the browser can store `fanout_session` in a partition
 * (the page still sends it on a first-party load). Localhost is HTTP, so its cookie
 * cannot be partitioned and stays in the unpartitioned jar.
 */
export type SessionCookieView = {
  name: string;
  domain: string;
  value: string;
  hostOnly?: boolean;
  partitionKey?: { topLevelSite?: string; hasCrossSiteAncestor?: boolean };
};

export type SessionCookieChange = {
  removed: boolean;
  /** Chrome reports an in-place update as a removal with this cause, then an insert. */
  cause?: string;
  cookie: SessionCookieView;
};

function normalizedHost(value: string): string {
  return value.trim().toLowerCase().replace(/^\./, "");
}

function siteOf(value: string): string | null {
  try {
    return new URL(value).origin.toLowerCase();
  } catch {
    return null;
  }
}

/** Host-only cookies match one host. A domain cookie also matches its subdomains. */
export function cookieCoversHost(cookie: { domain: string; hostOnly?: boolean }, host: string): boolean {
  const raw = cookie.domain.trim().toLowerCase();
  const domain = normalizedHost(raw);
  const target = normalizedHost(host);
  if (!domain || !target) return false;
  const hostOnly = cookie.hostOnly ?? !raw.startsWith(".");
  if (hostOnly) return domain === target;
  return target === domain || target.endsWith(`.${domain}`);
}

function belongsToApp(cookie: SessionCookieView, host: string, origin: string): boolean {
  if (cookie.name !== SESSION_COOKIE || cookie.value.length === 0) return false;
  if (!cookieCoversHost(cookie, host)) return false;
  const topLevelSite = cookie.partitionKey?.topLevelSite;
  if (!topLevelSite) return true;
  const cookieSite = siteOf(topLevelSite);
  const appSite = siteOf(origin);
  return cookieSite !== null && appSite !== null && cookieSite === appSite;
}

/**
 * Pick the seal the open app is using.
 * An unpartitioned cookie wins, which is the localhost jar and what `cookies.get` already returns.
 * When that jar is empty, use the partition for this origin. That is the copy a first-party
 * Partitioned cookie lives in, and the copy `cookies.get` omits.
 */
export function selectSessionCookie<T extends SessionCookieView>(
  cookies: readonly T[],
  host: string,
  origin: string,
): T | null {
  const matches = cookies.filter((cookie) => belongsToApp(cookie, host, origin));
  const unpartitioned = matches.find((cookie) => !cookie.partitionKey?.topLevelSite);
  if (unpartitioned) return unpartitioned;
  const firstParty = matches.find((cookie) => !cookie.partitionKey?.hasCrossSiteAncestor);
  return firstParty ?? matches[0] ?? null;
}

/** True when the panel should read the jar again. Rewrites of the same seal do not. */
export function shouldRefreshForCookieChange(
  change: SessionCookieChange,
  host: string,
  origin: string,
  cachedValue: string | null | undefined,
): boolean {
  if (change.cookie.name !== SESSION_COOKIE) return false;
  if (!cookieCoversHost(change.cookie, host)) return false;
  const topLevelSite = change.cookie.partitionKey?.topLevelSite;
  if (topLevelSite) {
    const cookieSite = siteOf(topLevelSite);
    const appSite = siteOf(origin);
    if (!cookieSite || !appSite || cookieSite !== appSite) return false;
  }
  if (change.removed && change.cause === "overwrite") return false;
  if (!change.removed && cachedValue && change.cookie.value === cachedValue) return false;
  if (!change.removed && change.cookie.value.length === 0) return false;
  return true;
}
