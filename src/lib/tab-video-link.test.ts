import assert from "node:assert/strict";
import test from "node:test";
import { TAB_NOT_YOUTUBE_VIDEO, TAB_URL_UNREADABLE, tabVideoLink } from "./tab-video-link";

const ID = "dQw4w9WgXcQ";

test("accepts a current-tab YouTube video URL", () => {
  assert.deepEqual(tabVideoLink(`https://www.youtube.com/watch?v=${ID}&t=12s`), {
    ok: true,
    url: `https://www.youtube.com/watch?v=${ID}&t=12s`,
  });
  assert.deepEqual(tabVideoLink(`https://youtu.be/${ID}`), {
    ok: true,
    url: `https://youtu.be/${ID}`,
  });
  assert.deepEqual(tabVideoLink(`https://www.youtube.com/shorts/${ID}`), {
    ok: true,
    url: `https://www.youtube.com/shorts/${ID}`,
  });
});

test("leaves the field alone when the tab is not a YouTube video", () => {
  assert.deepEqual(tabVideoLink("https://www.youtube.com/"), {
    ok: false,
    reason: TAB_NOT_YOUTUBE_VIDEO,
  });
  assert.deepEqual(tabVideoLink("https://www.youtube.com/playlist?list=PLabc"), {
    ok: false,
    reason: TAB_NOT_YOUTUBE_VIDEO,
  });
  assert.deepEqual(tabVideoLink("https://example.com/watch?v=" + ID), {
    ok: false,
    reason: TAB_NOT_YOUTUBE_VIDEO,
  });
});

test("says when the tab address cannot be read", () => {
  assert.deepEqual(tabVideoLink(null), { ok: false, reason: TAB_URL_UNREADABLE });
  assert.deepEqual(tabVideoLink(""), { ok: false, reason: TAB_URL_UNREADABLE });
  assert.deepEqual(tabVideoLink("   "), { ok: false, reason: TAB_URL_UNREADABLE });
});
