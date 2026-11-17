export type PlaylistVideos = {
  playlistId: string;
  videoIds: string[];
  fetchedAt: number;
};

export function parsePlaylistVideos(value: unknown): PlaylistVideos | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<PlaylistVideos>;
  if (typeof record.playlistId !== "string" || !record.playlistId) return null;
  if (typeof record.fetchedAt !== "number" || !Array.isArray(record.videoIds)) return null;
  if (!record.videoIds.every((id) => typeof id === "string")) return null;
  return {
    playlistId: record.playlistId,
    videoIds: record.videoIds,
    fetchedAt: record.fetchedAt,
  };
}

export function indexPlaylistVideos(entries: Iterable<PlaylistVideos>): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const entry of entries) replacePlaylistVideos(index, entry.playlistId, undefined, entry.videoIds);
  return index;
}

export function replacePlaylistVideos(
  index: Map<string, string[]>,
  playlistId: string,
  previousIds: readonly string[] | undefined,
  nextIds: readonly string[],
): Map<string, string[]> {
  if (previousIds) {
    for (const videoId of previousIds) {
      const list = index.get(videoId);
      if (!list) continue;
      const filtered = list.filter((id) => id !== playlistId);
      if (filtered.length === 0) index.delete(videoId);
      else index.set(videoId, filtered);
    }
  }
  for (const videoId of nextIds) {
    const list = index.get(videoId) ?? [];
    if (!list.includes(playlistId)) index.set(videoId, [...list, playlistId]);
  }
  return index;
}

export function playlistsForVideo(index: Map<string, string[]>, videoId: string): string[] {
  return index.get(videoId) ?? [];
}

export function separateExistingPlaylists(
  playlistIds: readonly string[],
  memberIds: ReadonlySet<string>,
): { pending: string[]; already: string[] } {
  const pending: string[] = [];
  const already: string[] = [];
  for (const playlistId of playlistIds) {
    if (memberIds.has(playlistId)) already.push(playlistId);
    else pending.push(playlistId);
  }
  return { pending, already };
}
