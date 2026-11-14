import { connection } from "next/server";
import { fetchPlaylist, googleConfigured, YoutubeError } from "@/lib/google";
import { classifyPlaylistId } from "@/lib/playlists";
import { SAMPLE_PLAYLISTS } from "@/lib/sample-playlists";
import { readSession } from "@/lib/session";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await context.params;
  if (classifyPlaylistId(id) !== "ok") {
    return Response.json({ error: "That playlist isn't valid." }, { status: 400 });
  }

  if (!googleConfigured()) {
    const playlist = SAMPLE_PLAYLISTS.find((item) => item.id === id) ?? null;
    if (!playlist) return Response.json({ error: "That playlist is no longer available." }, { status: 404 });
    return Response.json({ status: "sample", playlist });
  }

  const session = await readSession();
  if (!session) {
    return Response.json({ error: "Connect YouTube first." }, { status: 401 });
  }

  try {
    const playlist = await fetchPlaylist(session.accessToken, id);
    if (!playlist) return Response.json({ error: "That playlist is no longer on your channel." }, { status: 404 });
    return Response.json({ status: "connected", playlist });
  } catch (error) {
    if (error instanceof YoutubeError && (error.status === 401 || error.reason === "invalidCredentials")) {
      return Response.json({ error: "YouTube session expired. Connect again." }, { status: 401 });
    }
    const message = error instanceof YoutubeError ? error.message : "Couldn't refresh that playlist.";
    return Response.json({ error: message }, { status: 502 });
  }
}
