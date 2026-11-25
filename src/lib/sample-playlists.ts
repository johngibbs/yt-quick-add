import type { Playlist } from "./playlists";

function sampleIds(prefix: string, count: number, start = 0): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}${String(start + index).padStart(9, "0")}`);
}

const jazz = sampleIds("jz", 36);
const jazzNewer = [...jazz.slice(0, 3), ...sampleIds("jy", 5)];
const jazzNewest = [jazz[3] ?? "jz000000003", ...sampleIds("jx", 4)];
const guitar = sampleIds("gp", 22);
const guitarNewer = [...guitar.slice(0, 2), ...sampleIds("gq", 4)];

export const SAMPLE_PLAYLIST_VIDEOS: Record<string, string[]> = {
  "sample-jazz": jazz,
  "sample-jazz-2": jazzNewer,
  "sample-jazz-3": jazzNewest,
  "sample-guitar": guitar,
  "sample-guitar-2": guitarNewer,
};

export const SAMPLE_PLAYLISTS: Playlist[] = [
  { id: "sample-jazz", title: "Late night jazz", description: "", privacy: "public", itemCount: jazz.length, publishedAt: "2023-02-01T15:00:00.000Z" },
  { id: "sample-jazz-2", title: "Late night jazz", description: "", privacy: "private", itemCount: jazzNewer.length, publishedAt: "2024-11-03T18:30:00.000Z" },
  { id: "sample-jazz-3", title: "Late night jazz", description: "", privacy: "unlisted", itemCount: jazzNewest.length, publishedAt: "2025-06-12T12:00:00.000Z" },
  { id: "sample-cooking", title: "Weeknight cooking", description: "", privacy: "unlisted", itemCount: 18, publishedAt: "2024-03-14T20:00:00.000Z" },
  { id: "sample-guitar", title: "Guitar practice", description: "", privacy: "private", itemCount: guitar.length, publishedAt: "2022-08-01T16:00:00.000Z" },
  { id: "sample-guitar-2", title: "Guitar practice", description: "", privacy: "private", itemCount: guitarNewer.length, publishedAt: "2024-01-15T17:00:00.000Z" },
  { id: "sample-talks", title: "Talks worth rewatching", description: "", privacy: "public", itemCount: 14, publishedAt: "2023-09-09T19:00:00.000Z" },
  { id: "sample-climb", title: "Climbing beta", description: "", privacy: "unlisted", itemCount: 9, publishedAt: "2025-01-20T21:00:00.000Z" },
  { id: "sample-kids", title: "Saturday songs for the kids", description: "", privacy: "private", itemCount: 27, publishedAt: "2024-06-08T14:00:00.000Z" },
  { id: "sample-recipes", title: "Recipes to try", description: "", privacy: "private", itemCount: 41, publishedAt: "2023-12-02T23:00:00.000Z" },
  { id: "sample-work", title: "Work references", description: "", privacy: "unlisted", itemCount: 11, publishedAt: "2025-04-04T13:00:00.000Z" },
  { id: "sample-travel", title: "Trip planning — Lisbon", description: "", privacy: "private", itemCount: 7, publishedAt: "2026-02-11T18:00:00.000Z" },
  { id: "sample-drums", title: "Drum lessons", description: "", privacy: "public", itemCount: 16, publishedAt: "2024-08-19T15:30:00.000Z" },
  { id: "sample-bread", title: "Bread and pastry", description: "", privacy: "unlisted", itemCount: 13, publishedAt: "2023-05-22T11:00:00.000Z" },
  { id: "sample-films", title: "Films to watch with Maya", description: "", privacy: "private", itemCount: 8, publishedAt: "2025-10-01T02:00:00.000Z" },
  { id: "sample-runs", title: "Long run soundtrack", description: "", privacy: "public", itemCount: 54, publishedAt: "2022-11-11T10:00:00.000Z" },
  { id: "sample-desk", title: "Desk setup notes", description: "", privacy: "unlisted", itemCount: 6, publishedAt: "2026-01-05T16:45:00.000Z" },
  { id: "sample-history", title: "History lectures", description: "", privacy: "public", itemCount: 19, publishedAt: "2024-04-28T19:20:00.000Z" },
  { id: "sample-spanish", title: "Spanish listening", description: "", privacy: "private", itemCount: 23, publishedAt: "2023-07-17T13:10:00.000Z" },
  { id: "sample-garden", title: "Garden this spring", description: "", privacy: "unlisted", itemCount: 5, publishedAt: "2026-03-01T15:00:00.000Z" },
  { id: "sample-demos", title: "Product demos to revisit", description: "", privacy: "private", itemCount: 10, publishedAt: "2025-08-08T22:00:00.000Z" },
];
