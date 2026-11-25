import { copyVideosToPlaylist, deletePlaylist, googleConfigured, YoutubeError } from "@/lib/google";
import { sameOrigin } from "@/lib/origin";
import { classifyPlaylistId } from "@/lib/playlists";
import { readSession } from "@/lib/session";
import { parseVideoId } from "@/lib/video-id";

const MAX_VIDEOS = 4;

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "This action has to start from YT Playlist Quick Add." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Missing merge details." }, { status: 400 });
  }

  const record = body && typeof body === "object" ? (body as { action?: unknown; targetId?: unknown; playlistId?: unknown; videoIds?: unknown }) : {};
  if (record.action === "delete") {
    return deleteSource(typeof record.playlistId === "string" ? record.playlistId : "");
  }
  if (record.action !== "copy") {
    return Response.json({ error: "That merge action isn't valid." }, { status: 400 });
  }
  return copyBatch(
    typeof record.targetId === "string" ? record.targetId : "",
    Array.isArray(record.videoIds) ? record.videoIds : [],
  );
}

async function copyBatch(targetId: string, videoIds: unknown[]) {
  if (classifyPlaylistId(targetId) !== "ok") {
    return Response.json({ error: "The playlist that stays isn't valid." }, { status: 400 });
  }
  if (videoIds.length === 0 || videoIds.length > MAX_VIDEOS) {
    return Response.json({ error: `Copy 1 to ${MAX_VIDEOS} videos at a time.` }, { status: 400 });
  }
  const ids: string[] = [];
  for (const id of videoIds) {
    if (typeof id !== "string" || parseVideoId(id) !== id || ids.includes(id)) {
      return Response.json({ error: "One of those videos isn't valid." }, { status: 400 });
    }
    ids.push(id);
  }

  if (!googleConfigured()) {
    return Response.json({
      sample: true,
      stopped: null,
      results: ids.map((videoId) => ({ videoId, status: "sample", message: "Sample only" })),
    });
  }

  const session = await readSession();
  if (!session) {
    return Response.json({ error: "Connect YouTube first." }, { status: 401 });
  }

  try {
    const copied = await copyVideosToPlaylist(session.accessToken, targetId, ids);
    return Response.json({ sample: false, ...copied });
  } catch (error) {
    return youtubeFailure(error, "Couldn't copy those videos.");
  }
}

async function deleteSource(playlistId: string) {
  if (classifyPlaylistId(playlistId) !== "ok") {
    return Response.json({ error: "That playlist isn't valid." }, { status: 400 });
  }
  if (!googleConfigured()) {
    return Response.json({ sample: true, deleted: true });
  }
  const session = await readSession();
  if (!session) {
    return Response.json({ error: "Connect YouTube first." }, { status: 401 });
  }
  try {
    await deletePlaylist(session.accessToken, playlistId);
    return Response.json({ sample: false, deleted: true });
  } catch (error) {
    return youtubeFailure(error, "Couldn't delete that playlist.");
  }
}

function youtubeFailure(error: unknown, fallback: string) {
  if (error instanceof YoutubeError && (error.status === 401 || error.reason === "invalidCredentials")) {
    return Response.json({ error: "YouTube session expired. Connect again." }, { status: 401 });
  }
  const message = error instanceof YoutubeError ? error.message : fallback;
  return Response.json({ error: message }, { status: 502 });
}
