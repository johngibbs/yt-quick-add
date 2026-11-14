import { connection } from "next/server";
import { googleConfigured, listPlaylistVideoPage, YoutubeError } from "@/lib/google";
import { sameOrigin } from "@/lib/origin";
import { classifyPlaylistId } from "@/lib/playlists";
import { readSession } from "@/lib/session";

export async function GET(request: Request) {
  await connection();
  if (!sameOrigin(request)) {
    return Response.json({ error: "This action has to start from YT Playlist Quick Add." }, { status: 403 });
  }
  if (!googleConfigured()) {
    return Response.json({ videoIds: [], nextPageToken: null });
  }
  const session = await readSession();
  if (!session) {
    return Response.json({ error: "Connect YouTube first." }, { status: 401 });
  }

  const url = new URL(request.url);
  const playlistId = url.searchParams.get("playlistId") ?? "";
  const pageToken = url.searchParams.get("pageToken") ?? "";
  if (classifyPlaylistId(playlistId) !== "ok") {
    return Response.json({ error: "That playlist isn't valid." }, { status: 400 });
  }
  if (pageToken.length > 2000) {
    return Response.json({ error: "That page token isn't valid." }, { status: 400 });
  }

  try {
    const page = await listPlaylistVideoPage(session.accessToken, playlistId, pageToken || undefined);
    return Response.json(page);
  } catch (error) {
    if (error instanceof YoutubeError && (error.reason === "rateLimitExceeded" || error.status === 429)) {
      return Response.json(
        { error: "Too many requests. Slow down a little and try again in a minute." },
        { status: 429 },
      );
    }
    if (error instanceof YoutubeError && (error.status === 401 || error.reason === "invalidCredentials")) {
      return Response.json({ error: "YouTube session expired. Connect again." }, { status: 401 });
    }
    const message = error instanceof YoutubeError ? error.message : "Couldn't read that playlist.";
    return Response.json({ error: message }, { status: 502 });
  }
}
