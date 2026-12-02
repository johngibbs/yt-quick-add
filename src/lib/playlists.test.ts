import assert from "node:assert/strict";
import test from "node:test";
import { classifyPlaylistId, compileTitleQuery, duplicateGroups, filterPlaylists, keptPlaylistSelection, notePlaylistCountChanges, parseRecentUses, pinSelected, planMerge, playlistCountChanged, playlistUrl, recordCopiedVideos, recordPlaylistAdditions, rememberRecentUses, removePlaylists, sortPlaylists, videosToCopy, type Playlist } from "./playlists";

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

test("matches a regular expression against the title", () => {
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
  assert.deepEqual(
    filterPlaylists(playlists, "jazz|cook", "all").map((playlist) => playlist.id),
    ["a", "b", "d"],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "elon|trump", "all").map((playlist) => playlist.id),
    [],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "^late|guitar$", "all").map((playlist) => playlist.id),
    ["a", "c"],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "CAFE|JAZZ", "all").map((playlist) => playlist.id),
    ["a", "c"],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "c.", "all").map((playlist) => playlist.id),
    ["b", "c", "d"],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "jazz|c\\.", "all").map((playlist) => playlist.id),
    ["a"],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "jazz|", "all").map((playlist) => playlist.id),
    ["a", "b", "c", "d"],
  );
  assert.deepEqual(
    filterPlaylists(playlists, "cook", "private").map((playlist) => playlist.id),
    ["d"],
  );
  assert.equal(compileTitleQuery("jazz|cook").error, null);
  assert.match(compileTitleQuery("(jazz").error ?? "", /valid regular expression/i);
  assert.deepEqual(
    filterPlaylists(playlists, "(jazz", "all").map((playlist) => playlist.id),
    [],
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

const duplicates: Playlist[] = [
  { id: "p3", title: "Jazz", description: "", privacy: "unlisted", itemCount: 2, publishedAt: "2025-01-01T00:00:00.000Z" },
  { id: "p1", title: "Jazz ", description: "", privacy: "public", itemCount: 4, publishedAt: "2023-01-01T00:00:00.000Z" },
  { id: "p2", title: "Jazz", description: "", privacy: "private", itemCount: 3, publishedAt: "2024-01-01T00:00:00.000Z" },
  { id: "solo", title: "jazz", description: "", privacy: "public", itemCount: 1, publishedAt: "2020-01-01T00:00:00.000Z" },
  { id: "undated", title: "Jazz", description: "", privacy: "public", itemCount: 1 },
  { id: "g1", title: "Guitar", description: "", privacy: "private", itemCount: 2, publishedAt: "2022-06-01T00:00:00.000Z" },
  { id: "g2", title: "Guitar", description: "", privacy: "private", itemCount: 2, publishedAt: "2022-05-01T00:00:00.000Z" },
];

test("groups identical titles from oldest to newest", () => {
  assert.deepEqual(
    filterPlaylists(duplicates, "", "duplicates").map((playlist) => playlist.id),
    ["p3", "p1", "p2", "undated", "g1", "g2"],
  );
  assert.deepEqual(
    filterPlaylists(duplicates, "guitar", "duplicates").map((playlist) => playlist.id),
    ["g1", "g2"],
  );
  const groups = duplicateGroups(filterPlaylists(duplicates, "", "duplicates"));
  assert.deepEqual(
    groups.map((group) => [group.title, group.playlists.map((playlist) => playlist.id)]),
    [
      ["Guitar", ["g2", "g1"]],
      ["Jazz", ["p1", "p2", "p3", "undated"]],
    ],
  );
  assert.equal(planMerge(groups[1]!, new Map()), null);
  const dated = duplicateGroups(duplicates.filter((playlist) => playlist.id !== "undated"));
  const jazz = dated.find((group) => group.title === "Jazz");
  assert.ok(jazz);
  const plan = planMerge(
    jazz,
    new Map([
      ["p1", ["a", "b", "c"]],
      ["p2", ["b", "d"]],
      ["p3", ["d", "e"]],
    ]),
  );
  assert.equal(plan?.target.id, "p1");
  assert.equal(plan?.keepsOldest, true);
  assert.deepEqual(plan?.sources.map((playlist) => playlist.id), ["p2", "p3"]);
  assert.equal(plan?.copyCount, 2);
  assert.equal(plan?.skipCount, 2);
  assert.match(plan?.privacyWarning ?? "", /more private/);
  const intoNewest = planMerge(
    jazz,
    new Map([
      ["p1", ["a", "b", "c"]],
      ["p2", ["b", "d"]],
      ["p3", ["d", "e"]],
    ]),
    "p3",
  );
  assert.equal(intoNewest?.target.id, "p3");
  assert.equal(intoNewest?.keepsOldest, false);
  assert.deepEqual(intoNewest?.sources.map((playlist) => playlist.id), ["p1", "p2"]);
  assert.equal(intoNewest?.copyCount, 3);
  assert.equal(intoNewest?.skipCount, 2);
  assert.equal(
    planMerge(
      jazz,
      new Map([
        ["p1", ["a"]],
        ["p2", ["a"]],
        ["p3", ["a"]],
      ]),
      "missing",
    )?.target.id,
    "p1",
  );
  const guitar = dated.find((group) => group.title === "Guitar");
  assert.equal(planMerge(guitar!, new Map([["g2", ["a"]], ["g1", undefined]]))?.copyCount, null);
  assert.equal(planMerge(guitar!, new Map([["g2", ["a"]], ["g1", ["a"]]]))?.privacyWarning, null);
  assert.deepEqual(videosToCopy(["a", "b", "a"], new Set(["b"])), ["a"]);
});

test("records copied videos without marking the playlist modified", () => {
  const copied = recordCopiedVideos(
    [{ id: "p1", title: "Jazz", description: "", privacy: "public", itemCount: 4, baselineItemCount: 4 }],
    "p1",
    2,
  );
  assert.equal(copied[0]?.itemCount, 6);
  assert.equal(copied[0]?.baselineItemCount, 6);
  assert.equal(playlistCountChanged(copied[0]!), false);
  assert.deepEqual(
    removePlaylists(copied, ["p2", "missing"]).map((playlist) => playlist.id),
    ["p1"],
  );
  assert.deepEqual(removePlaylists(copied, ["p1"]), []);
});

test("builds a YouTube playlist link", () => {
  assert.equal(playlistUrl("PLtest_123"), "https://www.youtube.com/playlist?list=PLtest_123");
  assert.equal(playlistUrl("sample-jazz"), "https://www.youtube.com/playlist?list=sample-jazz");
});
