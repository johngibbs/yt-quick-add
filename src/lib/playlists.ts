export type Privacy = "public" | "unlisted" | "private";

export type Playlist = {
  id: string;
  title: string;
  description: string;
  privacy: Privacy;
  itemCount: number;
  baselineItemCount?: number;
};

export type PrivacyFilter = "all" | Privacy;

export function normalizeSearch(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function filterPlaylists(
  playlists: Playlist[],
  query: string,
  privacy: PrivacyFilter,
): Playlist[] {
  const terms = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  return playlists.filter((playlist) => {
    if (privacy !== "all" && playlist.privacy !== privacy) return false;
    if (terms.length === 0) return true;
    const haystack = normalizeSearch(playlist.title);
    return terms.every((term) => haystack.includes(term));
  });
}

export function pinSelected(
  playlists: Playlist[],
  matches: Playlist[],
  selectedIds: Iterable<string>,
): Playlist[] {
  const byId = new Map(playlists.map((playlist) => [playlist.id, playlist]));
  const pinned: Playlist[] = [];
  const pinnedIds = new Set<string>();
  for (const id of selectedIds) {
    const playlist = byId.get(id);
    if (!playlist || pinnedIds.has(id)) continue;
    pinned.push(playlist);
    pinnedIds.add(id);
  }
  return [...pinned, ...matches.filter((playlist) => !pinnedIds.has(playlist.id))];
}

export function notePlaylistCountChanges(previous: Playlist[], next: Playlist[]): Playlist[] {
  const baselines = new Map(previous.map((playlist) => [playlist.id, playlist.baselineItemCount ?? playlist.itemCount]));
  return next.map((playlist) => ({
    ...playlist,
    baselineItemCount: baselines.has(playlist.id) ? baselines.get(playlist.id) : playlist.itemCount,
  }));
}

export function acceptPlaylistCount(playlist: Playlist, itemCount: number): Playlist {
  return { ...playlist, itemCount, baselineItemCount: itemCount };
}

export function playlistCountChanged(playlist: Playlist): boolean {
  return playlist.baselineItemCount !== undefined && playlist.baselineItemCount !== playlist.itemCount;
}

export function keptPlaylistSelection(alreadyIn: Iterable<string>, dismissed: Iterable<string>): string[] {
  const skipped = new Set(dismissed);
  return [...alreadyIn].filter((id) => !skipped.has(id));
}

export function sortPlaylists(playlists: Playlist[], recentIds: string[]): Playlist[] {
  const rank = new Map(recentIds.map((id, index) => [id, index]));
  return [...playlists].sort((a, b) => {
    const aRank = rank.get(a.id);
    const bRank = rank.get(b.id);
    if (aRank !== undefined && bRank !== undefined && aRank !== bRank) return aRank - bRank;
    if (aRank !== undefined && bRank === undefined) return -1;
    if (aRank === undefined && bRank !== undefined) return 1;
    return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
  });
}

const PLAYLIST_ID = /^[A-Za-z0-9_-]{2,80}$/;
const BLOCKED_PLAYLISTS = new Set(["WL", "LL", "HL"]);

export function classifyPlaylistId(id: string): "ok" | "invalid" | "blocked" {
  if (!PLAYLIST_ID.test(id)) return "invalid";
  if (BLOCKED_PLAYLISTS.has(id)) return "blocked";
  return "ok";
}
