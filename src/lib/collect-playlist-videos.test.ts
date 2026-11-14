import assert from "node:assert/strict";
import test from "node:test";
import { isRateLimit } from "./collect-playlist-videos";

test("recognizes a host or YouTube rate limit", () => {
  assert.equal(isRateLimit(429, "nope"), true);
  assert.equal(isRateLimit(502, "Too many requests. Slow down a little and try again in a minute."), true);
  assert.equal(isRateLimit(502, "Couldn't read that playlist."), false);
});
