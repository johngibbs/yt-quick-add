import assert from "node:assert/strict";
import test from "node:test";
import { classifyPlaylistId, filterPlaylists, keptPlaylistSelection, notePlaylistCountChanges, parseRecentUses, pinSelected, playlistCountChanged, recordPlaylistAdditions, rememberRecentUses, sortPlaylists, type Playlist } from "./playlists";

const playlists: Playlist[] = [
  { id: "a", title: "Late night jazz", description: "", privacy: "public", itemCount: 12 },
  { id: "b", title: "Weeknight cooking", description: "soups", privacy: "unlisted", itemCount: 4 },
  { id: "c", title: "Café guitar", description: "", privacy: "private", itemCount: 8 },
  { id: "d", title: "Cooking backups", description: "", privacy: "private", itemCount: 2 },
];

test("filters to playlists whose video count changed", () => {
  const listed = notePlaylistCountChanges([], playlists);
  const refreshed = notePlaylistCountChanges(listed, [
    { ...playlists[0]!, itemCount: 20 },
    playlists[1]!,
    { ...playlists[2]!, itemCount: 3 },
    playlists[3]!,
  ]);
  assert.deepEqual(
    filterPlaylists(refreshed, "", "modified").map((playlist) => playlist.id),
    ["a", "c"],
  );
  assert.deepEqual(
    filterPlaylists(refreshed, "jazz", "modified").map((playlist) => playlist.id),
    ["a"],
  );
  assert.deepEqual(
    filterPlaylists(listed, "", "modified").map((playlist) => playlist.id),
    [],
  );
});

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

test("sorts by name or by last use", () => {
  assert.deepEqual(
    filterPlaylists(playlists, "", "private").map((playlist) => playlist.id),
    ["c", "d"],
  );
  const recent = [
    { id: "d", usedAt: 10 },
    { id: "a", usedAt: 20 },
  ];
  assert.deepEqual(
    sortPlaylists(playlists, recent, "recent").map((playlist) => playlist.id),
    ["a", "d", "c", "b"],
  );
  assert.deepEqual(
    sortPlaylists(playlists, recent, "recent-name").map((playlist) => playlist.id),
    ["d", "a", "c", "b"],
  );
  assert.deepEqual(
    sortPlaylists(playlists, recent, "name-asc").map((playlist) => playlist.id),
    ["c", "d", "a", "b"],
  );
  assert.deepEqual(
    sortPlaylists(playlists, recent, "name-desc").map((playlist) => playlist.id),
    ["b", "a", "d", "c"],
  );
});

test("ignores a recent list stored without last-used times", () => {
  assert.deepEqual(parseRecentUses(["d", "a"]), []);
  assert.deepEqual(parseRecentUses([{ id: "a", usedAt: 5 }]), [{ id: "a", usedAt: 5 }]);
  assert.deepEqual(rememberRecentUses([{ id: "a", usedAt: 5 }], ["b", "a"], 9), [
    { id: "a", usedAt: 9 },
    { id: "b", usedAt: 9 },
  ]);
});

test("keeps playlists that already contain the video when the selection is cleared", () => {
  assert.deepEqual(keptPlaylistSelection(["already", "also"], []).sort(), ["already", "also"]);
  assert.deepEqual(keptPlaylistSelection(["already", "removed"], ["removed"]), ["already"]);
  assert.deepEqual(keptPlaylistSelection([], ["manual"]), []);
});

test("keeps selected playlists ahead of the current search", () => {
  const matches = sortPlaylists(filterPlaylists(playlists, "cook", "all"), [], "name-asc");
  assert.deepEqual(
    pinSelected(playlists, matches, ["c", "b"]).map((playlist) => playlist.id),
    ["c", "b", "d"],
  );
  assert.deepEqual(
    pinSelected(playlists, matches, ["missing"]).map((playlist) => playlist.id),
    ["d", "b"],
  );
});

test("puts already-in playlists ahead of other selections", () => {
  const matches = sortPlaylists(playlists, [], "name-asc");
  const recent = [
    { id: "b", usedAt: 30 },
    { id: "a", usedAt: 10 },
  ];
  assert.deepEqual(
    pinSelected(playlists, matches, ["b", "d"], ["c", "a"], recent).map((playlist) => playlist.id),
    ["a", "c", "b", "d"],
  );
});

test("keeps the previous video count when a playlist list is refreshed", () => {
  const previous = notePlaylistCountChanges(
    [],
    [
      { id: "PLjazz", title: "Jazz", description: "", privacy: "public", itemCount: 12 },
      { id: "PLcook", title: "Cooking", description: "", privacy: "private", itemCount: 4 },
    ],
  );
  const refreshed = notePlaylistCountChanges(previous, [
    { id: "PLjazz", title: "Jazz", description: "", privacy: "public", itemCount: 15 },
    { id: "PLcook", title: "Cooking", description: "", privacy: "private", itemCount: 4 },
    { id: "PLnew", title: "New", description: "", privacy: "public", itemCount: 1 },
  ]);
  assert.equal(refreshed[0]?.baselineItemCount, 12);
  assert.equal(refreshed[0]?.itemCount, 15);
  assert.equal(refreshed[1]?.baselineItemCount, 4);
  assert.equal(refreshed[2]?.baselineItemCount, 1);
});

test("counts a successful add so the next playlist refresh has no new diff", () => {
  const previous = notePlaylistCountChanges(
    [],
    [
      { id: "PLjazz", title: "Jazz", description: "", privacy: "public", itemCount: 12 },
      { id: "PLcook", title: "Cooking", description: "", privacy: "private", itemCount: 4 },
    ],
  );
  const withDiff = notePlaylistCountChanges(previous, [
    { id: "PLjazz", title: "Jazz", description: "", privacy: "public", itemCount: 15 },
    { id: "PLcook", title: "Cooking", description: "", privacy: "private", itemCount: 4 },
  ]);
  const added = recordPlaylistAdditions(withDiff, ["PLcook", "missing"]);
  assert.equal(added[1]?.itemCount, 5);
  assert.equal(added[1]?.baselineItemCount, 5);
  assert.equal(added[0]?.itemCount, 15);
  assert.equal(added[0]?.baselineItemCount, 12);
  const refreshed = notePlaylistCountChanges(added, [
    { id: "PLjazz", title: "Jazz", description: "", privacy: "public", itemCount: 15 },
    { id: "PLcook", title: "Cooking", description: "", privacy: "private", itemCount: 5 },
  ]);
  assert.equal(playlistCountChanged(refreshed[1]!), false);
  assert.equal(playlistCountChanged(refreshed[0]!), true);
});

test("blocks special YouTube playlists the API cannot edit", () => {
  assert.equal(classifyPlaylistId("PLabc_def-123"), "ok");
  assert.equal(classifyPlaylistId("WL"), "blocked");
  assert.equal(classifyPlaylistId("LL"), "blocked");
  assert.equal(classifyPlaylistId("has space"), "invalid");
});
