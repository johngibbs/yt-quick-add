export type AddButtonState = {
  disabled: boolean;
  label: string;
  hint: string | null;
  /** A reload recovers a lookup or an add that never finished. */
  offerReload: boolean;
};

/**
 * Why the add button is enabled, and the label next to it.
 * A selected count alone is not enough: the video lookup has to have finished.
 */
export function addButtonState(input: {
  hasVideo: boolean;
  selectedCount: number;
  tooMany: boolean;
  adding: boolean;
  playlistsLoading: boolean;
  videoLoading: boolean;
  videoError: string | null;
  sample: boolean;
  maxPlaylists: number;
}): AddButtonState {
  const count = input.selectedCount;
  const playlists = count === 1 ? "playlist" : "playlists";
  let label = "Select playlists";
  if (input.adding) label = "Adding…";
  else if (input.videoLoading) label = "Looking up that video…";
  else if (input.playlistsLoading) label = "Loading playlists…";
  else if (input.sample) {
    label = count > 0 ? `Try with ${count} sample ${playlists}` : "Select playlists to try";
  } else if (count > 0) {
    label = `Add to ${count} ${playlists}`;
  }

  let hint: string | null = null;
  if (input.tooMany) {
    hint = `Select ${input.maxPlaylists} or fewer, then run it again for the rest.`;
  } else if (!input.hasVideo && !input.videoLoading && !input.playlistsLoading) {
    hint = input.videoError ?? (count > 0 ? "The video link still needs to be read." : null);
  }

  const disabled =
    input.adding ||
    input.videoLoading ||
    input.playlistsLoading ||
    !input.hasVideo ||
    count === 0 ||
    input.tooMany;
  const offerReload =
    input.adding || input.videoLoading || input.playlistsLoading || (count > 0 && !input.hasVideo);

  return { disabled, label, hint, offerReload };
}
