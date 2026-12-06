import { actionAllowed } from "@/lib/extension-auth";
import { copyVideosToPlaylist, deletePlaylist, googleConfigured, YoutubeError } from "@/lib/google";
import { classifyPlaylistId } from "@/lib/playlists";
import { jsonWithSession, readRequestSession, type RequestSession } from "@/lib/session";
import { parseVideoId } from "@/lib/video-id";

const MAX_VIDEOS = 4;

export async function POST(request: Request) {
  if (!actionAllowed(request)) {
    return Response.json({ error: "This action has to start from YT Playlist Quick Add." }, { status: 403 });
  }
  const auth = await readRequestSession(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonWithSession({ error: "Missing merge details." }, auth, 400);
  }

  const record = body && typeof body === "object" ? (body as { action?: unknown; targetId?: unknown; playlistId?: unknown; videoIds?: unknown }) : {};
  if (record.action === "delete") {
    return deleteSource(typeof record.playlistId === "string" ? record.playlistId : "", auth);
  }
  if (record.action !== "copy") {
    return jsonWithSession({ error: "That merge action isn't valid." }, auth, 400);
  }
  return copyBatch(
    typeof record.targetId === "string" ? record.targetId : "",
    Array.isArray(record.videoIds) ? record.videoIds : [],
    auth,
  );
}

async function copyBatch(targetId: string, videoIds: unknown[], auth: RequestSession) {
  if (classifyPlaylistId(targetId) !== "ok") {
    return jsonWithSession({ error: "The playlist that stays isn't valid." }, auth, 400);
  }
  if (videoIds.length === 0 || videoIds.length > MAX_VIDEOS) {
    return jsonWithSession({ error: `Copy 1 to ${MAX_VIDEOS} videos at a time.` }, auth, 400);
  }
  const ids: string[] = [];
  for (const id of videoIds) {
    if (typeof id !== "string" || parseVideoId(id) !== id || ids.includes(id)) {
      return jsonWithSession({ error: "One of those videos isn't valid." }, auth, 400);
    }
    ids.push(id);
  }

  if (!googleConfigured()) {
    return jsonWithSession(
      {
        sample: true,
        stopped: null,
        results: ids.map((videoId) => ({ videoId, status: "sample", message: "Sample only" })),
      },
      auth,
    );
  }

  const session = auth.session;
  if (!session) {
    return jsonWithSession({ error: "Connect YouTube first." }, auth, 401);
  }

  try {
    const copied = await copyVideosToPlaylist(session.accessToken, targetId, ids);
    return jsonWithSession({ sample: false, ...copied }, auth);
  } catch (error) {
    return youtubeFailure(error, "Couldn't copy those videos.", auth);
  }
}

async function deleteSource(playlistId: string, auth: RequestSession) {
  if (classifyPlaylistId(playlistId) !== "ok") {
    return jsonWithSession({ error: "That playlist isn't valid." }, auth, 400);
  }
  if (!googleConfigured()) {
    return jsonWithSession({ sample: true, deleted: true }, auth);
  }
  const session = auth.session;
  if (!session) {
    return jsonWithSession({ error: "Connect YouTube first." }, auth, 401);
  }
  try {
    await deletePlaylist(session.accessToken, playlistId);
    return jsonWithSession({ sample: false, deleted: true }, auth);
  } catch (error) {
    return youtubeFailure(error, "Couldn't delete that playlist.", auth);
  }
}

function youtubeFailure(error: unknown, fallback: string, auth: RequestSession) {
  if (error instanceof YoutubeError && (error.status === 401 || error.reason === "invalidCredentials")) {
    return jsonWithSession({ error: "YouTube session expired. Connect again." }, auth, 401);
  }
  const message = error instanceof YoutubeError ? error.message : fallback;
  return jsonWithSession({ error: message }, auth, 502);
}
