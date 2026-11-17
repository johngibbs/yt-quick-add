import assert from "node:assert/strict";
import test from "node:test";
import {
  indexPlaylistVideos,
  parsePlaylistVideos,
  playlistsForVideo,
  replacePlaylistVideos,
  separateExistingPlaylists,
} from "./playlist-videos";

test("indexes playlist video ids and replaces one playlist", () => {
  const index = indexPlaylistVideos([
    { playlistId: "PLjazz", videoIds: ["aaaaaaaaaaa", "bbbbbbbbbbb"], fetchedAt: 1 },
    { playlistId: "PLcook", videoIds: ["bbbbbbbbbbb"], fetchedAt: 1 },
  ]);
  assert.deepEqual(playlistsForVideo(index, "bbbbbbbbbbb").sort(), ["PLcook", "PLjazz"]);
  replacePlaylistVideos(index, "PLjazz", ["aaaaaaaaaaa", "bbbbbbbbbbb"], ["ccccccccccc"]);
  assert.deepEqual(playlistsForVideo(index, "aaaaaaaaaaa"), []);
  assert.deepEqual(playlistsForVideo(index, "bbbbbbbbbbb"), ["PLcook"]);
  assert.deepEqual(playlistsForVideo(index, "ccccccccccc"), ["PLjazz"]);
});

test("leaves out playlists that already contain the video", () => {
  const split = separateExistingPlaylists(["PLjazz", "PLcook", "PLnew"], new Set(["PLjazz", "PLcook"]));
  assert.deepEqual(split.pending, ["PLnew"]);
  assert.deepEqual(split.already, ["PLjazz", "PLcook"]);
  assert.deepEqual(separateExistingPlaylists(["PLnew"], new Set()), { pending: ["PLnew"], already: [] });
});

test("rejects a broken saved video list", () => {
  assert.equal(parsePlaylistVideos({ playlistId: "PLjazz", videoIds: ["aaaaaaaaaaa"], fetchedAt: 1 })?.videoIds.length, 1);
  assert.equal(parsePlaylistVideos({ playlistId: "PLjazz", videoIds: [1], fetchedAt: 1 }), null);
});
