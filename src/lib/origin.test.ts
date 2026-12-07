import assert from "node:assert/strict";
import test from "node:test";
import { callbackUri, requestOrigin, safeCallbackUri, sameOrigin } from "./origin";

const VERCEL = "yt-quick-add-apps-grok-example.vercel.app";
const APP = "https://yt-quick-add.apps.grok.bot";

test("uses the public app host instead of the platform host", () => {
  const request = new Request("https://internal.example/api/auth/start", {
    headers: {
      referer: `${APP}/`,
      "x-forwarded-host": VERCEL,
      "x-forwarded-proto": "https",
      host: VERCEL,
    },
  });
  assert.equal(requestOrigin(request), APP);
});

test("does not treat Google's referer as the app origin", () => {
  const request = new Request(`https://${VERCEL}/api/auth/callback`, {
    headers: {
      referer: "https://accounts.google.com/",
      "x-forwarded-host": VERCEL,
      host: VERCEL,
    },
  });
  assert.equal(requestOrigin(request), APP);
  assert.equal(callbackUri(requestOrigin(request)), `${APP}/api/auth/callback`);
});

test("uses the published app when the request only carries the internal Vercel host", () => {
  const deployment = "yt-quick-add-apps-grok-3gwyhqh9o-cursor-user63186133-2z7hpfg0.vercel.app";
  const request = new Request(`https://${deployment}/api/auth/start`, {
    headers: {
      host: deployment,
      "x-forwarded-host": deployment,
      "x-forwarded-proto": "https",
    },
  });
  assert.equal(requestOrigin(request), APP);
  assert.equal(callbackUri(requestOrigin(request)), `${APP}/api/auth/callback`);
  assert.equal(callbackUri(`https://${deployment}`), `${APP}/api/auth/callback`);
});

test("keeps a non-platform host", () => {
  const request = new Request("https://preview.example.com/api/auth/start", {
    headers: { host: "preview.example.com", "x-forwarded-host": "preview.example.com" },
  });
  assert.equal(requestOrigin(request), "https://preview.example.com");
  assert.equal(callbackUri("https://preview.example.com"), "https://preview.example.com/api/auth/callback");
});

test("keeps local development on http localhost", () => {
  const request = new Request("http://127.0.0.1:4317/api/auth/start", {
    headers: { host: "127.0.0.1:4317", referer: "http://127.0.0.1:4317/" },
  });
  assert.equal(requestOrigin(request), "http://127.0.0.1:4317");
  assert.equal(callbackUri(requestOrigin(request)), "http://127.0.0.1:4317/api/auth/callback");
});

test("keeps the local callback when Origin and Referer name the published app", () => {
  const request = new Request("http://127.0.0.1:4317/api/auth/start", {
    headers: {
      host: "127.0.0.1:4317",
      origin: APP,
      referer: `${APP}/`,
    },
  });
  assert.equal(requestOrigin(request), "http://127.0.0.1:4317");
  assert.equal(callbackUri(requestOrigin(request)), "http://127.0.0.1:4317/api/auth/callback");
});

test("does not let Origin or Referer choose the app origin", () => {
  const headers = {
    origin: "https://evil.apps.grok.bot",
    referer: "https://evil.apps.grok.bot/",
    host: VERCEL,
    "x-forwarded-host": VERCEL,
  };
  const request = new Request(`https://${VERCEL}/api/auth/start`, { headers });
  assert.equal(requestOrigin(request), APP);
  assert.equal(callbackUri(requestOrigin(request)), `${APP}/api/auth/callback`);
  assert.equal(
    sameOrigin(new Request(`https://${VERCEL}/api/add`, { method: "POST", headers })),
    false,
  );
  assert.equal(
    sameOrigin(
      new Request(`https://${VERCEL}/api/add`, {
        method: "POST",
        headers: { ...headers, "sec-fetch-site": "same-origin" },
      }),
    ),
    false,
  );
});

test("does not accept a localhost Origin against the published host", () => {
  const headers = {
    origin: "http://127.0.0.1:4317",
    referer: "http://127.0.0.1:4317/",
    host: VERCEL,
    "x-forwarded-host": VERCEL,
  };
  const request = new Request(`https://${VERCEL}/api/add`, { method: "POST", headers });
  assert.equal(requestOrigin(request), APP);
  assert.equal(callbackUri(requestOrigin(request)), `${APP}/api/auth/callback`);
  assert.equal(sameOrigin(request), false);
});

test("accepts a localhost post from the local page", () => {
  const request = new Request("http://127.0.0.1:4317/api/add", {
    method: "POST",
    headers: {
      host: "127.0.0.1:4317",
      origin: "http://127.0.0.1:4317",
      referer: `${APP}/`,
      "sec-fetch-site": "same-origin",
    },
  });
  assert.equal(requestOrigin(request), "http://127.0.0.1:4317");
  assert.equal(sameOrigin(request), true);
});

test("accepts the public origin when the proxy host differs", () => {
  const headers = {
    origin: APP,
    "sec-fetch-site": "same-origin",
    "x-forwarded-host": VERCEL,
    host: VERCEL,
  };
  const request = new Request(`https://${VERCEL}/api/add`, { method: "POST", headers });
  assert.equal(sameOrigin(request), true);
  assert.equal(
    sameOrigin(
      new Request(`https://${VERCEL}/api/add`, {
        method: "POST",
        headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
      }),
    ),
    false,
  );
});

test("rejects a posted action with no Origin", () => {
  const request = new Request(`https://${VERCEL}/api/add`, {
    method: "POST",
    headers: { referer: `${APP}/`, "x-forwarded-host": VERCEL, host: VERCEL },
  });
  assert.equal(sameOrigin(request), false);
});

test("accepts a same-origin read when the browser omits Origin", () => {
  const headers = {
    referer: `${APP}/`,
    "sec-fetch-site": "same-origin",
    "x-forwarded-host": VERCEL,
    host: VERCEL,
  };
  const request = new Request(`https://${VERCEL}/api/playlist-items?playlistId=PLtest`, { headers });
  assert.equal(sameOrigin(request), true);
});

test("rejects another app on the same parent domain", () => {
  const request = new Request(`https://${VERCEL}/api/add`, {
    method: "POST",
    headers: {
      origin: "https://evil.apps.grok.bot",
      referer: "https://evil.apps.grok.bot/",
      "sec-fetch-site": "same-site",
      "x-forwarded-host": VERCEL,
      host: VERCEL,
    },
  });
  assert.equal(sameOrigin(request), false);
});

test("reuses only a callback URI on the public app or localhost", () => {
  assert.equal(safeCallbackUri(`${APP}/api/auth/callback`, `https://${VERCEL}`), `${APP}/api/auth/callback`);
  assert.equal(
    safeCallbackUri(`https://${VERCEL}/api/auth/callback`, `https://${VERCEL}`),
    `${APP}/api/auth/callback`,
  );
  assert.equal(
    safeCallbackUri("https://accounts.google.com/api/auth/callback", `https://${VERCEL}`),
    `${APP}/api/auth/callback`,
  );
  assert.equal(
    safeCallbackUri("http://127.0.0.1:4317/api/auth/callback", "http://127.0.0.1:4317"),
    "http://127.0.0.1:4317/api/auth/callback",
  );
});
