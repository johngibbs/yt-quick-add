import assert from "node:assert/strict";
import test from "node:test";
import { classifyPlaylistId, filterPlaylists, pinSelected, sortPlaylists, type Playlist } from "./playlists";

const playlists: Playlist[] = [
  { id: "a", title: "Late night jazz", description: "", privacy: "public", itemCount: 12 },
  { id: "b", title: "Weeknight cooking", description: "soups", privacy: "unlisted", itemCount: 4 },
  { id: "c", title: "Café guitar", description: "", privacy: "private", itemCount: 8 },
  { id: "d", title: "Cooking backups", description: "", privacy: "private", itemCount: 2 },
];

test("filters by every word in the title", () => {
  assert.deepEqual(
    filterPlaylists(playlists, "jazz drum", "all").map((playlist) => playlist.id),
    [],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "cook", "all").map((playlist) => playlist.id),
    ["b", "d"],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "cafe", "all").map((playlist) => playlist.id),
    ["c"],
  );
});

test("filters by privacy and sorts recent playlists first", () => {
  assert.deepEqual(
    filterPlaylists(playlists, "", "private").map((playlist) => playlist.id),
    ["c", "d"],
  );
  assert.deepEqual(
    sortPlaylists(playlists, ["d", "a"]).map((playlist) => playlist.id),
    ["d", "a", "c", "b"],
  );
});

test("keeps selected playlists ahead of the current search", () => {
  const matches = sortPlaylists(filterPlaylists(playlists, "cook", "all"), []);
  assert.deepEqual(
    pinSelected(playlists, matches, ["c", "b"]).map((playlist) => playlist.id),
    ["c", "b", "d"],
  );
  assert.deepEqual(
    pinSelected(playlists, matches, ["missing"]).map((playlist) => playlist.id),
    ["d", "b"],
  );
});

test("blocks special YouTube playlists the API cannot edit", () => {
  assert.equal(classifyPlaylistId("PLabc_def-123"), "ok");
  assert.equal(classifyPlaylistId("WL"), "blocked");
  assert.equal(classifyPlaylistId("LL"), "blocked");
  assert.equal(classifyPlaylistId("has space"), "invalid");
});
