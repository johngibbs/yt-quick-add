import { openDb, VIDEOS_STORE } from "./playlist-cache";
import { parsePlaylistVideos, type PlaylistVideos } from "./playlist-videos";

export async function readPlaylistVideos(): Promise<Map<string, string[]>> {
  const entries = await readPlaylistVideoEntries();
  return new Map(entries.map((entry) => [entry.playlistId, entry.videoIds]));
}

export async function readPlaylistVideoEntries(): Promise<PlaylistVideos[]> {
  try {
    const db = await openDb();
    const values = await new Promise<unknown[]>((resolve, reject) => {
      const request = db.transaction(VIDEOS_STORE, "readonly").objectStore(VIDEOS_STORE).getAll();
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result : []);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return values.flatMap((value) => {
      const parsed = parsePlaylistVideos(value);
      return parsed ? [parsed] : [];
    });
  } catch {
    return [];
  }
}

export async function deletePlaylistVideos(playlistId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(VIDEOS_STORE, "readwrite").objectStore(VIDEOS_STORE).delete(playlistId);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  db.close();
}

export async function writePlaylistVideos(entry: PlaylistVideos): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(VIDEOS_STORE, "readwrite").objectStore(VIDEOS_STORE).put(entry, entry.playlistId);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
  db.close();
}
