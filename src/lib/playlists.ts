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
export type PlaylistFilter = PrivacyFilter | "modified";

export function normalizeSearch(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function filterPlaylists(
  playlists: Playlist[],
  query: string,
  filter: PlaylistFilter,
): Playlist[] {
  const terms = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  return playlists.filter((playlist) => {
    if (filter === "modified") {
      if (!playlistCountChanged(playlist)) return false;
    } else if (filter !== "all" && playlist.privacy !== filter) {
      return false;
    }
    if (terms.length === 0) return true;
    const haystack = normalizeSearch(playlist.title);
    return terms.every((term) => haystack.includes(term));
  });
}

export function pinSelected(
  playlists: Playlist[],
  matches: Playlist[],
  selectedIds: Iterable<string>,
  alreadyInIds: Iterable<string> = [],
  recent: RecentUse[] = [],
): Playlist[] {
  const byId = new Map(playlists.map((playlist) => [playlist.id, playlist]));
  const pinnedIds = new Set<string>();
  const take = (ids: Iterable<string>) => {
    const group: Playlist[] = [];
    for (const id of ids) {
      if (pinnedIds.has(id)) continue;
      const playlist = byId.get(id);
      if (!playlist) continue;
      pinnedIds.add(id);
      group.push(playlist);
    }
    return sortPlaylists(group, recent, "recent");
  };
  return [
    ...take(alreadyInIds),
    ...take(selectedIds),
    ...matches.filter((playlist) => !pinnedIds.has(playlist.id)),
  ];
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

export function recordPlaylistAdditions(playlists: Playlist[], ids: Iterable<string>): Playlist[] {
  const added = new Set(ids);
  if (added.size === 0) return playlists;
  return playlists.map((playlist) => {
    if (!added.has(playlist.id)) return playlist;
    return {
      ...playlist,
      itemCount: playlist.itemCount + 1,
      ...(playlist.baselineItemCount === undefined ? {} : { baselineItemCount: playlist.baselineItemCount + 1 }),
    };
  });
}

export function playlistCountChanged(playlist: Playlist): boolean {
  return playlist.baselineItemCount !== undefined && playlist.baselineItemCount !== playlist.itemCount;
}

export function keptPlaylistSelection(alreadyIn: Iterable<string>, dismissed: Iterable<string>): string[] {
  const skipped = new Set(dismissed);
  return [...alreadyIn].filter((id) => !skipped.has(id));
}

export type PlaylistSort = "name-asc" | "name-desc" | "recent" | "recent-name";

export type RecentUse = {
  id: string;
  usedAt: number;
};

export function parseRecentUses(value: unknown): RecentUse[] {
  if (!Array.isArray(value)) return [];
  const uses: RecentUse[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as { id?: unknown; usedAt?: unknown };
    if (typeof record.id !== "string" || typeof record.usedAt !== "number" || !Number.isFinite(record.usedAt)) continue;
    uses.push({ id: record.id, usedAt: record.usedAt });
  }
  return uses;
}

export function rememberRecentUses(previous: RecentUse[], ids: string[], usedAt: number): RecentUse[] {
  const times = new Map(previous.map((item) => [item.id, item.usedAt]));
  for (const id of ids) times.set(id, usedAt);
  return [...times.entries()].map(([id, time]) => ({ id, usedAt: time }));
}

function byPlaylistName(a: Playlist, b: Playlist): number {
  return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
}

export function sortPlaylists(playlists: Playlist[], recent: RecentUse[], mode: PlaylistSort): Playlist[] {
  if (mode === "name-asc" || mode === "name-desc") {
    const direction = mode === "name-desc" ? -1 : 1;
    return [...playlists].sort((a, b) => byPlaylistName(a, b) * direction);
  }
  const usedAt = new Map(recent.map((item) => [item.id, item.usedAt]));
  return [...playlists].sort((a, b) => {
    const aTime = usedAt.get(a.id);
    const bTime = usedAt.get(b.id);
    const aRecent = aTime !== undefined;
    const bRecent = bTime !== undefined;
    if (aRecent && bRecent) {
      if (mode === "recent" && aTime !== bTime) return bTime - aTime;
      return byPlaylistName(a, b);
    }
    if (aRecent) return -1;
    if (bRecent) return 1;
    return byPlaylistName(a, b);
  });
}

const PLAYLIST_ID = /^[A-Za-z0-9_-]{2,80}$/;
const BLOCKED_PLAYLISTS = new Set(["WL", "LL", "HL"]);

export function classifyPlaylistId(id: string): "ok" | "invalid" | "blocked" {
  if (!PLAYLIST_ID.test(id)) return "invalid";
  if (BLOCKED_PLAYLISTS.has(id)) return "blocked";
  return "ok";
}
