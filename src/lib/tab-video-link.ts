import { parseVideoId } from "./video-id";

export const TAB_URL_UNREADABLE = "Couldn't read this tab's address.";
export const TAB_NOT_YOUTUBE_VIDEO = "This tab is not a YouTube video.";

export type TabVideoLink =
  | { ok: true; url: string }
  | { ok: false; reason: string };

/** Fill Video link only when the current tab URL is a YouTube video. */
export function tabVideoLink(url: string | null | undefined): TabVideoLink {
  const trimmed = url?.trim() ?? "";
  if (!trimmed) return { ok: false, reason: TAB_URL_UNREADABLE };
  if (!parseVideoId(trimmed)) return { ok: false, reason: TAB_NOT_YOUTUBE_VIDEO };
  return { ok: true, url: trimmed };
}
