import { fetchOEmbed, fetchVideo, googleConfigured, YoutubeError } from "@/lib/google";
import { parseVideoId, thumbnailUrl } from "@/lib/video-id";
import { readSession } from "@/lib/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const videoId = parseVideoId(url.searchParams.get("url") ?? "");
  if (!videoId) {
    return Response.json({ error: "That doesn't look like a YouTube video link." }, { status: 400 });
  }

  if (googleConfigured()) {
    const session = await readSession();
    if (session) {
      try {
        const video = await fetchVideo(session.accessToken, videoId);
        if (!video) {
          return Response.json(
            { error: "That video isn't available to this YouTube account." },
            { status: 404 },
          );
        }
        return Response.json({ video });
      } catch (error) {
        if (!(error instanceof YoutubeError)) {
          return Response.json({ error: "Couldn't look up that video." }, { status: 502 });
        }
      }
    }
  }

  try {
    const embedded = await fetchOEmbed(videoId);
    if (embedded) return Response.json({ video: embedded });
  } catch {
    // Public title lookup is optional. The id and thumbnail still work.
  }

  return Response.json({
    video: {
      id: videoId,
      title: "YouTube video",
      channel: "",
      thumbnail: thumbnailUrl(videoId),
      duration: null,
      partial: true,
    },
  });
}
