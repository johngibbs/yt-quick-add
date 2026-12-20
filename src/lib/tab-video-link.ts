export const TAB_URL_UNREADABLE = "Couldn't read this tab's address.";

export type CurrentTabUrl =
  | { ok: true; url: string }
  | { ok: false; reason: string };

/** Use the current tab URL as-is. A non-YouTube link is left for the usual lookup warning. */
export function currentTabUrl(url: string | null | undefined): CurrentTabUrl {
  const trimmed = url?.trim() ?? "";
  if (!trimmed) return { ok: false, reason: TAB_URL_UNREADABLE };
  return { ok: true, url: trimmed };
}
