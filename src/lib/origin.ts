const APP_HOST_SUFFIX = ".apps.grok.bot";

function isSafeHost(host: string): boolean {
  return /^[a-z0-9.-]+(?::\d{1,5})?$/i.test(host);
}

function isLocalHost(host: string): boolean {
  const name = host.split(":")[0].toLowerCase();
  return name === "localhost" || name === "127.0.0.1" || name === "[::1]";
}

function isPlatformHost(host: string): boolean {
  const name = host.split(":")[0].toLowerCase();
  return name.endsWith(".vercel.app") || name.endsWith(".vercel.sh");
}

function isAppHost(host: string): boolean {
  return host.split(":")[0].toLowerCase().endsWith(APP_HOST_SUFFIX);
}

function hostsFromHeader(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(isSafeHost);
}

function hostFromUrlHeader(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return isSafeHost(url.host) ? url.host : null;
  } catch {
    return null;
  }
}

function originFor(host: string): string {
  return `${isLocalHost(host) ? "http" : "https"}://${host}`;
}

export function requestOrigin(request: Request): string {
  const browserHosts = [
    hostFromUrlHeader(request.headers.get("origin")),
    hostFromUrlHeader(request.headers.get("referer")),
  ].filter((host): host is string => Boolean(host));
  const proxyHosts = [
    ...hostsFromHeader(request.headers.get("x-forwarded-host")),
    ...hostsFromHeader(request.headers.get("host")),
  ];
  const hosts = [...browserHosts, ...proxyHosts];

  const appHost = hosts.find(isAppHost);
  if (appHost) return originFor(appHost);

  const localHost = proxyHosts.find(isLocalHost) ?? hosts.find(isLocalHost);
  if (localHost) return originFor(localHost);

  const externalHost = proxyHosts.find((host) => !isPlatformHost(host));
  if (externalHost) return originFor(externalHost);

  const fallback = proxyHosts[0];
  if (fallback) return originFor(fallback);
  return new URL(request.url).origin;
}

export function callbackUri(origin: string): string {
  return `${origin}/api/auth/callback`;
}

export function safeCallbackUri(value: string | undefined, fallbackOrigin: string): string {
  const fallback = callbackUri(fallbackOrigin);
  if (!value) return fallback;
  try {
    const url = new URL(value);
    const local = isLocalHost(url.host);
    const allowedProtocol = url.protocol === "https:" || (url.protocol === "http:" && local);
    if (!allowedProtocol || url.username || url.password || url.pathname !== "/api/auth/callback") return fallback;
    if (!local && !isAppHost(url.host)) return fallback;
    return `${url.origin}${url.pathname}`;
  } catch {
    return fallback;
  }
}

function originHeaderMatches(request: Request, origin: string): boolean {
  let actual: URL;
  try {
    actual = new URL(origin);
  } catch {
    return false;
  }
  if (actual.origin === requestOrigin(request)) return true;
  const host = actual.host.toLowerCase();
  const upstream = [
    ...hostsFromHeader(request.headers.get("host")),
    ...hostsFromHeader(request.headers.get("x-forwarded-host")),
  ].map((item) => item.toLowerCase());
  return upstream.includes(host) && (isPlatformHost(host) || isLocalHost(host));
}

export function sameOrigin(request: Request): boolean {
  const site = (request.headers.get("sec-fetch-site") || "").toLowerCase();
  if (site === "cross-site" || site === "same-site") return false;

  const origin = request.headers.get("origin");
  if (origin && origin !== "null") return originHeaderMatches(request, origin);

  if (site === "same-origin") return true;
  const method = request.method.toUpperCase();
  return method === "GET" || method === "HEAD";
}
