import { SESSION_COOKIE, SESSION_HEADER } from "@/lib/extension-auth";
import { selectSessionCookie, shouldRefreshForCookieChange, type SessionCookieView } from "@/lib/extension-session-cookie";
import { readSidePanelClipboard } from "@/lib/read-clipboard";
import { APP_ORIGIN } from "./config";
import type { QuickAddClient } from "@/ui/client";

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

type Browser = typeof chrome;
type PartitionKey = chrome.cookies.CookiePartitionKey;

let sealCache: string | null | undefined;
let activeCookie: SessionCookieView | null = null;
let readGeneration = 0;
let slidAt = 0;
const listeners = new Set<() => void>();

function cookiesBrowser(): Browser | null {
  if (typeof chrome === "undefined" || !chrome.cookies) return null;
  return chrome;
}

function tabsBrowser(): Browser | null {
  if (typeof chrome === "undefined" || !chrome.tabs) return null;
  return chrome;
}

function appHost(): string {
  return new URL(APP_ORIGIN).hostname;
}

function appSite(): string {
  return new URL(APP_ORIGIN).origin;
}

async function ignoreCookieMiss(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch {
    // This browser rejected the partition key, or the host is not permitted.
  }
}

/**
 * The hosted session cookie is first-party and unpartitioned. Listing by name
 * does not depend on a URL match. The URL lookup and the partition lookups are
 * extra copies of the same jar; a browser that rejects a partition key is ignored.
 * Localhost stays unpartitioned, and the host filter keeps it separate from the
 * hosted cookie.
 */
async function collectSessionCookies(api: Browser): Promise<chrome.cookies.Cookie[]> {
  const url = `${APP_ORIGIN}/`;
  const host = appHost();
  const origin = appSite();
  const found: chrome.cookies.Cookie[] = [];
  const add = (cookie: chrome.cookies.Cookie | null | undefined) => {
    if (cookie) found.push(cookie);
  };
  const addAll = (cookies: chrome.cookies.Cookie[] | null | undefined) => {
    if (cookies) found.push(...cookies);
  };

  await ignoreCookieMiss(async () => addAll(await api.cookies.getAll({ name: SESSION_COOKIE })));
  await ignoreCookieMiss(async () => addAll(await api.cookies.getAll({ domain: host, name: SESSION_COOKIE })));
  await ignoreCookieMiss(async () => add(await api.cookies.get({ url, name: SESSION_COOKIE })));
  await ignoreCookieMiss(async () => {
    addAll(await api.cookies.getAll({ url, name: SESSION_COOKIE, partitionKey: {} }));
  });
  await ignoreCookieMiss(async () => {
    addAll(await api.cookies.getAll({ domain: host, name: SESSION_COOKIE, partitionKey: {} }));
  });

  const partitions: PartitionKey[] = [
    { topLevelSite: origin },
    { topLevelSite: origin, hasCrossSiteAncestor: false },
    { topLevelSite: origin, hasCrossSiteAncestor: true },
  ];
  for (const partitionKey of partitions) {
    await ignoreCookieMiss(async () => add(await api.cookies.get({ url, name: SESSION_COOKIE, partitionKey })));
  }
  return found;
}

async function readCookie(): Promise<string | null> {
  const api = cookiesBrowser();
  if (!api) return null;
  const selected = selectSessionCookie(await collectSessionCookies(api), appHost(), appSite());
  activeCookie = selected;
  return selected?.value ?? null;
}

function partitionForWrite(): PartitionKey | undefined {
  const key = activeCookie?.partitionKey;
  if (!key?.topLevelSite) return undefined;
  return key;
}

async function writeCookie(value: string): Promise<void> {
  const api = cookiesBrowser();
  if (!api) return;
  const partitionKey = partitionForWrite();
  await ignoreCookieMiss(async () => {
    await api.cookies.set({
      url: `${APP_ORIGIN}/`,
      name: SESSION_COOKIE,
      value,
      path: "/",
      secure: APP_ORIGIN.startsWith("https:"),
      httpOnly: true,
      sameSite: "lax",
      expirationDate: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
      ...(partitionKey ? { partitionKey } : {}),
    });
  });
}

async function currentSeal(): Promise<string | null> {
  if (sealCache !== undefined) return sealCache;
  const generation = readGeneration;
  const value = await readCookie();
  if (generation !== readGeneration) return currentSeal();
  sealCache = value;
  return value;
}

function rememberSeal(value: string | null) {
  sealCache = value;
  if (!value) activeCookie = null;
}

function notify() {
  for (const listener of listeners) listener();
}

function watchCookies() {
  const api = cookiesBrowser();
  if (!api) return;
  api.cookies.onChanged.addListener((change) => {
    if (!shouldRefreshForCookieChange(change, appHost(), appSite(), sealCache)) return;
    readGeneration += 1;
    sealCache = undefined;
    activeCookie = null;
    notify();
  });
}

watchCookies();

async function extensionFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  const seal = await currentSeal();
  if (seal) headers.set("Authorization", `Bearer ${seal}`);
  const response = await fetch(`${APP_ORIGIN}${path}`, {
    ...init,
    headers,
    // A panel GET has no Origin and Sec-Fetch-Site: none. This app already
    // treats that as a cookie session. Include sends the first-party cookie.
    // The bearer still covers playlist changes: those POSTs carry an extension Origin.
    credentials: "include",
  });
  const next = response.headers.get(SESSION_HEADER);
  if (next && next !== seal) {
    rememberSeal(next);
    await writeCookie(next);
    return response;
  }
  if (seal && response.ok && Date.now() - slidAt > 60_000) {
    slidAt = Date.now();
    const current = await readCookie();
    if (current === seal) await writeCookie(seal);
    else if (current) rememberSeal(current);
  }
  return response;
}

async function readCurrentTabUrl(): Promise<string | null> {
  const api = tabsBrowser();
  if (!api?.tabs?.query) return null;
  // The side panel belongs to the browser window. lastFocusedWindow is the
  // tab the user is looking at if focus moved after the panel opened.
  const queries: chrome.tabs.QueryInfo[] = [
    { active: true, lastFocusedWindow: true },
    { active: true, currentWindow: true },
  ];
  for (const query of queries) {
    try {
      const tabs = await api.tabs.query(query);
      const tab = tabs.find((item) => item.url || item.pendingUrl);
      const url = tab?.url || tab?.pendingUrl || "";
      if (url) return url;
    } catch {
      // Try the other window filter.
    }
  }
  return null;
}

export const extensionClient: QuickAddClient = {
  origin: APP_ORIGIN,
  fetch: extensionFetch,
  readClipboard: readSidePanelClipboard,
  readCurrentTabUrl,
  connect() {
    const url = `${APP_ORIGIN}/api/auth/start`;
    const api = tabsBrowser();
    if (api) {
      void api.tabs.create({ url });
      return;
    }
    window.open(url, "_blank", "noopener");
  },
  subscribeAuth(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  async onSignedOut() {
    readGeneration += 1;
    const api = cookiesBrowser();
    rememberSeal(null);
    if (!api) return;
    const cookies = await collectSessionCookies(api);
    const keys = new Map<string, PartitionKey | undefined>();
    keys.set("", undefined);
    for (const cookie of cookies) {
      const key = cookie.partitionKey?.topLevelSite ? JSON.stringify(cookie.partitionKey) : "";
      keys.set(key, cookie.partitionKey?.topLevelSite ? cookie.partitionKey : undefined);
    }
    await Promise.all(
      [...keys.values()].map((partitionKey) =>
        ignoreCookieMiss(() =>
          api.cookies.remove({
            url: `${APP_ORIGIN}/`,
            name: SESSION_COOKIE,
            ...(partitionKey ? { partitionKey } : {}),
          }),
        ),
      ),
    );
  },
};
