export type Privacy = "public" | "unlisted" | "private";

export type Playlist = {
  id: string;
  title: string;
  description: string;
  privacy: Privacy;
  itemCount: number;
  baselineItemCount?: number;
  publishedAt?: string;
};

export type PrivacyFilter = "all" | Privacy;
export type PlaylistFilter = PrivacyFilter | "modified" | "duplicates";

export function normalizeSearch(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function foldMarks(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "");
}

export type TitleQuery = {
  pattern: RegExp | null;
  error: string | null;
};

export function compileTitleQuery(query: string): TitleQuery {
  const source = foldMarks(query).trim();
  if (!source) return { pattern: null, error: null };
  try {
    return { pattern: new RegExp(source, "iu"), error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const reason = message.split(": ").pop()?.trim();
    const detail = reason && reason !== message ? ` (${reason})` : "";
    return { pattern: null, error: `That isn't a valid regular expression${detail}.` };
  }
}

export function filterPlaylists(
  playlists: Playlist[],
  query: string,
  filter: PlaylistFilter,
): Playlist[] {
  const titleQuery = compileTitleQuery(query);
  if (titleQuery.error) return [];
  const duplicateTitles = filter === "duplicates" ? duplicateTitleCounts(playlists) : null;
  return playlists.filter((playlist) => {
    if (filter === "modified") {
      if (!playlistCountChanged(playlist)) return false;
    } else if (filter === "duplicates") {
      if ((duplicateTitles?.get(playlist.title.trim()) ?? 0) < 2) return false;
    } else if (filter !== "all" && playlist.privacy !== filter) {
      return false;
    }
    if (!titleQuery.pattern) return true;
    return titleQuery.pattern.test(foldMarks(playlist.title));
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

export function recordCopiedVideos(playlists: Playlist[], id: string, count: number): Playlist[] {
  if (count <= 0) return playlists;
  return playlists.map((playlist) => {
    if (playlist.id !== id) return playlist;
    return {
      ...playlist,
      itemCount: playlist.itemCount + count,
      ...(playlist.baselineItemCount === undefined ? {} : { baselineItemCount: playlist.baselineItemCount + count }),
    };
  });
}

export function removePlaylists(playlists: Playlist[], ids: Iterable<string>): Playlist[] {
  const gone = new Set(ids);
  if (gone.size === 0) return playlists;
  return playlists.filter((playlist) => !gone.has(playlist.id));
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

export function playlistUrl(playlistId: string): string {
  return `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
}

const PRIVACY_RANK: Record<Privacy, number> = { private: 0, unlisted: 1, public: 2 };

export type DuplicateGroup = {
  title: string;
  playlists: Playlist[];
};

export type MergePlan = {
  title: string;
  target: Playlist;
  sources: Playlist[];
  keepsOldest: boolean;
  copyCount: number | null;
  skipCount: number | null;
  privacyWarning: string | null;
};

export function playlistCreatedAt(playlist: Playlist): number | null {
  if (!playlist.publishedAt) return null;
  const time = Date.parse(playlist.publishedAt);
  return Number.isFinite(time) ? time : null;
}

function duplicateTitleCounts(playlists: Playlist[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const playlist of playlists) {
    const title = playlist.title.trim();
    counts.set(title, (counts.get(title) ?? 0) + 1);
  }
  return counts;
}

function comparePlaylistAge(a: Playlist, b: Playlist): number {
  const aTime = playlistCreatedAt(a);
  const bTime = playlistCreatedAt(b);
  if (aTime === null && bTime === null) return a.id.localeCompare(b.id);
  if (aTime === null) return 1;
  if (bTime === null) return -1;
  if (aTime !== bTime) return aTime - bTime;
  return a.id.localeCompare(b.id);
}

export function duplicateGroups(playlists: Playlist[]): DuplicateGroup[] {
  const groups = new Map<string, Playlist[]>();
  for (const playlist of playlists) {
    const title = playlist.title.trim();
    const list = groups.get(title);
    if (list) list.push(playlist);
    else groups.set(title, [playlist]);
  }
  const result: DuplicateGroup[] = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const ordered = [...members].sort(comparePlaylistAge);
    result.push({ title: ordered[0]?.title.trim() ?? "", playlists: ordered });
  }
  result.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
  return result;
}

export function videosToCopy(sourceIds: readonly string[], present: ReadonlySet<string>): string[] {
  const seen = new Set<string>();
  const pending: string[] = [];
  for (const id of sourceIds) {
    if (seen.has(id) || present.has(id)) continue;
    seen.add(id);
    pending.push(id);
  }
  return pending;
}

function privacyWarning(target: Playlist, sources: Playlist[]): string | null {
  if (sources.every((source) => source.privacy === target.privacy)) return null;
  const opens = sources.some((source) => PRIVACY_RANK[source.privacy] < PRIVACY_RANK[target.privacy]);
  const visibility = target.privacy === "public" ? "public" : target.privacy === "unlisted" ? "unlisted" : "private";
  if (opens) {
    return `Some videos are coming from a more private playlist. They will be part of the ${visibility} playlist that stays.`;
  }
  return `The playlists do not all have the same privacy. The one that stays is ${visibility}.`;
}

export function planMerge(
  group: DuplicateGroup,
  videos: ReadonlyMap<string, readonly string[] | undefined>,
  targetId?: string,
): MergePlan | null {
  if (group.playlists.length < 2) return null;
  if (group.playlists.some((playlist) => playlistCreatedAt(playlist) === null)) return null;
  const target = group.playlists.find((playlist) => playlist.id === targetId) ?? group.playlists[0];
  if (!target) return null;
  const sources = group.playlists.filter((playlist) => playlist.id !== target.id);
  const known = group.playlists.every((playlist) => videos.get(playlist.id) !== undefined);
  let copyCount: number | null = null;
  let skipCount: number | null = null;
  if (known) {
    const present = new Set(videos.get(target.id) ?? []);
    let copy = 0;
    let skip = 0;
    for (const source of sources) {
      const ids = videos.get(source.id) ?? [];
      const seen = new Set<string>();
      for (const id of ids) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (present.has(id)) skip += 1;
        else {
          copy += 1;
          present.add(id);
        }
      }
    }
    copyCount = copy;
    skipCount = skip;
  }
  return {
    title: group.title,
    target,
    sources,
    keepsOldest: target.id === group.playlists[0]?.id,
    copyCount,
    skipCount,
    privacyWarning: privacyWarning(target, sources),
  };
}
