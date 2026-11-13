import { connection } from "next/server";
import { googleConfigured } from "@/lib/google";
import { readSession } from "@/lib/session";

export async function GET() {
  await connection();
  if (!googleConfigured()) {
    return Response.json({ status: "sample", channelId: null, channelTitle: null });
  }
  const session = await readSession();
  if (!session) {
    return Response.json({ status: "signed_out", channelId: null, channelTitle: null });
  }
  return Response.json({
    status: "connected",
    channelId: session.channelId,
    channelTitle: session.channelTitle,
  });
}
