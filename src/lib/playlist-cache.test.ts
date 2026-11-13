import assert from "node:assert/strict";
import test from "node:test";
import { parsePlaylistCache } from "./playlist-cache";

test("accepts a saved playlist list and rejects a broken one", () => {
  const saved = parsePlaylistCache({
    channelId: "UC1",
    channelTitle: "Mine",
    truncated: false,
    savedAt: 1,
    playlists: [{ id: "PLdemo", title: "Guitar", description: "", privacy: "private", itemCount: 2 }],
  });
  assert.equal(saved?.playlists[0]?.title, "Guitar");
  assert.equal(parsePlaylistCache({ playlists: [{ id: "x" }] }), null);
  assert.equal(parsePlaylistCache(null), null);
});
