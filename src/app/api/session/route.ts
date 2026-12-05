import { connection } from "next/server";
import { googleConfigured } from "@/lib/google";
import { ensureChannelThumbnail, readSession } from "@/lib/session";

export async function GET() {
  await connection();
  if (!googleConfigured()) {
    return Response.json({ status: "sample", channelId: null, channelTitle: null, channelThumbnail: null });
  }
  const session = await readSession();
  if (!session) {
    return Response.json({ status: "signed_out", channelId: null, channelTitle: null, channelThumbnail: null });
  }
  const current = await ensureChannelThumbnail(session);
  return Response.json({
    status: "connected",
    channelId: current.channelId,
    channelTitle: current.channelTitle,
    channelThumbnail: current.channelThumbnail || null,
  });
}
