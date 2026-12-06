import { fetchOEmbed, fetchVideo, googleConfigured, YoutubeError } from "@/lib/google";
import { jsonWithSession, readRequestSession } from "@/lib/session";
import { parseVideoId, thumbnailUrl } from "@/lib/video-id";

export async function GET(request: Request) {
  const auth = await readRequestSession(request);
  const url = new URL(request.url);
  const videoId = parseVideoId(url.searchParams.get("url") ?? "");
  if (!videoId) {
    return jsonWithSession({ error: "That doesn't look like a YouTube video link." }, auth, 400);
  }

  if (googleConfigured()) {
    const session = auth.session;
    if (session) {
      try {
        const video = await fetchVideo(session.accessToken, videoId);
        if (!video) {
          return jsonWithSession({ error: "That video isn't available to this YouTube account." }, auth, 404);
        }
        return jsonWithSession({ video }, auth);
      } catch (error) {
        if (!(error instanceof YoutubeError)) {
          return jsonWithSession({ error: "Couldn't look up that video." }, auth, 502);
        }
      }
    }
  }

  try {
    const embedded = await fetchOEmbed(videoId);
    if (embedded) return jsonWithSession({ video: embedded }, auth);
  } catch {
    // Public title lookup is optional. The id and thumbnail still work.
  }

  return jsonWithSession(
    {
      video: {
        id: videoId,
        title: "YouTube video",
        channel: "",
        thumbnail: thumbnailUrl(videoId),
        duration: null,
        partial: true,
      },
    },
    auth,
  );
}
