import { actionAllowed } from "@/lib/extension-auth";
import { addVideoToPlaylists, fetchVideo, googleConfigured, YoutubeError } from "@/lib/google";
import { classifyPlaylistId } from "@/lib/playlists";
import { jsonWithSession, readRequestSession } from "@/lib/session";
import { parseVideoId } from "@/lib/video-id";

const MAX_PLAYLISTS = 20;

export async function POST(request: Request) {
  if (!actionAllowed(request)) {
    return Response.json({ error: "This action has to start from YT Playlist Quick Add." }, { status: 403 });
  }
  const auth = await readRequestSession(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonWithSession({ error: "Missing video or playlists." }, auth, 400);
  }

  const record = body && typeof body === "object" ? (body as { url?: unknown; playlistIds?: unknown }) : {};
  const videoId = parseVideoId(typeof record.url === "string" ? record.url : "");
  const playlistIds = Array.isArray(record.playlistIds)
    ? [...new Set(record.playlistIds.filter((id): id is string => typeof id === "string"))]
    : [];

  if (!videoId) {
    return jsonWithSession({ error: "Paste a YouTube video link first." }, auth, 400);
  }
  if (playlistIds.length === 0) {
    return jsonWithSession({ error: "Select at least one playlist." }, auth, 400);
  }
  if (playlistIds.length > MAX_PLAYLISTS) {
    return jsonWithSession({ error: `Add to ${MAX_PLAYLISTS} playlists at a time, then run it again.` }, auth, 400);
  }

  const blocked = playlistIds.filter((id) => classifyPlaylistId(id) === "blocked");
  const invalid = playlistIds.filter((id) => classifyPlaylistId(id) === "invalid");
  if (invalid.length > 0) {
    return jsonWithSession({ error: "One of those playlists isn't valid." }, auth, 400);
  }

  if (!googleConfigured()) {
    return jsonWithSession(
      {
        sample: true,
        results: playlistIds.map((playlistId) => ({
          playlistId,
          status: blocked.includes(playlistId) ? "failed" : "sample",
          message: blocked.includes(playlistId)
            ? "Watch Later and Liked videos can't be edited here"
            : "Sample only",
        })),
      },
      auth,
    );
  }

  const session = auth.session;
  if (!session) {
    return jsonWithSession({ error: "Connect YouTube first." }, auth, 401);
  }

  if (blocked.length === playlistIds.length) {
    return jsonWithSession(
      {
        sample: false,
        results: blocked.map((playlistId) => ({
          playlistId,
          status: "failed" as const,
          message: "Watch Later and Liked videos can't be edited here",
        })),
      },
      auth,
    );
  }

  try {
    const video = await fetchVideo(session.accessToken, videoId);
    if (!video) {
      return jsonWithSession({ error: "That video isn't available to this YouTube account." }, auth, 404);
    }
  } catch (error) {
    const message = error instanceof YoutubeError ? error.message : "Couldn't check that video.";
    const status = error instanceof YoutubeError && error.status === 401 ? 401 : 502;
    return jsonWithSession({ error: message }, auth, status);
  }

  const editable = playlistIds.filter((id) => !blocked.includes(id));
  const added = await addVideoToPlaylists(session.accessToken, videoId, editable);
  const results = [
    ...added,
    ...blocked.map((playlistId) => ({
      playlistId,
      status: "failed" as const,
      message: "Watch Later and Liked videos can't be edited here",
    })),
  ];
  return jsonWithSession({ sample: false, results }, auth);
}
