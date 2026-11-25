import type { Playlist, Privacy } from "./playlists";

const DB_NAME = "yt-playlist-quick-add";
const STORE = "playlists";
const VIDEOS_STORE = "playlist-videos";
const KEY = "current";

export type PlaylistCache = {
  channelId: string;
  channelTitle: string;
  playlists: Playlist[];
  truncated: boolean;
  savedAt: number;
};

function isPrivacy(value: unknown): value is Privacy {
  return value === "public" || value === "unlisted" || value === "private";
}

export function parsePlaylistCache(value: unknown): PlaylistCache | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<PlaylistCache>;
  if (!Array.isArray(record.playlists) || typeof record.savedAt !== "number") return null;
  const playlists: Playlist[] = [];
  for (const item of record.playlists) {
    if (!item || typeof item !== "object") return null;
    const playlist = item as Partial<Playlist>;
    if (typeof playlist.id !== "string" || typeof playlist.title !== "string" || !isPrivacy(playlist.privacy)) return null;
      playlists.push({
        id: playlist.id,
        title: playlist.title,
        description: typeof playlist.description === "string" ? playlist.description : "",
        privacy: playlist.privacy,
        itemCount: typeof playlist.itemCount === "number" ? playlist.itemCount : 0,
        ...(typeof playlist.baselineItemCount === "number" ? { baselineItemCount: playlist.baselineItemCount } : {}),
        ...(typeof playlist.publishedAt === "string" && Number.isFinite(Date.parse(playlist.publishedAt))
          ? { publishedAt: new Date(playlist.publishedAt).toISOString() }
          : {}),
      });
  }
  return {
    channelId: typeof record.channelId === "string" ? record.channelId : "",
    channelTitle: typeof record.channelTitle === "string" ? record.channelTitle : "",
    playlists,
    truncated: record.truncated === true,
    savedAt: record.savedAt,
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      if (!request.result.objectStoreNames.contains(VIDEOS_STORE)) request.result.createObjectStore(VIDEOS_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readPlaylistCache(): Promise<PlaylistCache | null> {
  try {
    const db = await openDb();
    const value = await new Promise<unknown>((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return parsePlaylistCache(value);
  } catch {
    return null;
  }
}

export async function writePlaylistCache(cache: PlaylistCache): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const request = db.transaction(STORE, "readwrite").objectStore(STORE).put(cache, KEY);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
    db.close();
  } catch {
    // A full or blocked browser store should not stop the list from showing.
  }
}

export async function clearPlaylistCache(): Promise<void> {
  try {
    const db = await openDb();
    const transaction = db.transaction([STORE, VIDEOS_STORE], "readwrite");
    transaction.objectStore(STORE).delete(KEY);
    transaction.objectStore(VIDEOS_STORE).clear();
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  } catch {
    // Ignore. The next sign-in overwrites the saved list.
  }
}

export { openDb, VIDEOS_STORE };
