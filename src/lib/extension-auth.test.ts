import assert from "node:assert/strict";
import test from "node:test";
import { actionAllowed, bearerToken, sessionSource } from "./extension-auth";

const APP = "https://yt-quick-add.apps.grok.bot";
const VERCEL = "yt-quick-add-apps-grok-example.vercel.app";
const SEAL = "a".repeat(40);

function post(headers: Record<string, string>) {
  return new Request(`https://${VERCEL}/api/add`, { method: "POST", headers });
}

test("reads a sealed session bearer and ignores anything else", () => {
  assert.equal(bearerToken(post({ authorization: `Bearer ${SEAL}` })), SEAL);
  assert.equal(bearerToken(post({ authorization: "Bearer short" })), null);
  assert.equal(bearerToken(post({ authorization: "Basic aaa" })), null);
  assert.equal(bearerToken(post({})), null);
});

test("keeps website posts on the cookie and rejects another website", () => {
  const website = post({
    origin: APP,
    "sec-fetch-site": "same-origin",
    "x-forwarded-host": VERCEL,
    host: VERCEL,
  });
  assert.equal(actionAllowed(website), true);
  assert.equal(sessionSource(website), "cookie");

  const evil = post({ origin: "https://evil.example", "sec-fetch-site": "cross-site" });
  assert.equal(actionAllowed(evil), false);
  assert.equal(sessionSource(evil), "none");
});

test("lets the extension act with the seal and not with the website cookie", () => {
  const extension = post({
    origin: "chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef",
    "sec-fetch-site": "none",
    authorization: `Bearer ${SEAL}`,
  });
  assert.equal(actionAllowed(extension), true);
  assert.equal(sessionSource(extension), "bearer");

  const signedOutPanel = post({
    origin: "chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef",
    "sec-fetch-site": "cross-site",
  });
  assert.equal(actionAllowed(signedOutPanel), true);
  assert.equal(sessionSource(signedOutPanel), "none");
});

test("treats a panel GET with no Origin as the website cookie session", () => {
  const panel = new Request(`${APP}/api/session`, {
    headers: { "sec-fetch-site": "none", "sec-fetch-mode": "cors" },
  });
  assert.equal(sessionSource(panel), "cookie");
  assert.equal(actionAllowed(panel), true);

  const crossSite = new Request(`${APP}/api/session`, {
    headers: { "sec-fetch-site": "cross-site" },
  });
  assert.equal(sessionSource(crossSite), "none");
  assert.equal(actionAllowed(crossSite), false);
});

test("does not treat a bearer header on the website as a cookie session", () => {
  const request = post({
    origin: APP,
    "sec-fetch-site": "same-origin",
    "x-forwarded-host": VERCEL,
    host: VERCEL,
    authorization: `Bearer ${SEAL}`,
  });
  assert.equal(sessionSource(request), "bearer");
});
