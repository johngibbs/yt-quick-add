import { addVideoToPlaylists, fetchVideo, googleConfigured, YoutubeError } from "@/lib/google";
import { sameOrigin } from "@/lib/origin";
import { classifyPlaylistId } from "@/lib/playlists";
import { readSession } from "@/lib/session";
import { parseVideoId } from "@/lib/video-id";

const MAX_PLAYLISTS = 20;

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "This action has to start from YT Playlist Quick Add." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Missing video or playlists." }, { status: 400 });
  }

  const record = body && typeof body === "object" ? (body as { url?: unknown; playlistIds?: unknown }) : {};
  const videoId = parseVideoId(typeof record.url === "string" ? record.url : "");
  const playlistIds = Array.isArray(record.playlistIds)
    ? [...new Set(record.playlistIds.filter((id): id is string => typeof id === "string"))]
    : [];

  if (!videoId) {
    return Response.json({ error: "Paste a YouTube video link first." }, { status: 400 });
  }
  if (playlistIds.length === 0) {
    return Response.json({ error: "Select at least one playlist." }, { status: 400 });
  }
  if (playlistIds.length > MAX_PLAYLISTS) {
    return Response.json(
      { error: `Add to ${MAX_PLAYLISTS} playlists at a time, then run it again.` },
      { status: 400 },
    );
  }

  const blocked = playlistIds.filter((id) => classifyPlaylistId(id) === "blocked");
  const invalid = playlistIds.filter((id) => classifyPlaylistId(id) === "invalid");
  if (invalid.length > 0) {
    return Response.json({ error: "One of those playlists isn't valid." }, { status: 400 });
  }

  if (!googleConfigured()) {
    return Response.json({
      sample: true,
      results: playlistIds.map((playlistId) => ({
        playlistId,
        status: blocked.includes(playlistId) ? "failed" : "sample",
        message: blocked.includes(playlistId)
          ? "Watch Later and Liked videos can't be edited here"
          : "Sample only",
      })),
    });
  }

  const session = await readSession();
  if (!session) {
    return Response.json({ error: "Connect YouTube first." }, { status: 401 });
  }

  if (blocked.length === playlistIds.length) {
    return Response.json({
      sample: false,
      results: blocked.map((playlistId) => ({
        playlistId,
        status: "failed" as const,
        message: "Watch Later and Liked videos can't be edited here",
      })),
    });
  }

  try {
    const video = await fetchVideo(session.accessToken, videoId);
    if (!video) {
      return Response.json(
        { error: "That video isn't available to this YouTube account." },
        { status: 404 },
      );
    }
  } catch (error) {
    const message = error instanceof YoutubeError ? error.message : "Couldn't check that video.";
    const status = error instanceof YoutubeError && error.status === 401 ? 401 : 502;
    return Response.json({ error: message }, { status });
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
  return Response.json({ sample: false, results });
}
