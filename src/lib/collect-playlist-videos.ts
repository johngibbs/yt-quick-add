export class PlaylistVideoError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function collectPlaylistVideoIds(playlistId: string, signal: AbortSignal): Promise<string[]> {
  const ids: string[] = [];
  const seenIds = new Set<string>();
  const seenPages = new Set<string>();
  let pageToken = "";

  for (let page = 0; page < 200; page += 1) {
    const params = new URLSearchParams({ playlistId });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await fetch(`/api/playlist-items?${params.toString()}`, { cache: "no-store", signal });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const message = typeof payload?.error === "string" ? payload.error : "Couldn't read that playlist.";
      throw new PlaylistVideoError(response.status, message);
    }
    if (Array.isArray(payload?.videoIds)) {
      for (const id of payload.videoIds) {
        if (typeof id !== "string" || seenIds.has(id)) continue;
        seenIds.add(id);
        ids.push(id);
      }
    }
    const next = typeof payload?.nextPageToken === "string" ? payload.nextPageToken : "";
    if (!next || seenPages.has(next)) break;
    seenPages.add(next);
    pageToken = next;
  }

  return ids;
}
