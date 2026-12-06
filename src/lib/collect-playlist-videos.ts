export class PlaylistVideoError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function isRateLimit(status: number, message: string): boolean {
  if (status === 429) return true;
  return /too many requests|rate limit|slow down|ratelimitexceeded/i.test(message);
}

async function readErrorMessage(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  if (!text) return "Couldn't read that playlist.";
  try {
    const payload = JSON.parse(text) as { error?: unknown };
    if (typeof payload.error === "string" && payload.error.trim()) return payload.error.trim();
  } catch {
    // The host sometimes returns plain text instead of JSON.
  }
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.slice(0, 240) || "Couldn't read that playlist.";
}

export async function collectPlaylistVideoIds(
  playlistId: string,
  signal: AbortSignal,
  api: (path: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<string[]> {
  const ids: string[] = [];
  const seenIds = new Set<string>();
  const seenPages = new Set<string>();
  let pageToken = "";

  for (let page = 0; page < 200; page += 1) {
    const params = new URLSearchParams({ playlistId });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await api(`/api/playlist-items?${params.toString()}`, { cache: "no-store", signal });
    if (!response.ok) {
      const message = await readErrorMessage(response);
      throw new PlaylistVideoError(response.status, message);
    }
    const payload = await response.json().catch(() => null);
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
