import { connection } from "next/server";
import { fetchPlaylist, googleConfigured, YoutubeError } from "@/lib/google";
import { classifyPlaylistId } from "@/lib/playlists";
import { SAMPLE_PLAYLISTS } from "@/lib/sample-playlists";
import { jsonWithSession, readRequestSession } from "@/lib/session";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const auth = await readRequestSession(request);
  const { id } = await context.params;
  if (classifyPlaylistId(id) !== "ok") {
    return jsonWithSession({ error: "That playlist isn't valid." }, auth, 400);
  }

  if (!googleConfigured()) {
    const playlist = SAMPLE_PLAYLISTS.find((item) => item.id === id) ?? null;
    if (!playlist) return jsonWithSession({ error: "That playlist is no longer available." }, auth, 404);
    return jsonWithSession({ status: "sample", playlist }, auth);
  }

  const session = auth.session;
  if (!session) {
    return jsonWithSession({ error: "Connect YouTube first." }, auth, 401);
  }

  try {
    const playlist = await fetchPlaylist(session.accessToken, id);
    if (!playlist) return jsonWithSession({ error: "That playlist is no longer on your channel." }, auth, 404);
    return jsonWithSession({ status: "connected", playlist }, auth);
  } catch (error) {
    if (error instanceof YoutubeError && (error.status === 401 || error.reason === "invalidCredentials")) {
      return jsonWithSession({ error: "YouTube session expired. Connect again." }, auth, 401);
    }
    const message = error instanceof YoutubeError ? error.message : "Couldn't refresh that playlist.";
    return jsonWithSession({ error: message }, auth, 502);
  }
}
