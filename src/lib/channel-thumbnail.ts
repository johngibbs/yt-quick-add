const CHANNEL_THUMBNAIL_HOSTS = new Set(["yt3.ggpht.com", "yt3.googleusercontent.com"]);

export function channelThumbnailFromSnippet(thumbnails: unknown): string | null {
  if (!thumbnails || typeof thumbnails !== "object") return null;
  const record = thumbnails as Record<string, unknown>;
  for (const key of ["medium", "high", "default"]) {
    const entry = record[key];
    if (!entry || typeof entry !== "object") continue;
    const url = (entry as { url?: unknown }).url;
    if (typeof url !== "string") continue;
    const safe = safeChannelThumbnailUrl(url);
    if (safe) return safe;
  }
  return null;
}

export function safeChannelThumbnailUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (!CHANNEL_THUMBNAIL_HOSTS.has(parsed.hostname)) return null;
    return trimmed;
  } catch {
    return null;
  }
}
