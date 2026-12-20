import assert from "node:assert/strict";
import test from "node:test";
import { TAB_URL_UNREADABLE, currentTabUrl } from "./tab-video-link";

const ID = "dQw4w9WgXcQ";

test("keeps a current-tab YouTube video URL", () => {
  assert.deepEqual(currentTabUrl(`https://www.youtube.com/watch?v=${ID}&t=12s`), {
    ok: true,
    url: `https://www.youtube.com/watch?v=${ID}&t=12s`,
  });
  assert.deepEqual(currentTabUrl(`https://youtu.be/${ID}`), {
    ok: true,
    url: `https://youtu.be/${ID}`,
  });
});

test("still returns a non-YouTube tab URL so the usual lookup warning can show", () => {
  assert.deepEqual(currentTabUrl("https://www.youtube.com/"), {
    ok: true,
    url: "https://www.youtube.com/",
  });
  assert.deepEqual(currentTabUrl("https://example.com/watch?v=" + ID), {
    ok: true,
    url: "https://example.com/watch?v=" + ID,
  });
});

test("says when the tab address cannot be read", () => {
  assert.deepEqual(currentTabUrl(null), { ok: false, reason: TAB_URL_UNREADABLE });
  assert.deepEqual(currentTabUrl(""), { ok: false, reason: TAB_URL_UNREADABLE });
  assert.deepEqual(currentTabUrl("   "), { ok: false, reason: TAB_URL_UNREADABLE });
});
