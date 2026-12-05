import assert from "node:assert/strict";
import test from "node:test";
import { channelThumbnailFromSnippet, safeChannelThumbnailUrl } from "./channel-thumbnail";

const MEDIUM = "https://yt3.ggpht.com/ytc/medium=s240-c-k-c0x00ffffff-no-rj";
const HIGH = "https://yt3.googleusercontent.com/ytc/high=s800-c-k-c0x00ffffff-no-rj";

test("keeps a YouTube channel photo and drops anything else", () => {
  assert.equal(safeChannelThumbnailUrl(MEDIUM), MEDIUM);
  assert.equal(safeChannelThumbnailUrl(`  ${HIGH}  `), HIGH);
  assert.equal(safeChannelThumbnailUrl("http://yt3.ggpht.com/ytc/a"), null);
  assert.equal(safeChannelThumbnailUrl("https://evil.example/yt3.ggpht.com/a"), null);
  assert.equal(safeChannelThumbnailUrl("https://user:pass@yt3.ggpht.com/a"), null);
  assert.equal(safeChannelThumbnailUrl(""), null);
});

test("prefers the medium channel thumbnail", () => {
  assert.equal(
    channelThumbnailFromSnippet({
      default: { url: "https://yt3.ggpht.com/ytc/default" },
      medium: { url: MEDIUM },
      high: { url: HIGH },
    }),
    MEDIUM,
  );
  assert.equal(channelThumbnailFromSnippet({ high: { url: HIGH } }), HIGH);
  assert.equal(channelThumbnailFromSnippet({ medium: { url: "https://example.com/a.jpg" } }), null);
  assert.equal(channelThumbnailFromSnippet(null), null);
});
