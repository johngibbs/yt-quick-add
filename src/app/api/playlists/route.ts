import { connection } from "next/server";
import { googleConfigured, listPlaylists, YoutubeError } from "@/lib/google";
import { SAMPLE_PLAYLISTS } from "@/lib/sample-playlists";
import { jsonWithSession, readRequestSession } from "@/lib/session";

export async function GET(request: Request) {
  await connection();
  const auth = await readRequestSession(request);
  if (!googleConfigured()) {
    return jsonWithSession(
      {
        status: "sample",
        sample: true,
        channelTitle: null,
        channelThumbnail: null,
        playlists: SAMPLE_PLAYLISTS,
      },
      auth,
    );
  }

  const session = auth.session;
  if (!session) {
    return jsonWithSession(
      {
        status: "signed_out",
        sample: false,
        channelTitle: null,
        channelThumbnail: null,
        playlists: [],
      },
      auth,
    );
  }

  try {
    const { playlists, truncated } = await listPlaylists(session.accessToken);
    return jsonWithSession(
      {
        status: "connected",
        sample: false,
        channelId: session.channelId,
        channelTitle: session.channelTitle,
        channelThumbnail: session.channelThumbnail || null,
        truncated,
        playlists,
      },
      auth,
    );
  } catch (error) {
    if (error instanceof YoutubeError && (error.status === 401 || error.reason === "invalidCredentials")) {
      return jsonWithSession({ error: "YouTube session expired. Connect again." }, auth, 401);
    }
    const message = error instanceof YoutubeError ? error.message : "Couldn't load your playlists.";
    return jsonWithSession({ error: message }, auth, 502);
  }
}
