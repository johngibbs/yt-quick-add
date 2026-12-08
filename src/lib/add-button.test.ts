import assert from "node:assert/strict";
import test from "node:test";
import { addButtonState } from "./add-button";

const ready = {
  hasVideo: true,
  selectedCount: 2,
  tooMany: false,
  adding: false,
  playlistsLoading: false,
  videoLoading: false,
  videoError: null,
  sample: false,
  maxPlaylists: 20,
};

test("a pasted link and a selection can be added", () => {
  const state = addButtonState(ready);
  assert.equal(state.disabled, false);
  assert.equal(state.label, "Add to 2 playlists");
  assert.equal(state.hint, null);
});

test("a selection without a resolved video stays disabled and says why", () => {
  const state = addButtonState({ ...ready, hasVideo: false, videoError: "Couldn't read that link." });
  assert.equal(state.disabled, true);
  assert.equal(state.label, "Add to 2 playlists");
  assert.equal(state.hint, "Couldn't read that link.");
});

test("a lookup still in progress does not look like a broken add button", () => {
  const state = addButtonState({ ...ready, hasVideo: false, videoLoading: true });
  assert.equal(state.disabled, true);
  assert.equal(state.label, "Looking up that video…");
});

test("playlist loading does not offer add", () => {
  const state = addButtonState({ ...ready, playlistsLoading: true });
  assert.equal(state.disabled, true);
  assert.equal(state.label, "Loading playlists…");
});

test("an add that is still running stays on Adding", () => {
  const state = addButtonState({ ...ready, adding: true });
  assert.equal(state.disabled, true);
  assert.equal(state.label, "Adding…");
  assert.equal(state.offerReload, true);
});

test("choosing playlists before a video is resolved offers a reload", () => {
  const state = addButtonState({ ...ready, hasVideo: false, videoError: null });
  assert.equal(state.disabled, true);
  assert.equal(state.hint, "The video link still needs to be read.");
  assert.equal(state.offerReload, true);
});

test("an empty selection does not offer a reload", () => {
  const state = addButtonState({ ...ready, selectedCount: 0 });
  assert.equal(state.label, "Select playlists");
  assert.equal(state.offerReload, false);
});
