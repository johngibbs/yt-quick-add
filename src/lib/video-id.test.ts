import assert from "node:assert/strict";
import test from "node:test";
import { formatIsoDuration, parseVideoId } from "./video-id";

const ID = "dQw4w9WgXcQ";

test("parses bare ids and common YouTube URLs", () => {
  assert.equal(parseVideoId(ID), ID);
  assert.equal(parseVideoId(`https://www.youtube.com/watch?v=${ID}&t=12s`), ID);
  assert.equal(parseVideoId(`https://youtu.be/${ID}?si=abc`), ID);
  assert.equal(parseVideoId(`https://m.youtube.com/watch?v=${ID}`), ID);
  assert.equal(parseVideoId(`https://www.youtube.com/shorts/${ID}`), ID);
  assert.equal(parseVideoId(`https://www.youtube.com/embed/${ID}`), ID);
  assert.equal(parseVideoId(`https://www.youtube.com/live/${ID}`), ID);
  assert.equal(parseVideoId(`https://music.youtube.com/watch?v=${ID}`), ID);
});

test("rejects other sites and broken links", () => {
  assert.equal(parseVideoId(""), null);
  assert.equal(parseVideoId("https://vimeo.com/123456789"), null);
  assert.equal(parseVideoId("https://youtube.com/watch"), null);
  assert.equal(parseVideoId("javascript:alert(1)"), null);
  assert.equal(parseVideoId("https://evil.youtube.com.attacker.test/watch?v=" + ID), null);
  assert.equal(parseVideoId("not a url"), null);
});

test("formats ISO 8601 durations", () => {
  assert.equal(formatIsoDuration("PT1H2M3S"), "1:02:03");
  assert.equal(formatIsoDuration("PT4M5S"), "4:05");
  assert.equal(formatIsoDuration("PT45S"), "0:45");
  assert.equal(formatIsoDuration(null), null);
});
