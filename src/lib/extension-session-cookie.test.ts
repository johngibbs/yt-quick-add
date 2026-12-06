import assert from "node:assert/strict";
import test from "node:test";
import { SESSION_COOKIE } from "./extension-auth";
import {
  cookieCoversHost,
  selectSessionCookie,
  shouldRefreshForCookieChange,
  type SessionCookieView,
} from "./extension-session-cookie";

const HOST = "yt-quick-add.apps.grok.bot";
const ORIGIN = "https://yt-quick-add.apps.grok.bot";
const SEAL = "a".repeat(40);

function cookie(overrides: Partial<SessionCookieView> & Pick<SessionCookieView, "domain" | "value">): SessionCookieView {
  return {
    name: SESSION_COOKIE,
    hostOnly: true,
    ...overrides,
  };
}

test("keeps a host-only cookie on its own host", () => {
  assert.equal(cookieCoversHost({ domain: "127.0.0.1", hostOnly: true }, "127.0.0.1"), true);
  assert.equal(cookieCoversHost({ domain: ".127.0.0.1", hostOnly: true }, "127.0.0.1"), true);
  assert.equal(cookieCoversHost({ domain: HOST, hostOnly: true }, HOST), true);
  assert.equal(cookieCoversHost({ domain: "apps.grok.bot", hostOnly: true }, HOST), false);
  assert.equal(cookieCoversHost({ domain: ".apps.grok.bot", hostOnly: false }, HOST), true);
});

test("uses the unpartitioned cookie for localhost and when the hosted jar has one", () => {
  const local = cookie({ domain: "127.0.0.1", value: SEAL });
  assert.equal(selectSessionCookie([local], "127.0.0.1", "http://127.0.0.1:4317"), local);

  const plain = cookie({ domain: HOST, value: SEAL });
  const partitioned = cookie({
    domain: HOST,
    value: `${SEAL}partitioned`,
    partitionKey: { topLevelSite: ORIGIN },
  });
  assert.equal(selectSessionCookie([partitioned, plain], HOST, ORIGIN), plain);
});

test("reads the hosted partition when cookies.get's unpartitioned lookup is empty", () => {
  const partitioned = cookie({
    domain: HOST,
    value: SEAL,
    partitionKey: { topLevelSite: `${ORIGIN}/` },
  });
  const otherSite = cookie({
    domain: HOST,
    value: `${SEAL}other`,
    partitionKey: { topLevelSite: "https://other.apps.grok.bot" },
  });
  const crossSite = cookie({
    domain: HOST,
    value: `${SEAL}cross`,
    partitionKey: { topLevelSite: ORIGIN, hasCrossSiteAncestor: true },
  });
  const empty = cookie({ domain: HOST, value: "" });
  const foreign = cookie({ domain: "evil.example", value: SEAL });

  assert.equal(selectSessionCookie([empty, foreign, otherSite, crossSite, partitioned], HOST, ORIGIN), partitioned);
  assert.equal(selectSessionCookie([otherSite], HOST, ORIGIN), null);
  assert.equal(selectSessionCookie([crossSite], HOST, ORIGIN), crossSite);
});

test("refreshes when sign-in appears and ignores a rewrite of the same seal", () => {
  const signedIn = cookie({
    domain: HOST,
    value: SEAL,
    partitionKey: { topLevelSite: ORIGIN },
  });
  assert.equal(
    shouldRefreshForCookieChange({ removed: false, cause: "explicit", cookie: signedIn }, HOST, ORIGIN, null),
    true,
  );
  assert.equal(
    shouldRefreshForCookieChange({ removed: false, cause: "explicit", cookie: signedIn }, HOST, ORIGIN, SEAL),
    false,
  );
  assert.equal(
    shouldRefreshForCookieChange({ removed: true, cause: "overwrite", cookie: signedIn }, HOST, ORIGIN, SEAL),
    false,
  );
  assert.equal(
    shouldRefreshForCookieChange({ removed: true, cause: "explicit", cookie: signedIn }, HOST, ORIGIN, SEAL),
    true,
  );
  assert.equal(
    shouldRefreshForCookieChange(
      { removed: false, cause: "explicit", cookie: cookie({ domain: "evil.example", value: SEAL }) },
      HOST,
      ORIGIN,
      null,
    ),
    false,
  );
});
