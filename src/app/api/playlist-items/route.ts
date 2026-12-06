import { connection } from "next/server";
import { actionAllowed } from "@/lib/extension-auth";
import { googleConfigured, listPlaylistVideoPage, YoutubeError } from "@/lib/google";
import { classifyPlaylistId } from "@/lib/playlists";
import { jsonWithSession, readRequestSession } from "@/lib/session";

export async function GET(request: Request) {
  await connection();
  if (!actionAllowed(request)) {
    return Response.json({ error: "This action has to start from YT Playlist Quick Add." }, { status: 403 });
  }
  const auth = await readRequestSession(request);
  if (!googleConfigured()) {
    return jsonWithSession({ videoIds: [], nextPageToken: null }, auth);
  }
  const session = auth.session;
  if (!session) {
    return jsonWithSession({ error: "Connect YouTube first." }, auth, 401);
  }

  const url = new URL(request.url);
  const playlistId = url.searchParams.get("playlistId") ?? "";
  const pageToken = url.searchParams.get("pageToken") ?? "";
  if (classifyPlaylistId(playlistId) !== "ok") {
    return jsonWithSession({ error: "That playlist isn't valid." }, auth, 400);
  }
  if (pageToken.length > 2000) {
    return jsonWithSession({ error: "That page token isn't valid." }, auth, 400);
  }

  try {
    const page = await listPlaylistVideoPage(session.accessToken, playlistId, pageToken || undefined);
    return jsonWithSession(page, auth);
  } catch (error) {
    if (error instanceof YoutubeError && (error.reason === "rateLimitExceeded" || error.status === 429)) {
      return jsonWithSession(
        { error: "Too many requests. Slow down a little and try again in a minute." },
        auth,
        429,
      );
    }
    if (error instanceof YoutubeError && (error.status === 401 || error.reason === "invalidCredentials")) {
      return jsonWithSession({ error: "YouTube session expired. Connect again." }, auth, 401);
    }
    const message = error instanceof YoutubeError ? error.message : "Couldn't read that playlist.";
    return jsonWithSession({ error: message }, auth, 502);
  }
}
