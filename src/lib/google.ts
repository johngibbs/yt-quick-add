import { channelThumbnailFromSnippet } from "./channel-thumbnail";
import { formatIsoDuration, thumbnailUrl } from "./video-id";
import type { Playlist, Privacy } from "./playlists";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const YOUTUBE = "https://www.googleapis.com/youtube/v3";

export const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube";

export type VideoDetails = {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration: string | null;
  partial: boolean;
};

export type AddStatus = "added" | "already" | "failed";

export type AddOutcome = {
  playlistId: string;
  status: AddStatus;
  message: string;
  reason?: string;
};

type TokenBundle = {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
};

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function googleClientId(): string {
  return process.env.GOOGLE_CLIENT_ID ?? "";
}

export function googleClientSecret(): string {
  return process.env.GOOGLE_CLIENT_SECRET ?? "";
}

export function authorizationUrl(redirectUri: string, state: string, challenge: string): string {
  const params = new URLSearchParams({
    client_id: googleClientId(),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: YOUTUBE_SCOPE,
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `${AUTH_URL}?${params.toString()}`;
}

const REASON_MESSAGES: Record<string, string> = {
  videoAlreadyInPlaylist: "Already in this playlist",
  playlistNotFound: "Playlist not found",
  videoNotFound: "That video isn't available",
  playlistItemsNotAccessible: "YouTube doesn't allow edits to this playlist",
  forbidden: "You don't have permission to edit this playlist",
  insufficientPermissions: "Reconnect YouTube and allow account access",
  quotaExceeded: "YouTube's daily quota for this app is used up. Try again tomorrow.",
  rateLimitExceeded: "Too many requests. Slow down a little and try again in a minute.",
  userRateLimitExceeded: "Too many requests. Slow down a little and try again in a minute.",
  playlistContainsMaximumNumberOfVideos: "This playlist already has the maximum number of videos.",
  accessNotConfigured: "Enable YouTube Data API v3 on the Google Cloud project for this OAuth client.",
  ACCESS_TOKEN_SCOPE_INSUFFICIENT: "Reconnect YouTube and allow account access",
  authError: "YouTube session expired. Connect again.",
  invalidCredentials: "YouTube session expired. Connect again.",
};

export class YoutubeError extends Error {
  status: number;
  reason: string;

  constructor(status: number, reason: string) {
    super(REASON_MESSAGES[reason] ?? "YouTube couldn't complete that request.");
    this.status = status;
    this.reason = reason;
  }
}

function reasonFrom(body: unknown): string {
  if (!body || typeof body !== "object") return "request_failed";
  const error = (body as { error?: unknown }).error;
  if (!error || typeof error !== "object") return "request_failed";
  const record = error as { status?: unknown; errors?: unknown; message?: unknown };
  const errors = Array.isArray(record.errors) ? record.errors : [];
  const first = errors[0];
  if (first && typeof first === "object" && typeof (first as { reason?: unknown }).reason === "string") {
    return (first as { reason: string }).reason;
  }
  if (typeof record.status === "string" && /^[A-Za-z0-9_]+$/.test(record.status)) return record.status;
  if (typeof record.message === "string" && /precondition check failed/i.test(record.message)) return "failedPrecondition";
  return "request_failed";
}

function apiMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const error = (body as { error?: unknown }).error;
  if (!error || typeof error !== "object") return null;
  const message = (error as { message?: unknown }).message;
  if (typeof message !== "string") return null;
  const compact = message.replace(/\s+/g, " ").trim();
  return compact ? compact.slice(0, 180) : null;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function oauthErrorCode(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const code = (payload as { error?: unknown }).error;
  if (typeof code !== "string" || !/^[a-z0-9_]{1,64}$/.test(code)) return null;
  return code;
}

/** Reason stored on a failed token response. Only `invalid_grant` means the refresh token is dead. */
export function tokenFailureReason(status: number, payload: unknown): string {
  return oauthErrorCode(payload) ?? (status === 401 ? "invalidCredentials" : "request_failed");
}

async function tokenRequest(body: URLSearchParams): Promise<TokenBundle> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const payload = await readJson(response);
  if (!response.ok || !payload || typeof payload !== "object") {
    throw new YoutubeError(response.status, tokenFailureReason(response.status, payload));
  }
  const record = payload as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown };
  if (typeof record.access_token !== "string") {
    throw new YoutubeError(response.status, "invalidCredentials");
  }
  const expiresIn = typeof record.expires_in === "number" ? record.expires_in : 3600;
  return {
    accessToken: record.access_token,
    refreshToken: typeof record.refresh_token === "string" ? record.refresh_token : undefined,
    expiresAt: Date.now() + expiresIn * 1000,
  };
}

export function exchangeCode(code: string, redirectUri: string, verifier: string): Promise<TokenBundle> {
  return tokenRequest(
    new URLSearchParams({
      code,
      client_id: googleClientId(),
      client_secret: googleClientSecret(),
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  );
}

export function refreshAccessToken(refreshToken: string): Promise<TokenBundle> {
  return tokenRequest(
    new URLSearchParams({
      refresh_token: refreshToken,
      client_id: googleClientId(),
      client_secret: googleClientSecret(),
      grant_type: "refresh_token",
    }),
  );
}

export async function revokeToken(token: string): Promise<void> {
  await fetch(TOKEN_URL.replace("/token", "/revoke"), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  }).catch(() => undefined);
}

async function youtube(path: string, token: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${YOUTUBE}/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const payload = await readJson(response);
  if (!response.ok) {
    const reason = reasonFrom(payload);
    const error = new YoutubeError(response.status, reason);
    if (!REASON_MESSAGES[reason]) {
      const message = apiMessage(payload);
      if (message) error.message = message;
    }
    throw error;
  }
  return payload;
}

function asPrivacy(value: unknown): Privacy {
  if (value === "public" || value === "unlisted" || value === "private") return value;
  return "private";
}

function publishedAtFrom(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return undefined;
  return new Date(time).toISOString();
}

function playlistFromApi(item: unknown): Playlist | null {
  if (!item || typeof item !== "object") return null;
  const record = item as {
    id?: unknown;
    snippet?: { title?: unknown; description?: unknown; publishedAt?: unknown };
    contentDetails?: { itemCount?: unknown };
    status?: { privacyStatus?: unknown };
  };
  if (typeof record.id !== "string" || typeof record.snippet?.title !== "string") return null;
  const publishedAt = publishedAtFrom(record.snippet.publishedAt);
  return {
    id: record.id,
    title: record.snippet.title.slice(0, 300),
    description: typeof record.snippet.description === "string" ? record.snippet.description.slice(0, 500) : "",
    privacy: asPrivacy(record.status?.privacyStatus),
    itemCount: typeof record.contentDetails?.itemCount === "number" ? record.contentDetails.itemCount : 0,
    ...(publishedAt ? { publishedAt } : {}),
  };
}

export async function fetchChannel(
  token: string,
): Promise<{ id: string; title: string; thumbnail: string | null }> {
  const payload = await youtube("channels?part=snippet&mine=true", token);
  const items = (payload as { items?: unknown }).items;
  const first = Array.isArray(items) ? items[0] : null;
  if (!first || typeof first !== "object") {
    throw new YoutubeError(404, "channelClosed");
  }
  const record = first as { id?: unknown; snippet?: { title?: unknown; thumbnails?: unknown } };
  return {
    id: typeof record.id === "string" ? record.id : "",
    title: typeof record.snippet?.title === "string" ? record.snippet.title.slice(0, 200) : "Your channel",
    thumbnail: channelThumbnailFromSnippet(record.snippet?.thumbnails),
  };
}

const MAX_PLAYLIST_PAGES = 100;

export async function listPlaylists(token: string): Promise<{ playlists: Playlist[]; truncated: boolean }> {
  const playlists: Playlist[] = [];
  const seenIds = new Set<string>();
  let pageToken = "";
  const seenPages = new Set<string>();
  let truncated = false;

  for (let page = 0; page < MAX_PLAYLIST_PAGES; page += 1) {
    const params = new URLSearchParams({
      part: "snippet,contentDetails,status",
      mine: "true",
      maxResults: "50",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const payload = await youtube(`playlists?${params.toString()}`, token);
    const items = (payload as { items?: unknown }).items;
    if (Array.isArray(items)) {
      for (const item of items) {
        const playlist = playlistFromApi(item);
        if (!playlist || seenIds.has(playlist.id)) continue;
        seenIds.add(playlist.id);
        playlists.push(playlist);
      }
    }
    const next = (payload as { nextPageToken?: unknown }).nextPageToken;
    if (typeof next !== "string" || next.length === 0 || seenPages.has(next)) break;
    if (page === MAX_PLAYLIST_PAGES - 1) {
      truncated = true;
      break;
    }
    seenPages.add(next);
    pageToken = next;
  }

  return { playlists, truncated };
}

export async function fetchPlaylist(token: string, playlistId: string): Promise<Playlist | null> {
  const params = new URLSearchParams({
    part: "snippet,contentDetails,status",
    id: playlistId,
  });
  const payload = await youtube(`playlists?${params.toString()}`, token);
  const items = (payload as { items?: unknown }).items;
  const first = Array.isArray(items) ? items[0] : null;
  return playlistFromApi(first);
}

export async function listPlaylistVideoPage(
  token: string,
  playlistId: string,
  pageToken?: string,
): Promise<{ videoIds: string[]; nextPageToken: string | null }> {
  const params = new URLSearchParams({
    part: "contentDetails",
    playlistId,
    maxResults: "50",
  });
  if (pageToken) params.set("pageToken", pageToken);
  const payload = await youtube(`playlistItems?${params.toString()}`, token);
  const items = (payload as { items?: unknown }).items;
  const videoIds: string[] = [];
  if (Array.isArray(items)) {
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      const videoId = (item as { contentDetails?: { videoId?: unknown } }).contentDetails?.videoId;
      if (typeof videoId === "string" && videoId) videoIds.push(videoId);
    }
  }
  const next = (payload as { nextPageToken?: unknown }).nextPageToken;
  return { videoIds, nextPageToken: typeof next === "string" && next ? next : null };
}

export async function fetchVideo(token: string, videoId: string): Promise<VideoDetails | null> {
  const payload = await youtube(`videos?part=snippet,contentDetails&id=${encodeURIComponent(videoId)}`, token);
  const items = (payload as { items?: unknown }).items;
  const first = Array.isArray(items) ? items[0] : null;
  if (!first || typeof first !== "object") return null;
  const record = first as {
    snippet?: { title?: unknown; channelTitle?: unknown };
    contentDetails?: { duration?: unknown };
  };
  return {
    id: videoId,
    title: typeof record.snippet?.title === "string" ? record.snippet.title.slice(0, 300) : "YouTube video",
    channel: typeof record.snippet?.channelTitle === "string" ? record.snippet.channelTitle.slice(0, 200) : "",
    thumbnail: thumbnailUrl(videoId),
    duration: formatIsoDuration(
      typeof record.contentDetails?.duration === "string" ? record.contentDetails.duration : null,
    ),
    partial: false,
  };
}

export async function fetchOEmbed(videoId: string): Promise<VideoDetails | null> {
  const watch = `https://www.youtube.com/watch?v=${videoId}`;
  const response = await fetch(
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`,
    { cache: "no-store", signal: AbortSignal.timeout(8_000) },
  );
  if (!response.ok) return null;
  const payload = await readJson(response);
  if (!payload || typeof payload !== "object") return null;
  const record = payload as { title?: unknown; author_name?: unknown };
  if (typeof record.title !== "string") return null;
  return {
    id: videoId,
    title: record.title.slice(0, 300),
    channel: typeof record.author_name === "string" ? record.author_name.slice(0, 200) : "",
    thumbnail: thumbnailUrl(videoId),
    duration: null,
    partial: false,
  };
}

function videoIdFromPlaylistItem(item: unknown): string | null {
  if (!item || typeof item !== "object") return null;
  const record = item as {
    contentDetails?: { videoId?: unknown };
    snippet?: { resourceId?: { videoId?: unknown } };
  };
  if (typeof record.contentDetails?.videoId === "string" && record.contentDetails.videoId) {
    return record.contentDetails.videoId;
  }
  if (typeof record.snippet?.resourceId?.videoId === "string" && record.snippet.resourceId.videoId) {
    return record.snippet.resourceId.videoId;
  }
  return null;
}

async function playlistContainsVideo(token: string, playlistId: string, videoId: string): Promise<boolean> {
  const params = new URLSearchParams({
    part: "contentDetails,snippet",
    playlistId,
    videoId,
    maxResults: "5",
  });
  const payload = await youtube(`playlistItems?${params.toString()}`, token);
  const items = (payload as { items?: unknown }).items;
  if (!Array.isArray(items)) return false;
  return items.some((item) => videoIdFromPlaylistItem(item) === videoId);
}

function alreadyInPlaylist(error: YoutubeError): boolean {
  return error.reason === "videoAlreadyInPlaylist" || error.reason === "duplicate" || error.status === 409;
}

const UNAVAILABLE_REASONS = new Set([
  "videoNotFound",
  "invalidVideoId",
  "failedPrecondition",
  "FAILED_PRECONDITION",
]);

function mentionsUnavailable(message: string): boolean {
  return /precondition check failed|video (is )?unavailable|private video|deleted video/i.test(message);
}

function videoUnavailable(error: YoutubeError): boolean {
  if (UNAVAILABLE_REASONS.has(error.reason)) return true;
  return mentionsUnavailable(error.message);
}

async function insertVideo(token: string, playlistId: string, videoId: string): Promise<AddOutcome> {
  try {
    // playlistItems.insert adds another copy when the video is already there.
    if (await playlistContainsVideo(token, playlistId, videoId)) {
      return { playlistId, status: "already", message: "Already in this playlist" };
    }
  } catch (error) {
    // A list call that cannot find the video still leaves room to insert.
    // Any other lookup failure stops here so a missed check cannot add a copy.
    if (!(error instanceof YoutubeError)) {
      return { playlistId, status: "failed", message: "Couldn't reach YouTube" };
    }
    // A missing or removed video still has to be tried. playlistItems.insert
    // rejects private, deleted, and removed videos with "Precondition check failed".
    if (!videoUnavailable(error)) {
      return { playlistId, status: "failed", message: error.message, reason: error.reason };
    }
  }

  try {
    await youtube("playlistItems?part=snippet", token, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        snippet: {
          playlistId,
          resourceId: { kind: "youtube#video", videoId },
        },
      }),
    });
    return { playlistId, status: "added", message: "Added" };
  } catch (error) {
    if (error instanceof YoutubeError && alreadyInPlaylist(error)) {
      return { playlistId, status: "already", message: "Already in this playlist" };
    }
    if (error instanceof YoutubeError) {
      return { playlistId, status: "failed", message: error.message, reason: error.reason };
    }
    return { playlistId, status: "failed", message: "Couldn't reach YouTube" };
  }
}

const COPY_STOP = {
  quota: new Set(["quotaExceeded", "dailyLimitExceeded"]),
  rate: new Set(["rateLimitExceeded", "userRateLimitExceeded"]),
  full: new Set(["playlistContainsMaximumNumberOfVideos"]),
  auth: new Set(["authError", "invalidCredentials", "insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT"]),
} as const;

export type CopyStop = "quota" | "rate" | "full" | "auth" | "failed" | null;

export type CopyVideoResult = {
  videoId: string;
  status: AddStatus | "skipped";
  message: string;
};

function copyStop(reason: string | undefined): Exclude<CopyStop, "failed" | null> | null {
  if (!reason) return null;
  if (COPY_STOP.quota.has(reason)) return "quota";
  if (COPY_STOP.rate.has(reason)) return "rate";
  if (COPY_STOP.full.has(reason)) return "full";
  if (COPY_STOP.auth.has(reason)) return "auth";
  return null;
}

export async function copyVideosToPlaylist(
  token: string,
  playlistId: string,
  videoIds: string[],
): Promise<{ results: CopyVideoResult[]; stopped: CopyStop }> {
  const results: CopyVideoResult[] = [];
  let consecutiveFailures = 0;
  for (const videoId of videoIds) {
    let outcome = await insertVideo(token, playlistId, videoId);
    if (outcome.status === "failed" && outcome.message === "Couldn't reach YouTube") {
      outcome = await insertVideo(token, playlistId, videoId);
    }
    if (
      outcome.status === "failed" &&
      ((outcome.reason && UNAVAILABLE_REASONS.has(outcome.reason)) || mentionsUnavailable(outcome.message))
    ) {
      consecutiveFailures = 0;
      results.push({ videoId, status: "skipped", message: "That video isn't available" });
      continue;
    }
    results.push({ videoId, status: outcome.status, message: outcome.message });
    if (outcome.status !== "failed") {
      consecutiveFailures = 0;
      continue;
    }
    const stopped = copyStop(outcome.reason);
    if (stopped) return { results, stopped };
    consecutiveFailures += 1;
    if (consecutiveFailures >= 3) return { results, stopped: "failed" };
  }
  return { results, stopped: null };
}

export async function deletePlaylist(token: string, playlistId: string): Promise<void> {
  await youtube(`playlists?id=${encodeURIComponent(playlistId)}`, token, { method: "DELETE" });
}

export async function addVideoToPlaylists(
  token: string,
  videoId: string,
  playlistIds: string[],
): Promise<AddOutcome[]> {
  const results = new Array<AddOutcome>(playlistIds.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(4, playlistIds.length) }, async () => {
    while (cursor < playlistIds.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await insertVideo(token, playlistIds[index], videoId);
    }
  });
  await Promise.all(workers);
  return results;
}
