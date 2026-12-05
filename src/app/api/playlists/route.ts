import { connection } from "next/server";
import { googleConfigured, listPlaylists, YoutubeError } from "@/lib/google";
import { SAMPLE_PLAYLISTS } from "@/lib/sample-playlists";
import { readSession } from "@/lib/session";

export async function GET() {
  await connection();
  if (!googleConfigured()) {
    return Response.json({
      status: "sample",
      sample: true,
      channelTitle: null,
      channelThumbnail: null,
      playlists: SAMPLE_PLAYLISTS,
    });
  }

  const session = await readSession();
  if (!session) {
    return Response.json({
      status: "signed_out",
      sample: false,
      channelTitle: null,
      channelThumbnail: null,
      playlists: [],
    });
  }

  try {
    const { playlists, truncated } = await listPlaylists(session.accessToken);
    return Response.json({
      status: "connected",
      sample: false,
      channelId: session.channelId,
      channelTitle: session.channelTitle,
      channelThumbnail: session.channelThumbnail || null,
      truncated,
      playlists,
    });
  } catch (error) {
    if (error instanceof YoutubeError && (error.status === 401 || error.reason === "invalidCredentials")) {
      return Response.json(
        { error: "YouTube session expired. Connect again." },
        { status: 401 },
      );
    }
    const message = error instanceof YoutubeError ? error.message : "Couldn't load your playlists.";
    return Response.json({ error: message }, { status: 502 });
  }
}
