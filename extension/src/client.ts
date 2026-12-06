import { SESSION_COOKIE, SESSION_HEADER } from "@/lib/extension-auth";
import { APP_ORIGIN } from "./config";
import type { FanoutClient } from "@/ui/client";

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

type Browser = typeof chrome;

let sealCache: string | null | undefined;
let present: boolean | null = null;
let readGeneration = 0;
let slidAt = 0;
const listeners = new Set<() => void>();

function browser(): Browser | null {
  if (typeof chrome === "undefined" || !chrome.cookies || !chrome.tabs || !chrome.sidePanel) return null;
  return chrome;
}

function appHost(): string {
  return new URL(APP_ORIGIN).hostname;
}

function cookieMatches(cookie: chrome.cookies.Cookie): boolean {
  return cookie.domain.replace(/^\./, "") === appHost();
}

async function readCookie(): Promise<string | null> {
  const api = browser();
  if (!api) return null;
  const cookie = await api.cookies.get({ url: `${APP_ORIGIN}/`, name: SESSION_COOKIE });
  return cookie?.value || null;
}

async function writeCookie(value: string): Promise<void> {
  const api = browser();
  if (!api) return;
  await api.cookies.set({
    url: `${APP_ORIGIN}/`,
    name: SESSION_COOKIE,
    value,
    path: "/",
    secure: APP_ORIGIN.startsWith("https:"),
    httpOnly: true,
    sameSite: "lax",
    expirationDate: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  });
}

async function currentSeal(): Promise<string | null> {
  if (sealCache !== undefined) return sealCache;
  const generation = readGeneration;
  const value = await readCookie();
  if (generation !== readGeneration) return currentSeal();
  sealCache = value;
  if (present === null) present = Boolean(value);
  return value;
}

function rememberSeal(value: string | null) {
  sealCache = value;
  present = Boolean(value);
}

function notify() {
  for (const listener of listeners) listener();
}

function watchCookies() {
  const api = browser();
  if (!api) return;
  api.cookies.onChanged.addListener((change) => {
    if (change.cookie.name !== SESSION_COOKIE || !cookieMatches(change.cookie)) return;
    const now = !change.removed && change.cookie.value.length > 0;
    if (present === null) {
      present = now;
      if (!now) return;
      readGeneration += 1;
      sealCache = undefined;
      notify();
      return;
    }
    if (present === now) return;
    readGeneration += 1;
    sealCache = undefined;
    present = now;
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
    credentials: "omit",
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

export const extensionClient: FanoutClient = {
  origin: APP_ORIGIN,
  fetch: extensionFetch,
  connect() {
    const url = `${APP_ORIGIN}/api/auth/start`;
    const api = browser();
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
    rememberSeal(null);
    const api = browser();
    if (!api) return;
    await api.cookies.remove({ url: `${APP_ORIGIN}/`, name: SESSION_COOKIE });
  },
};
