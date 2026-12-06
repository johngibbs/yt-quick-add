import { connection } from "next/server";
import { bearerToken } from "@/lib/extension-auth";
import { googleConfigured } from "@/lib/google";
import { ensureChannelThumbnail, readRequestSession, withSessionSeal } from "@/lib/session";

export async function GET(request: Request) {
  await connection();
  if (!googleConfigured()) {
    return Response.json({ status: "sample", channelId: null, channelTitle: null, channelThumbnail: null });
  }
  const auth = await readRequestSession(request);
  if (!auth.session) {
    return Response.json({ status: "signed_out", channelId: null, channelTitle: null, channelThumbnail: null });
  }
  const current = await ensureChannelThumbnail(auth.session);
  const body = Response.json({
    status: "connected",
    channelId: current.session.channelId,
    channelTitle: current.session.channelTitle,
    channelThumbnail: current.session.channelThumbnail || null,
  });
  if (!bearerToken(request)) return body;
  return withSessionSeal(body, current.seal ?? auth.nextSeal);
}
