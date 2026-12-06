import { actionAllowed } from "@/lib/extension-auth";
import { revokeToken } from "@/lib/google";
import { clearSession, readRequestSession } from "@/lib/session";

export async function POST(request: Request) {
  if (!actionAllowed(request)) {
    return Response.json({ error: "This action has to start from YT Playlist Quick Add." }, { status: 403 });
  }
  const auth = await readRequestSession(request);
  await clearSession();
  if (auth.session?.refreshToken) await revokeToken(auth.session.refreshToken);
  return Response.json({ ok: true });
}
