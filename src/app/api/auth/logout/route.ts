import { clearSession, readSession } from "@/lib/session";
import { revokeToken } from "@/lib/google";
import { sameOrigin } from "@/lib/origin";

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return Response.json({ error: "This action has to start from YT Playlist Quick Add." }, { status: 403 });
  }
  const session = await readSession();
  await clearSession();
  if (session?.refreshToken) await revokeToken(session.refreshToken);
  return Response.json({ ok: true });
}
