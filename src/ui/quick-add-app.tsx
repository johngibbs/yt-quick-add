"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Check, ChevronDown, CircleHelp, ClipboardPaste, ExternalLink, Moon, RefreshCw, Search, Sun, User, X } from "lucide-react";
import { Menu } from "@base-ui/react/menu";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { webClient, type QuickAddClient } from "@/ui/client";
import { compileTitleQuery, filterPlaylists, notePlaylistCountChanges, pinSelected, playlistCountChanged, playlistUrl, sortPlaylists, acceptPlaylistCount, duplicateGroups, keptPlaylistSelection, parseRecentUses, planMerge, recordCopiedVideos, recordPlaylistAdditions, rememberRecentUses, removePlaylists, videosToCopy, type DuplicateGroup, type MergePlan, type Playlist, type PlaylistFilter, type PlaylistSort, type Privacy, type PrivacyFilter, type RecentUse } from "@/lib/playlists";
import { clearPlaylistCache, readPlaylistCache, writePlaylistCache, type PlaylistCache } from "@/lib/playlist-cache";
import { collectPlaylistVideoIds, isRateLimit, PlaylistVideoError } from "@/lib/collect-playlist-videos";
import { deletePlaylistVideos, readPlaylistVideos, writePlaylistVideos } from "@/lib/playlist-video-store";
import { SAMPLE_PLAYLIST_VIDEOS } from "@/lib/sample-playlists";
import { indexPlaylistVideos, playlistsForVideo, replacePlaylistVideos, separateExistingPlaylists } from "@/lib/playlist-videos";
import { safeChannelThumbnailUrl } from "@/lib/channel-thumbnail";
import { parseVideoId, watchUrl } from "@/lib/video-id";
import { TAB_URL_UNREADABLE, currentTabUrl } from "@/lib/tab-video-link";
import { addButtonState } from "@/lib/add-button";
import { cn } from "cn";

type Status = "loading" | "sample" | "signed_out" | "connected";

type Video = {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration: string | null;
  partial: boolean;
};

type Result = {
  playlistId: string;
  status: "added" | "already" | "failed" | "sample";
  message: string;
};

const AUTH_MESSAGES: Record<string, string> = {
  denied: "Google sign-in was cancelled.",
  mismatch: "That sign-in expired. Connect YouTube again.",
  exchange: "Google didn't finish signing you in. Check the OAuth client and the redirect URI below, then try again.",
  api: "YouTube refused the connection. Enable YouTube Data API v3 on the Google Cloud project, and if the consent screen is in Testing, add your Google account as a test user.",
  unconfigured: "YouTube sign-in isn't turned on yet. The steps are below.",
};

const PRIVACY_FILTERS: { id: PrivacyFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "public", label: "Public" },
  { id: "unlisted", label: "Unlisted" },
  { id: "private", label: "Private" },
];

const RECENT_KEY = "quickadd-recent";
const SORT_KEY = "quickadd-sort";
const DRAFT_URL_KEY = "quickadd-draft-url";
const DRAFT_SELECTION_KEY = "quickadd-draft-selection";
const MAX_PLAYLISTS = 20;
const COPY_BATCH = 4;
const VIDEO_SYNC_PAUSE_KEY = "yt-video-sync-pause-until";
const VIDEO_SYNC_PAUSE_MS = 60_000;

function videoSyncPauseUntil(): number {
  try {
    const value = Number(sessionStorage.getItem(VIDEO_SYNC_PAUSE_KEY) || 0);
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

function pauseVideoSync(): number {
  const until = Date.now() + VIDEO_SYNC_PAUSE_MS;
  try {
    sessionStorage.setItem(VIDEO_SYNC_PAUSE_KEY, String(until));
  } catch {
    // The pause still applies for this page load.
  }
  return until;
}

function clearVideoSyncPause() {
  try {
    sessionStorage.removeItem(VIDEO_SYNC_PAUSE_KEY);
  } catch {
    // Nothing to clear.
  }
}

const PATTERN_EXAMPLES: { label: string; pattern: string }[] = [
  { label: "Either word", pattern: "night|cooking" },
  { label: "Word fragments, anywhere", pattern: "(?=.*night)(?=.*cooking)" },
  { label: "Whole words, anywhere", pattern: "(?=.*\\bnight\\b)(?=.*\\bcooking\\b)" },
  { label: "Starts with", pattern: "^guitar" },
  { label: "Ends with", pattern: "guitar$" },
  { label: "Periods must be escaped", pattern: "\\." },
];

const SORTS: { id: PlaylistSort; label: string; detail: string; short: string }[] = [
  { id: "name-asc", label: "Name, A–Z", detail: "One alphabetical list", short: "A–Z" },
  { id: "name-desc", label: "Name, Z–A", detail: "One reverse alphabetical list", short: "Z–A" },
  { id: "recent", label: "Recent on top", detail: "Newest use first, then A–Z", short: "Recent" },
  { id: "recent-name", label: "Recent on top, A–Z", detail: "Recent playlists by name, then A–Z", short: "Recent, A–Z" },
];

function readSort(): PlaylistSort {
  try {
    const value = localStorage.getItem(SORT_KEY);
    if (SORTS.some((sort) => sort.id === value)) return value as PlaylistSort;
  } catch {
    // The default order is recent playlists first.
  }
  return "recent";
}

function readRecent(): RecentUse[] {
  try {
    return parseRecentUses(JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

type Boot = {
  authMessage: string | null;
  url: string;
  recent: RecentUse[];
  sort: PlaylistSort;
  redirectUri: string;
  dark: boolean;
  selected: string[];
  setupOpen: boolean;
};

const EMPTY_BOOT: Boot = {
  authMessage: null,
  url: "",
  recent: [],
  sort: "recent",
  redirectUri: "",
  dark: false,
  selected: [],
  setupOpen: false,
};

let bootCache: Boot | null = null;
let clientOrigin = "";

function readBoot(): Boot {
  if (bootCache) return bootCache;
  const params = new URLSearchParams(window.location.search);
  const auth = params.get("auth");
  const authMessage = auth && AUTH_MESSAGES[auth] ? AUTH_MESSAGES[auth] : null;
  const shared = params.get("url") ?? params.get("v") ?? "";
  let selected: string[] = [];
  try {
    const parsed = JSON.parse(sessionStorage.getItem(DRAFT_SELECTION_KEY) ?? "[]");
    if (Array.isArray(parsed)) selected = parsed.filter((id) => typeof id === "string");
  } catch {
    selected = [];
  }
  bootCache = {
    authMessage,
    url: shared || sessionStorage.getItem(DRAFT_URL_KEY) || "",
    recent: readRecent(),
    sort: readSort(),
    redirectUri: `${clientOrigin || window.location.origin}/api/auth/callback`,
    dark: document.documentElement.classList.contains("dark"),
    selected,
    setupOpen: Boolean(authMessage),
  };
  return bootCache;
}

function subscribeBoot() {
  return () => {};
}

function privacyLabel(privacy: Privacy): string {
  if (privacy === "public") return "Public";
  if (privacy === "unlisted") return "Unlisted";
  return "Private";
}

function mergeSummary(
  kept: string,
  added: number,
  skipped: number,
  deleted: number,
  left: string[],
  problems: string[],
): string {
  const parts: string[] = [];
  if (deleted > 0) {
    parts.push(`Kept ${kept} and deleted ${deleted} other ${deleted === 1 ? "playlist" : "playlists"}.`);
  } else if (added > 0) {
    parts.push(`Copied ${added} ${added === 1 ? "video" : "videos"} onto ${kept}.`);
  }
  if (skipped > 0) {
    parts.push(`Skipped ${skipped} ${skipped === 1 ? "video" : "videos"} YouTube could not copy.`);
  }
  if (left.length > 0) {
    const why = [...new Set(problems)].slice(0, 2).join(" ");
    parts.push(`Left ${left.map((name) => `“${name}”`).join(", ")} in place${why ? `: ${why}` : ""}.`);
  } else if (problems.length > 0) {
    parts.push([...new Set(problems)].slice(-1)[0] ?? "");
  }
  if (parts.length === 0) parts.push(`Kept ${kept}.`);
  return parts.join(" ");
}

export function QuickAddApp({ client = webClient }: { client?: QuickAddClient } = {}) {
  clientOrigin = client.origin;
  const clientRef = useRef(client);
  clientRef.current = client;
  const [authGeneration, setAuthGeneration] = useState(0);
  const [status, setStatus] = useState<Status>("loading");
  const [channelTitle, setChannelTitle] = useState<string | null>(null);
  const [channelThumbnail, setChannelThumbnail] = useState<string | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [listTruncated, setListTruncated] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const boot = useSyncExternalStore(subscribeBoot, readBoot, () => EMPTY_BOOT);
  const [authDismissed, setAuthDismissed] = useState(false);
  const authMessage = authDismissed ? null : boot.authMessage;
  const [query, setQuery] = useState("");
  const [listFilter, setListFilter] = useState<PlaylistFilter>("all");
  const bootSelected = useMemo(() => new Set(boot.selected), [boot.selected]);
  const [selectedOverride, setSelectedOverride] = useState<Set<string> | null>(null);
  const selected = selectedOverride ?? bootSelected;
  const [recentOverride, setRecentOverride] = useState<RecentUse[] | null>(null);
  const recent = recentOverride ?? boot.recent;
  const [sortOverride, setSortOverride] = useState<PlaylistSort | null>(null);
  const sort = sortOverride ?? boot.sort;
  const [urlOverride, setUrlOverride] = useState<string | null>(null);
  const url = urlOverride ?? boot.url;
  const [video, setVideo] = useState<Video | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [adding, setAdding] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [setupOverride, setSetupOverride] = useState<boolean | null>(null);
  const setupOpen = setupOverride ?? boot.setupOpen;
  const redirectUri = boot.redirectUri;
  const [themeOverride, setThemeOverride] = useState<boolean | null>(null);
  const dark = themeOverride ?? boot.dark;
  const [copied, setCopied] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [mergePlanRequest, setMergePlanRequest] = useState<MergePlan | null>(null);
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});
  const [merging, setMerging] = useState(false);
  const [mergeProgress, setMergeProgress] = useState<string | null>(null);
  const [mergeNote, setMergeNote] = useState<string | null>(null);
  const [mergeSubject, setMergeSubject] = useState<string | null>(null);
  const [memberIds, setMemberIds] = useState<Set<string>>(new Set());
  const [contentSync, setContentSync] = useState<{ done: number; total: number } | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const linkedUrl = useRef(boot.url);
  const playlistsRef = useRef(playlists);
  const selectedRef = useRef(selected);
  const contentsRef = useRef(new Map<string, string[]>());
  const videoIndexRef = useRef(new Map<string, string[]>());
  const dismissedMembers = useRef(new Set<string>());
  const contentsLoaded = useRef(false);
  const syncAbortRef = useRef<AbortController | null>(null);
  const sessionEnded = useRef(false);
  const syncGeneration = useRef(0);
  const resumeTimer = useRef(0);
  const syncPlaylistVideosRef = useRef<(targets: Playlist[], signal: AbortSignal, acceptCounts: boolean) => Promise<void>>(
    async () => {},
  );
  const loadStoredVideosRef = useRef<() => Promise<void>>(async () => {});
  const videoIdRef = useRef<string | null>(null);
  const videoLookup = useRef(0);
  const statusRef = useRef(status);

  useEffect(() => {
    selectedRef.current = selected;
    statusRef.current = status;
    videoIdRef.current = video?.id ?? null;
    syncPlaylistVideosRef.current = syncPlaylistVideos;
    loadStoredVideosRef.current = loadStoredVideos;
  });

  function api(path: string, init?: RequestInit) {
    return clientRef.current.fetch(path, init);
  }

  function readPlaylist(playlistId: string, signal: AbortSignal) {
    return collectPlaylistVideoIds(playlistId, signal, (path, init) => clientRef.current.fetch(path, init));
  }

  useEffect(() => {
    return client.subscribeAuth?.(() => {
      setAuthGeneration((value) => value + 1);
    });
  }, [client]);

  async function rememberPlaylists(
    payload: {
      status?: string;
      channelId?: string | null;
      channelTitle?: string | null;
      channelThumbnail?: string | null;
      truncated?: boolean;
      playlists?: Playlist[];
    },
    options?: { reveal?: boolean },
  ): Promise<Status> {
    const reveal = options?.reveal !== false;
    const nextPlaylists = notePlaylistCountChanges(
      reveal ? playlistsRef.current : [],
      Array.isArray(payload.playlists) ? payload.playlists : [],
    );
    playlistsRef.current = nextPlaylists;
    const truncated = payload.truncated === true;
    const nextStatus = (payload.status as Status) ?? "sample";
    setChannelTitle(payload.channelTitle ?? null);
    setChannelThumbnail(readChannelThumbnail(payload.channelThumbnail));
    setListTruncated(truncated);
    if (reveal) {
      setStatus(nextStatus);
      setPlaylists(nextPlaylists);
    }
    if (payload.status === "connected") {
      const channelId =
        (typeof payload.channelId === "string" && payload.channelId) ||
        (typeof payload.channelTitle === "string" && payload.channelTitle) ||
        "";
      if (channelId) {
        const saved: PlaylistCache = {
          channelId,
          channelTitle: payload.channelTitle ?? "",
          playlists: nextPlaylists,
          truncated,
          savedAt: Date.now(),
        };
        setSavedAt(saved.savedAt);
        await writePlaylistCache(saved);
        return nextStatus;
      }
    }
    setSavedAt(null);
    return nextStatus;
  }

  async function loadPlaylists(options?: { reveal?: boolean }): Promise<"ok" | "unauthorized" | "error"> {
    setListError(null);
    const response = await api("/api/playlists", { cache: "no-store" });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 401) {
        setListError(null);
        playlistsRef.current = [];
        setStatus("signed_out");
        setPlaylists([]);
        setSavedAt(null);
        await clearPlaylistCache();
        return "unauthorized";
      }
      setListError(payload?.error ?? "Couldn't load playlists.");
      return "error";
    }
    await rememberPlaylists(payload ?? {}, options);
    return "ok";
  }

  async function loadStoredVideos() {
    if (contentsLoaded.current) return;
    const stored = await readPlaylistVideos();
    contentsRef.current = stored;
    videoIndexRef.current = indexPlaylistVideos(
      [...stored.entries()].map(([playlistId, videoIds]) => ({ playlistId, videoIds, fetchedAt: 0 })),
    );
    contentsLoaded.current = true;
    selectKnownPlaylists(videoIdRef.current);
  }

  function showPlaylists(nextStatus: Status) {
    setPlaylists(playlistsRef.current);
    setStatus(nextStatus);
  }

  function selectKnownPlaylists(videoId: string | null) {
    videoIdRef.current = videoId;
    if (!videoId) {
      setMemberIds(new Set());
      return;
    }
    const present = playlistsForVideo(videoIndexRef.current, videoId).filter((id) =>
      playlistsRef.current.some((playlist) => playlist.id === id),
    );
    setMemberIds((current) => {
      if (current.size === present.length && present.every((id) => current.has(id))) return current;
      return new Set(present);
    });
    if (present.length === 0) return;
    setSelectedOverride((current) => {
      const next = new Set(current ?? selectedRef.current);
      let changed = false;
      for (const id of present) {
        if (dismissedMembers.current.has(id) || next.has(id)) continue;
        next.add(id);
        changed = true;
      }
      return changed ? next : current;
    });
  }

  function storePlaylistVideos(playlistId: string, videoIds: string[]) {
    const previous = contentsRef.current.get(playlistId);
    contentsRef.current.set(playlistId, videoIds);
    replacePlaylistVideos(videoIndexRef.current, playlistId, previous, videoIds);
    selectKnownPlaylists(videoIdRef.current);
    return writePlaylistVideos({ playlistId, videoIds, fetchedAt: Date.now() });
  }

  function startSyncSignal() {
    syncAbortRef.current?.abort();
    const controller = new AbortController();
    syncAbortRef.current = controller;
    return controller.signal;
  }

  async function syncPlaylistVideos(targets: Playlist[], signal: AbortSignal, acceptCounts: boolean) {
    const generation = syncGeneration.current + 1;
    syncGeneration.current = generation;
    setContentError(null);
    setContentSync({ done: 0, total: targets.length });
    clearVideoSyncPause();
    const accepted = new Set<string>();
    let done = 0;
    let failed = 0;
    const queue = [...targets];
    try {
      while (!signal.aborted && queue.length > 0) {
        const playlist = queue.shift();
        if (!playlist) break;
        try {
          const videoIds = playlist.itemCount === 0 ? [] : await readPlaylist(playlist.id, signal);
          if (signal.aborted) return;
          await storePlaylistVideos(playlist.id, videoIds);
          if (acceptCounts) accepted.add(playlist.id);
          done += 1;
          if (syncGeneration.current === generation) setContentSync({ done, total: targets.length });
          if (queue.length > 0) await new Promise((resolve) => setTimeout(resolve, 200));
        } catch (error) {
          if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return;
          const message = error instanceof Error ? error.message : "Couldn't read a playlist.";
          const statusCode = error instanceof PlaylistVideoError ? error.status : 0;
          if (statusCode === 401) {
            queue.length = 0;
            sessionEnded.current = true;
            playlistsRef.current = [];
            setStatus("signed_out");
            setPlaylists([]);
            setContentError(message);
            return;
          }
          if (message.toLowerCase().includes("quota")) {
            queue.length = 0;
            setContentError(message);
            return;
          }
          if (isRateLimit(statusCode, message)) {
            queue.length = 0;
            pauseVideoSync();
            setContentError(
              `Saved video IDs for ${done.toLocaleString()} of ${targets.length.toLocaleString()} playlists. Reading paused for a minute so YouTube isn't overwhelmed. The playlists already saved stay saved.`,
            );
            window.clearTimeout(resumeTimer.current);
            resumeTimer.current = window.setTimeout(() => {
              const missing = playlistsRef.current.filter((item) => !contentsRef.current.has(item.id));
              if (missing.length === 0) return;
              void syncPlaylistVideosRef.current(missing, startSyncSignal(), false);
            }, VIDEO_SYNC_PAUSE_MS);
            return;
          }
          failed += 1;
          if (queue.length > 0) await new Promise((resolve) => setTimeout(resolve, 200));
        }
      }
      if (!signal.aborted && failed > 0) {
        setContentError(
          `${failed.toLocaleString()} ${failed === 1 ? "playlist could" : "playlists could"} not be read. The ones already saved stay saved, and the rest will be tried the next time you open the app.`,
        );
      }
      if (signal.aborted || accepted.size === 0) return;
      let nextList: Playlist[] = [];
      setPlaylists((current) => {
        nextList = current.map((playlist) =>
          accepted.has(playlist.id) ? acceptPlaylistCount(playlist, playlist.itemCount) : playlist,
        );
        playlistsRef.current = nextList;
        return nextList;
      });
      const cached = await readPlaylistCache();
      if (cached) {
        const savedAt = Date.now();
        await writePlaylistCache({ ...cached, playlists: nextList, savedAt });
        setSavedAt(savedAt);
      }
    } finally {
      if (syncGeneration.current === generation) setContentSync(null);
    }
  }

  async function refreshPlaylist(id: string) {
    setRefreshingId(id);
    setRowError(null);
    const response = await api(`/api/playlists/${encodeURIComponent(id)}`, { cache: "no-store" });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.playlist) {
      setRefreshingId(null);
      setRowError({ id, message: payload?.error ?? "Couldn't refresh that playlist." });
      if (response.status === 401) {
        setStatus("signed_out");
        setPlaylists([]);
      }
      return;
    }
    const fresh = payload.playlist as Playlist;
    try {
      const videoIds = fresh.itemCount === 0 ? [] : await readPlaylist(id, new AbortController().signal);
      await storePlaylistVideos(id, videoIds);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setRowError({ id, message: error instanceof Error ? error.message : "Couldn't refresh that playlist." });
      }
      setRefreshingId(null);
      return;
    }
    let nextList: Playlist[] = [];
    setPlaylists((current) => {
      nextList = current.map((playlist) =>
        playlist.id === id
            ? acceptPlaylistCount(
              {
                ...playlist,
                title: fresh.title,
                description: fresh.description,
                privacy: fresh.privacy,
                ...(fresh.publishedAt || playlist.publishedAt
                  ? { publishedAt: fresh.publishedAt ?? playlist.publishedAt }
                  : {}),
              },
              fresh.itemCount,
            )
          : playlist,
      );
      playlistsRef.current = nextList;
      return nextList;
    });
    const cached = await readPlaylistCache();
    if (cached) {
      const savedAt = Date.now();
      await writePlaylistCache({ ...cached, playlists: nextList, savedAt });
      setSavedAt(savedAt);
    }
    setRefreshingId(null);
  }

  useEffect(() => {
    const controller = new AbortController();
    syncAbortRef.current?.abort();
    syncAbortRef.current = controller;
    const signal = controller.signal;
    sessionEnded.current = false;
    contentsLoaded.current = false;
    contentsRef.current = new Map();
    videoIndexRef.current = new Map();
    void (async () => {
      const sessionResponse = await api("/api/session", { cache: "no-store", signal });
      const session = await sessionResponse.json().catch(() => null);
      if (signal.aborted) return;
      let nextStatus: Status = "sample";
      if (session?.status === "connected") {
        const channelId =
          (typeof session.channelId === "string" && session.channelId) ||
          (typeof session.channelTitle === "string" && session.channelTitle) ||
          "";
        const cached = channelId ? await readPlaylistCache() : null;
        if (signal.aborted) return;
        if (cached && channelId && cached.channelId === channelId) {
          setListError(null);
          setChannelTitle(cached.channelTitle || session.channelTitle || null);
          setChannelThumbnail(readChannelThumbnail(session.channelThumbnail));
          setListTruncated(cached.truncated);
          setSavedAt(cached.savedAt);
          playlistsRef.current = cached.playlists;
          setPlaylists(cached.playlists);
          setStatus("connected");
          return;
        }
      }
      const response = await api("/api/playlists", { cache: "no-store", signal });
      const payload = await response.json().catch(() => null);
      if (signal.aborted) return;
      if (!response.ok) {
        if (response.status === 401) {
          setListError(null);
          playlistsRef.current = [];
          setStatus("signed_out");
          setPlaylists([]);
          setSavedAt(null);
          return;
        }
        setListError(payload?.error ?? "Couldn't load playlists.");
        return;
      }
      setListError(null);
      nextStatus = await rememberPlaylists(payload ?? {}, { reveal: false });
      if (signal.aborted) return;
      if (nextStatus === "connected") {
        await loadStoredVideosRef.current();
        if (signal.aborted) return;
        const missing = playlistsRef.current.filter((playlist) => !contentsRef.current.has(playlist.id));
        if (missing.length > 0) await syncPlaylistVideosRef.current(missing, signal, false);
      }
      if (signal.aborted || sessionEnded.current) return;
      showPlaylists(nextStatus);
    })().catch(() => {
      if (signal.aborted) return;
      setListError("Couldn't load playlists.");
      setStatus((current) => (current === "loading" ? "signed_out" : current));
    });
    return () => controller.abort();
  }, [authGeneration]);

  const urlOverrideRef = useRef(urlOverride);
  urlOverrideRef.current = urlOverride;
  useEffect(() => {
    // The website hydrates with an empty boot snapshot, then reads the saved draft.
    // Keystrokes live in urlOverride, so they do not start another lookup here.
    if (urlOverrideRef.current !== null) return;
    const lookup = boot.url.trim();
    if (!lookup) return;
    if (!linkedUrl.current) linkedUrl.current = lookup;
    void resolveVideo(lookup);
    // The draft link is resolved when it arrives. Later edits use paste, Enter, and blur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boot.url]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (event.key === "/" && !typing) {
        event.preventDefault();
        document.getElementById("playlist-filter")?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!boot.redirectUri) return;
    sessionStorage.setItem(DRAFT_URL_KEY, url);
  }, [url, boot.redirectUri]);

  useEffect(() => {
    if (!boot.redirectUri) return;
    sessionStorage.setItem(DRAFT_SELECTION_KEY, JSON.stringify([...selected]));
  }, [selected, boot.redirectUri]);

  const playlistIdsKey = useMemo(() => playlists.map((playlist) => playlist.id).join("\n"), [playlists]);

  useEffect(() => {
    if (status !== "connected" || playlistIdsKey.length === 0) return;
    const controller = new AbortController();
    syncAbortRef.current?.abort();
    syncAbortRef.current = controller;
    const signal = controller.signal;
    void (async () => {
      if (!contentsLoaded.current) {
        const stored = await readPlaylistVideos();
        if (signal.aborted) return;
        contentsRef.current = stored;
        videoIndexRef.current = indexPlaylistVideos(
          [...stored.entries()].map(([playlistId, videoIds]) => ({ playlistId, videoIds, fetchedAt: 0 })),
        );
        contentsLoaded.current = true;
        selectKnownPlaylists(videoIdRef.current);
      }
      if (signal.aborted) return;
      const missing = () => playlistsRef.current.filter((playlist) => !contentsRef.current.has(playlist.id));
      const resume = () => {
        const remaining = missing();
        if (signal.aborted || remaining.length === 0) return;
        void syncPlaylistVideosRef.current(remaining, signal, false);
      };
      const pauseUntil = videoSyncPauseUntil();
      if (pauseUntil > Date.now()) {
        setContentError(
          "Reading paused for a minute so YouTube isn't overwhelmed. Playlists already saved stay saved.",
        );
        window.clearTimeout(resumeTimer.current);
        resumeTimer.current = window.setTimeout(resume, pauseUntil - Date.now());
        return;
      }
      resume();
    })();
    return () => {
      controller.abort();
      window.clearTimeout(resumeTimer.current);
    };
  }, [status, playlistIdsKey, authGeneration]);

  function clearVideoLink() {
    videoLookup.current += 1;
    linkedUrl.current = "";
    dismissedMembers.current = new Set();
    setUrlOverride("");
    setVideo(null);
    setVideoError(null);
    setVideoLoading(false);
    setResults(null);
    setActionError(null);
    setMemberIds(new Set());
    setSelectedOverride(new Set());
  }

  function resetIfNewVideo(nextValue: string) {
    const trimmed = nextValue.trim();
    const nextId = parseVideoId(trimmed);
    const previousId = parseVideoId(linkedUrl.current);
    if (trimmed === linkedUrl.current.trim()) return;
    if (nextId && previousId && nextId === previousId) return;
    linkedUrl.current = trimmed;
    dismissedMembers.current = new Set();
    setMemberIds(new Set());
    setResults(null);
    setActionError(null);
    setSelectedOverride(new Set());
  }

  async function pasteVideoLink() {
    // The side panel passes its own reader. The website keeps the page clipboard,
    // including when that read is briefly blocked.
    const read = clientRef.current.readClipboard ?? (() => navigator.clipboard.readText());
    let text: string;
    try {
      text = await read();
    } catch {
      setVideoError("Clipboard is blocked. Tap the field and paste the link.");
      return;
    }
    setUrlOverride(text);
    await resolveVideo(text);
  }

  async function fillFromCurrentTab() {
    const read = clientRef.current.readCurrentTabUrl;
    if (!read) return;
    let tabUrl: string | null;
    try {
      tabUrl = await read();
    } catch {
      setVideoError(TAB_URL_UNREADABLE);
      return;
    }
    const next = currentTabUrl(tabUrl);
    if (!next.ok) {
      setVideoError(next.reason);
      return;
    }
    setUrlOverride(next.url);
    await resolveVideo(next.url);
  }

  async function resolveVideo(value: string) {
    const lookup = videoLookup.current + 1;
    videoLookup.current = lookup;
    resetIfNewVideo(value);
    const trimmed = value.trim();
    if (!trimmed) {
      setVideo(null);
      setVideoError(null);
      setVideoLoading(false);
      return;
    }
    setVideoLoading(true);
    setVideoError(null);
    try {
      const response = await api(`/api/video?url=${encodeURIComponent(trimmed)}`, { cache: "no-store" });
      const payload = await response.json().catch(() => null);
      if (lookup !== videoLookup.current) return;
      const nextVideo = payload?.video;
      const nextId = nextVideo && typeof nextVideo.id === "string" ? nextVideo.id : null;
      if (!response.ok || !nextId) {
        const keepingCurrent = parseVideoId(trimmed) === videoIdRef.current && videoIdRef.current !== null;
        if (!keepingCurrent) {
          setVideo(null);
          setVideoError(payload?.error ?? "Couldn't read that link.");
        }
        return;
      }
      setVideoError(null);
      setVideo(nextVideo);
      selectKnownPlaylists(nextId);
    } catch {
      if (lookup !== videoLookup.current) return;
      const keepingCurrent = parseVideoId(trimmed) === videoIdRef.current && videoIdRef.current !== null;
      if (!keepingCurrent) {
        setVideo(null);
        setVideoError("Couldn't read that link.");
      }
    } finally {
      if (lookup === videoLookup.current) setVideoLoading(false);
    }
  }

  const titleQuery = useMemo(() => compileTitleQuery(query), [query]);
  const duplicateMode = listFilter === "duplicates";
  const groups = useMemo(
    () => (duplicateMode ? duplicateGroups(filterPlaylists(playlists, query, "duplicates")) : []),
    [duplicateMode, playlists, query],
  );
  const matches = useMemo(
    () => (duplicateMode ? [] : sortPlaylists(filterPlaylists(playlists, query, listFilter), recent, sort)),
    [duplicateMode, playlists, query, listFilter, recent, sort],
  );
  const visible = useMemo(
    () => pinSelected(playlists, matches, selected, keptPlaylistSelection(memberIds, dismissedMembers.current), recent),
    [playlists, matches, selected, memberIds, recent],
  );
  const titles = useMemo(() => new Map(playlists.map((playlist) => [playlist.id, playlist.title])), [playlists]);

  function toggle(id: string) {
    setSelectedOverride((current) => {
      const next = new Set(current ?? selected);
      const shown = next.has(id) || (memberIds.has(id) && !dismissedMembers.current.has(id));
      if (shown) {
        next.delete(id);
        dismissedMembers.current.add(id);
      } else {
        next.add(id);
        dismissedMembers.current.delete(id);
      }
      return next;
    });
    setResults(null);
  }

  function clearSelection() {
    const kept = new Set(keptPlaylistSelection(memberIds, dismissedMembers.current));
    if ([...selected].every((id) => kept.has(id))) return;
    setSelectedOverride(kept);
  }

  function remember(ids: string[]) {
    const next = rememberRecentUses(readRecent(), ids, Date.now());
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    setRecentOverride(next);
  }

  function clearRecents() {
    localStorage.removeItem(RECENT_KEY);
    setRecentOverride([]);
  }

  function chooseSort(next: PlaylistSort) {
    localStorage.setItem(SORT_KEY, next);
    setSortOverride(next);
  }

  async function addToPlaylists() {
    if (!video || selected.size === 0 || adding) return;
    setAdding(true);
    setActionError(null);
    setResults(null);
    const playlistIds = [...selected];
    const { pending, already } = separateExistingPlaylists(playlistIds, memberIds);
    const known = new Set(already);
    let remote: Result[] = [];
    try {
      if (pending.length > 0) {
        const response = await api("/api/add", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: video.id, playlistIds: pending }),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          setActionError(payload?.error ?? "Couldn't add that video.");
          if (response.status === 401) {
            setStatus("signed_out");
            setPlaylists([]);
            setSetupOverride(true);
          }
          return;
        }
        remote = Array.isArray(payload.results) ? payload.results : [];
      }
      const remoteById = new Map(remote.map((result) => [result.playlistId, result]));
      const nextResults: Result[] = playlistIds.map((playlistId) => {
        if (known.has(playlistId)) {
          return { playlistId, status: "already", message: "Already in this playlist" };
        }
        return (
          remoteById.get(playlistId) ?? {
            playlistId,
            status: "failed",
            message: "Couldn't add that video.",
          }
        );
      });
      setResults(nextResults);
      const succeeded = nextResults.filter((result) => result.status === "added").map((result) => result.playlistId);
      const present = nextResults
        .filter((result) => result.status === "added" || result.status === "already")
        .map((result) => result.playlistId);
      if (present.length > 0) {
        for (const playlistId of present) {
          if (!contentsRef.current.has(playlistId)) continue;
          const existing = contentsRef.current.get(playlistId) ?? [];
          if (existing.includes(video.id)) continue;
          await storePlaylistVideos(playlistId, [...existing, video.id]);
        }
        if (succeeded.length > 0) {
          const nextList = recordPlaylistAdditions(playlistsRef.current, succeeded);
          playlistsRef.current = nextList;
          setPlaylists(nextList);
          const cached = await readPlaylistCache();
          if (cached) {
            const savedAt = Date.now();
            await writePlaylistCache({ ...cached, playlists: nextList, savedAt });
            setSavedAt(savedAt);
          }
        }
        setMemberIds((current) => {
          const next = new Set(current);
          for (const id of present) next.add(id);
          return next;
        });
      }
      if (succeeded.length > 0) remember(succeeded);
    } catch {
      setActionError("Couldn't add that video.");
    } finally {
      setAdding(false);
    }
  }

  async function signOut() {
    await api("/api/auth/logout", { method: "POST" });
    await clientRef.current.onSignedOut?.();
    setSelectedOverride(new Set());
    setResults(null);
    setSavedAt(null);
    contentsRef.current = new Map();
    videoIndexRef.current = new Map();
    contentsLoaded.current = false;
    setMemberIds(new Set());
    await clearPlaylistCache();
    await loadPlaylists();
  }

  function toggleTheme() {
    const next = !dark;
    setThemeOverride(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("quickadd-theme", next ? "dark" : "light");
  }

  async function copyRedirect() {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  async function refreshChangedVideos() {
    const signal = startSyncSignal();
    const targets = playlistsRef.current.filter(playlistCountChanged);
    await syncPlaylistVideos(targets, signal, true);
  }

  async function refreshAllVideos() {
    const previous = playlistsRef.current;
    const previousStatus = statusRef.current;
    playlistsRef.current = [];
    setPlaylists([]);
    setListError(null);
    setRowError(null);
    setStatus("loading");
    const signal = startSyncSignal();
    try {
      const loaded = await loadPlaylists({ reveal: false });
      if (signal.aborted) return;
      if (loaded !== "ok") {
        if (loaded === "error") {
          playlistsRef.current = previous;
          showPlaylists(previousStatus === "loading" ? "connected" : previousStatus);
        }
        return;
      }
      await syncPlaylistVideos(playlistsRef.current, signal, true);
      if (signal.aborted || sessionEnded.current) return;
      showPlaylists("connected");
    } catch {
      if (signal.aborted) return;
      playlistsRef.current = previous;
      showPlaylists(previousStatus === "loading" ? "connected" : previousStatus);
      setListError("Couldn't load playlists.");
    } finally {
      if (signal.aborted && statusRef.current === "loading") {
        playlistsRef.current = previous;
        setPlaylists(previous);
        setStatus(previousStatus === "loading" ? "connected" : previousStatus);
      }
    }
  }

  async function persistPlaylists(next: Playlist[]) {
    playlistsRef.current = next;
    setPlaylists(next);
    const cached = await readPlaylistCache();
    if (!cached) return;
    const savedAt = Date.now();
    await writePlaylistCache({ ...cached, playlists: next, savedAt });
    setSavedAt(savedAt);
  }

  function askMerge(group: DuplicateGroup) {
    const videos = new Map<string, readonly string[] | undefined>();
    for (const playlist of group.playlists) {
      videos.set(
        playlist.id,
        status === "sample" ? SAMPLE_PLAYLIST_VIDEOS[playlist.id] : contentsRef.current.get(playlist.id),
      );
    }
    const plan = planMerge(group, videos, mergeTargets[group.title]);
    if (!plan || merging) return;
    setMergeNote(null);
    setMergeSubject(null);
    setMergePlanRequest(plan);
  }

  async function runMerge(plan: MergePlan) {
    if (merging) return;
    setMergePlanRequest(null);
    setMerging(true);
    setMergeNote(null);
    setMergeSubject(plan.title);
    const started = playlistsRef.current;
    const deleted = new Set<string>();
    const kept: string[] = [];
    let added = 0;
    let skipped = 0;
    const problems: string[] = [];
    const checkpoint = async (present: string[] | null) => {
      if (present && status !== "sample") await storePlaylistVideos(plan.target.id, present);
      const next = removePlaylists(recordCopiedVideos(started, plan.target.id, added), deleted);
      await persistPlaylists(next);
      if (deleted.size > 0) {
        setSelectedOverride((current) => {
          const selection = new Set(current ?? selectedRef.current);
          for (const id of deleted) selection.delete(id);
          return selection;
        });
      }
    };
    try {
      if (status === "sample") {
        const present = new Set(SAMPLE_PLAYLIST_VIDEOS[plan.target.id] ?? []);
        for (const source of plan.sources) {
          for (const id of videosToCopy(SAMPLE_PLAYLIST_VIDEOS[source.id] ?? [], present)) {
            present.add(id);
            added += 1;
          }
          deleted.add(source.id);
        }
        await checkpoint([...present]);
        setMergeNote(`Sample merge kept ${keptPhrase(plan)}. Nothing changed on YouTube.`);
        return;
      }

      setMergeProgress(`Reading “${plan.target.title}”…`);
      const targetIds = plan.target.itemCount === 0 ? [] : await readPlaylist(plan.target.id, new AbortController().signal);
      const present = new Set(targetIds);
      await storePlaylistVideos(plan.target.id, targetIds);
      for (let index = 0; index < plan.sources.length; index += 1) {
        const source = plan.sources[index]!;
        const sourceProblems: string[] = [];
        setMergeProgress(
          `Copying playlist ${index + 1} of ${plan.sources.length} onto ${keptPhrase(plan)}…`,
        );
        const sourceIds = source.itemCount === 0 ? [] : await readPlaylist(source.id, new AbortController().signal);
        const pending = videosToCopy(sourceIds, present);
        for (let offset = 0; offset < pending.length; offset += COPY_BATCH) {
          const batch = pending.slice(offset, offset + COPY_BATCH);
          setMergeProgress(
            `Copying playlist ${index + 1} of ${plan.sources.length}… ${Math.min(offset + batch.length, pending.length)} of ${pending.length} videos.`,
          );
          const response = await api("/api/playlists/merge", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "copy", targetId: plan.target.id, videoIds: batch }),
          });
          const payload = await response.json().catch(() => null);
          if (!response.ok) {
            await checkpoint([...present]);
            setMergeNote(payload?.error ?? "Couldn't copy those videos. Nothing was deleted.");
            if (response.status === 401) {
              setStatus("signed_out");
              setPlaylists([]);
            }
            return;
          }
          const results = Array.isArray(payload?.results) ? payload.results : [];
          for (const result of results) {
            if (!result || typeof result.videoId !== "string") continue;
            if (result.status === "added") {
              present.add(result.videoId);
              added += 1;
            } else if (result.status === "already" || result.status === "skipped") {
              present.add(result.videoId);
              if (result.status === "skipped") skipped += 1;
            } else if (result.status === "failed") {
              const message = typeof result.message === "string" ? result.message : "Couldn't copy that video.";
              sourceProblems.push(`${result.videoId}: ${message}`);
            }
          }
          if (payload?.stopped) {
            await checkpoint([...present]);
            const detail = sourceProblems.at(-1);
            const reason =
              payload.stopped === "quota"
                ? "YouTube's daily quota for this app is used up. Run the merge again tomorrow to finish."
                : payload.stopped === "rate"
                  ? "YouTube asked for a pause. Run the merge again in a minute to finish."
                  : payload.stopped === "full"
                    ? "The playlist you are keeping already has the maximum number of videos."
                    : payload.stopped === "auth"
                      ? "YouTube session expired. Connect again."
                      : detail ?? "A video could not be copied.";
            if (payload.stopped === "auth") {
              setStatus("signed_out");
              setPlaylists([]);
            }
            setMergeNote(mergeSummary(keptPhrase(plan), added, skipped, deleted.size, kept, [...problems, ...sourceProblems, reason]));
            return;
          }
        }
        if (sourceProblems.length > 0) {
          problems.push(...sourceProblems);
          kept.push(playlistCopyLabel(source));
          await checkpoint([...present]);
          continue;
        }
        setMergeProgress(`Deleting “${source.title}”…`);
        const response = await api("/api/playlists/merge", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "delete", playlistId: source.id }),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok || payload?.deleted !== true) {
          await checkpoint([...present]);
          setMergeNote(
            payload?.error
              ? `Copied the videos onto ${keptPhrase(plan)}. ${payload.error}`
              : `Copied the videos onto ${keptPhrase(plan)}. “${source.title}” is still there because it could not be deleted.`,
          );
          if (response.status === 401) {
            setStatus("signed_out");
            setPlaylists([]);
          }
          return;
        }
        deleted.add(source.id);
        const previous = contentsRef.current.get(source.id);
        contentsRef.current.delete(source.id);
        replacePlaylistVideos(videoIndexRef.current, source.id, previous, []);
        await deletePlaylistVideos(source.id).catch(() => undefined);
        await checkpoint([...present]);
      }
      setMergeNote(mergeSummary(keptPhrase(plan), added, skipped, deleted.size, kept, problems));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      const detail = error instanceof Error ? error.message : "Couldn't finish that merge.";
      setMergeNote(
        added > 0
          ? `Copied ${added} ${added === 1 ? "video" : "videos"} onto ${keptPhrase(plan)}. ${detail} Nothing further was deleted.`
          : `${detail} Nothing was deleted.`,
      );
    } finally {
      setMergeProgress(null);
      setMerging(false);
    }
  }

  const tooMany = selected.size > MAX_PLAYLISTS;
  const keptSelection = new Set(keptPlaylistSelection(memberIds, dismissedMembers.current));
  const canClearSelection = [...selected].some((id) => !keptSelection.has(id));
  const addButton = addButtonState({
    hasVideo: Boolean(video),
    selectedCount: selected.size,
    tooMany,
    adding,
    playlistsLoading: status === "loading",
    videoLoading,
    videoError,
    sample: status === "sample",
    maxPlaylists: MAX_PLAYLISTS,
  });

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col lg:h-dvh lg:flex-row lg:overflow-hidden">
      <aside className="flex flex-col border-b bg-card lg:h-dvh lg:w-[390px] lg:shrink-0 lg:overflow-hidden lg:border-r lg:border-b-0">
        <div className="flex flex-col gap-5 px-4 py-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-6 lg:py-6">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-3xl leading-[1.05] tracking-tight">
              YT Playlist
              <br />
              Quick Add
            </h1>
            <p className="mt-2 max-w-xs text-sm text-muted-foreground">
              Paste a video, pick the playlists you already made, and add it to all of them.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-10 shrink-0"
              aria-label={dark ? "Use light theme" : "Use dark theme"}
              onClick={toggleTheme}
            >
              {dark ? <Sun /> : <Moon />}
            </Button>
            {status === "connected" ? (
              <AccountMenu
                name={channelTitle || "YouTube"}
                thumbnail={channelThumbnail}
                onSignOut={() => void signOut()}
                onReload={reloadPanel}
              />
            ) : null}
          </div>
        </header>

        <AccountBar
          status={status}
          connectHref={client.connectHref}
          onConnect={() => client.connect()}
          onSetup={() => setSetupOverride(true)}
        />

        {authMessage ? (
          <Notice tone="warn" onDismiss={() => setAuthDismissed(true)}>
            {authMessage}
          </Notice>
        ) : null}

        {status === "sample" ? (
          <Notice>
            These are sample playlists so you can try the flow. Nothing is added to YouTube until you connect your
            account.
          </Notice>
        ) : null}

        {setupOpen && status !== "loading" ? (
          <SetupPanel
            status={status}
            redirectUri={redirectUri}
            copied={copied}
            onCopy={() => void copyRedirect()}
            onClose={() => setSetupOverride(false)}
          />
        ) : null}

        <div className="space-y-2">
          <label htmlFor="video-url" className="text-sm font-medium">
            Video link
          </label>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Input
                id="video-url"
                value={url}
                placeholder="https://youtu.be/…"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                className={cn("h-12 text-base md:text-base", url && "pr-10")}
                onChange={(event) => {
                  const next = event.target.value;
                  setUrlOverride(next);
                  setVideoError(null);
                  if (!next.trim()) clearVideoLink();
                }}
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text");
                  if (!text.trim()) return;
                  event.preventDefault();
                  setUrlOverride(text);
                  void resolveVideo(text);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void resolveVideo(url);
                  }
                }}
                onBlur={() => {
                  if (!url.trim() || videoLoading) return;
                  if (parseVideoId(url.trim()) === videoIdRef.current) return;
                  void resolveVideo(url);
                }}
              />
              {url ? (
                <button
                  type="button"
                  className="absolute inset-y-0 right-1 my-auto inline-flex size-9 items-center justify-center rounded-lg text-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-muted/50"
                  aria-label="Clear video link"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={clearVideoLink}
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </div>
            {client.readCurrentTabUrl ? (
              <div className="flex shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 rounded-r-none px-3"
                  onClick={() => void pasteVideoLink()}
                >
                  <ClipboardPaste />
                  Paste
                </Button>
                <Menu.Root>
                  <Menu.Trigger
                    className={cn(
                      buttonVariants({ variant: "outline" }),
                      "h-12 rounded-l-none border-l-0 px-2",
                    )}
                    aria-label="More paste options"
                  >
                    <ChevronDown />
                  </Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
                      <Menu.Popup className="min-w-44 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none">
                        <Menu.Item
                          className="cursor-default rounded-md px-2 py-2 outline-none data-highlighted:bg-muted"
                          onClick={() => void fillFromCurrentTab()}
                        >
                          Current tab URL
                        </Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="h-12 shrink-0 px-3"
                onClick={() => void pasteVideoLink()}
              >
                <ClipboardPaste />
                Paste
              </Button>
            )}
          </div>
          {videoLoading ? <p className="text-sm text-muted-foreground">Looking up that video…</p> : null}
          {videoError ? <p className="text-sm text-destructive">{videoError}</p> : null}
          {video ? <VideoCard video={video} /> : null}
        </div>

        </div>
        <div className="hidden border-t px-6 py-4 lg:block">
          <AddControls state={addButton} error={actionError} onAdd={() => void addToPlaylists()} />
        </div>
      </aside>

      <section className="flex min-h-[70dvh] flex-1 flex-col lg:min-h-0">
        <div className="sticky top-0 z-10 space-y-3 border-b bg-background/95 px-4 py-3 backdrop-blur lg:static">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="playlist-filter"
              value={query}
              aria-label="Filter playlist names with a regular expression"
              aria-invalid={titleQuery.error ? true : undefined}
              aria-describedby={titleQuery.error ? "playlist-filter-error" : undefined}
              placeholder="Filter playlist names (regex)"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className={cn("h-12 pl-9 text-base md:text-base", query ? "pr-28" : "pr-12")}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear filter"
                className="absolute top-1/2 right-12 -translate-y-1/2 text-sm text-muted-foreground"
                onClick={() => setQuery("")}
              >
                Clear
              </button>
            ) : null}
            <Menu.Root>
              <Menu.Trigger
                className="absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                aria-label="Regular expression examples"
              >
                <CircleHelp className="size-4" />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
                  <Menu.Popup className="w-80 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none">
                    <p className="px-2 py-2 text-xs text-muted-foreground">
                      Case and accents are ignored. A space is part of the pattern.
                    </p>
                    {PATTERN_EXAMPLES.map((example) => (
                      <Menu.Item
                        key={example.label}
                        className="cursor-default rounded-md px-2 py-2 outline-none data-highlighted:bg-muted"
                        onClick={() => setQuery(example.pattern)}
                      >
                        <span className="block font-medium">{example.label}</span>
                        <span className="block font-mono text-xs text-muted-foreground">{example.pattern}</span>
                      </Menu.Item>
                    ))}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          </div>
          {titleQuery.error ? (
            <p id="playlist-filter-error" className="text-sm text-destructive" role="alert">
              {titleQuery.error}
            </p>
          ) : null}
          <div className="playlist-filters flex gap-2 overflow-x-auto" data-playlist-filters>
            {PRIVACY_FILTERS.map((filter) => (
              <Button
                key={filter.id}
                type="button"
                size="sm"
                variant={listFilter === filter.id ? "default" : "outline"}
                className="h-9 rounded-full px-3"
                aria-pressed={listFilter === filter.id}
                onClick={() => setListFilter(filter.id)}
              >
                {filter.label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant={listFilter === "modified" ? "default" : "outline"}
              className="h-9 rounded-full px-3"
              aria-pressed={listFilter === "modified"}
              onClick={() => setListFilter("modified")}
            >
              Modified
            </Button>
            <Button
              type="button"
              size="sm"
              variant={listFilter === "duplicates" ? "default" : "outline"}
              className="h-9 rounded-full px-3"
              aria-pressed={listFilter === "duplicates"}
              onClick={() => setListFilter("duplicates")}
            >
              Duplicates
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-muted-foreground" aria-live="polite">
              {status === "loading"
                ? "Loading your playlists…"
                : duplicateMode
                  ? `${groups.length} duplicate ${groups.length === 1 ? "name" : "names"} · oldest first`
                  : `${visible.length} shown · ${selected.size} selected`}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9"
                aria-label="Clear selection"
                onClick={clearSelection}
                disabled={!canClearSelection}
              >
                Clear selection
              </Button>
              <Menu.Root>
                <Menu.Trigger
                  className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-9 px-2")}
                  aria-label="Sort playlists"
                  disabled={duplicateMode}
                >
                  {SORTS.find((item) => item.id === sort)?.short}
                  <ChevronDown />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
                    <Menu.Popup className="min-w-72 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none">
                      {SORTS.map((item) => (
                        <Menu.Item
                          key={item.id}
                          className="cursor-default rounded-md px-2 py-2 outline-none data-highlighted:bg-muted"
                          onClick={() => chooseSort(item.id)}
                        >
                          <span className="flex items-start gap-2">
                            <Check className={cn("mt-0.5 size-4", sort === item.id ? "opacity-100" : "opacity-0")} />
                            <span>
                              <span className="block font-medium">{item.label}</span>
                              <span className="block text-xs text-muted-foreground">{item.detail}</span>
                            </span>
                          </span>
                        </Menu.Item>
                      ))}
                      <Menu.Item
                        className="mt-1 cursor-default rounded-md border-t px-2 py-2 outline-none data-highlighted:bg-muted data-disabled:opacity-50"
                        disabled={recent.length === 0}
                        onClick={clearRecents}
                      >
                        <span className="block font-medium">Clear recent labels</span>
                        <span className="block text-xs text-muted-foreground">Remove last-used times. Selections stay.</span>
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
              <Menu.Root>
                <Menu.Trigger
                  className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-9 px-2")}
                  aria-label="Refresh options"
                  disabled={contentSync !== null || status === "loading"}
                >
                  <RefreshCw className={contentSync ? "animate-spin" : undefined} />
                  Refresh
                  <ChevronDown />
                </Menu.Trigger>
                <Menu.Portal>
                  <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
                    <Menu.Popup className="min-w-72 rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none">
                      <Menu.Item
                        className="cursor-default rounded-md px-2 py-2 outline-none data-highlighted:bg-muted"
                        onClick={() => void loadPlaylists()}
                      >
                        <span className="block font-medium">Refresh playlist list</span>
                        <span className="block text-xs text-muted-foreground">Update titles, video counts, and creation dates</span>
                      </Menu.Item>
                      <Menu.Item
                        className="cursor-default rounded-md px-2 py-2 outline-none data-highlighted:bg-muted data-disabled:opacity-50"
                        disabled={status !== "connected" || playlists.every((playlist) => !playlistCountChanged(playlist))}
                        onClick={() => void refreshChangedVideos()}
                      >
                        <span className="block font-medium">Refresh changed playlists</span>
                        <span className="block text-xs text-muted-foreground">Re-save video IDs where the count changed</span>
                      </Menu.Item>
                      <Menu.Item
                        className="cursor-default rounded-md px-2 py-2 outline-none data-highlighted:bg-muted data-disabled:opacity-50"
                        disabled={status !== "connected"}
                        onClick={() => void refreshAllVideos()}
                      >
                        <span className="block font-medium">Refresh all video IDs</span>
                        <span className="block text-xs text-muted-foreground">Read every playlist from YouTube again</span>
                      </Menu.Item>
                    </Menu.Popup>
                  </Menu.Positioner>
                </Menu.Portal>
              </Menu.Root>
            </div>
          </div>
          {contentSync && status !== "loading" ? (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              Saving video IDs… {contentSync.done.toLocaleString()} of {contentSync.total.toLocaleString()} playlists.
            </p>
          ) : null}
          {savedAt ? (
            <p className="text-sm text-muted-foreground">
              Saved on this device {formatSavedAt(savedAt)}. Refresh downloads the latest from YouTube.
            </p>
          ) : null}
          {(contentError || listError || (mergeSubject && (mergeProgress || mergeNote))) ? (
          <div className="max-h-52 space-y-2 overflow-y-auto" aria-live="polite">
            {contentError ? (
              <Notice title="Playlist videos" tone="warn" onDismiss={() => setContentError(null)}>
                {contentError}
              </Notice>
            ) : null}
            {listError ? (
              <Notice
                title="Refresh playlist list"
                tone="warn"
                onRetry={() => void loadPlaylists()}
                onDismiss={() => setListError(null)}
              >
                {listError}
              </Notice>
            ) : null}
            {mergeSubject && (mergeProgress || mergeNote) ? (
              <Notice
                title={`Merge duplicate playlists: ${mergeSubject}`}
                tone={mergeNote && mergeNeedsAttention(mergeNote) ? "warn" : "info"}
                onDismiss={
                  mergeNote && !merging
                    ? () => {
                        setMergeNote(null);
                        setMergeSubject(null);
                      }
                    : undefined
                }
              >
                {mergeNote ?? mergeProgress ?? ""}
              </Notice>
            ) : null}
          </div>
          ) : null}
          {listTruncated ? (
            <Notice tone="warn">
              {`Some playlists are not listed. Showing ${playlists.length.toLocaleString()}, and YouTube still had more. This app stops after 5,000.`}
            </Notice>
          ) : null}
        </div>

        {results ? (
          <Results
            results={results}
            titles={titles}
            onDismiss={() => setResults(null)}
          />
        ) : null}

        <div className="flex-1 px-2 pb-28 lg:overflow-y-auto lg:pb-4">
          {status === "loading" && !listError ? (
            <div className="px-2 py-4">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {contentSync
                  ? `Loading your playlists… ${contentSync.done.toLocaleString()} of ${contentSync.total.toLocaleString()} video lists saved.`
                  : "Loading your playlists…"}
              </p>
              <SkeletonRows />
            </div>
          ) : null}
          {status === "signed_out" && !listError ? (
            <EmptyState
              title="Connect YouTube to see your playlists"
              body="Only playlists that already exist on the channel you sign in with show up here."
            />
          ) : null}
          {status !== "loading" && status !== "signed_out" && !listError && (duplicateMode ? groups.length === 0 : visible.length === 0) ? (
            <EmptyState
              title={playlists.length === 0 ? "No playlists on this channel yet" : "No playlists match"}
              body={
                playlists.length === 0
                  ? "Create them on YouTube, then refresh this list."
                  : query.trim()
                    ? titleQuery.error
                      ? "The name filter isn’t a valid regular expression."
                      : "Nothing in the list matches that pattern."
                    : listFilter === "modified"
                      ? "No playlists have a changed video count."
                      : listFilter === "duplicates"
                        ? "No playlists share a name."
                        : "No playlists with that privacy."
              }
            />
          ) : null}
          {duplicateMode ? (
            <DuplicateList
              groups={groups}
              merging={merging}
              recent={recent}
              targets={mergeTargets}
              onKeep={(title, id) => setMergeTargets((current) => ({ ...current, [title]: id }))}
              onMerge={askMerge}
            />
          ) : null}
          <ul className="divide-y divide-border">
            {status !== "loading" && !duplicateMode
              ? visible.map((playlist) => {
                  const checked = selected.has(playlist.id) || keptSelection.has(playlist.id);
                  const isRecent = recent.some((item) => item.id === playlist.id);
                  return (
                    <li key={playlist.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_4.5rem]">
                      <div className="flex items-center">
                        <label
                          className={cn(
                            "flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-2.5",
                            checked ? "bg-primary/10 dark:bg-primary/20" : isRecent && "bg-primary/5 dark:bg-primary/10",
                          )}
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggle(playlist.id)}
                            className="size-5"
                            aria-label={playlist.title}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-base font-medium">{playlist.title}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <Badge variant="outline" className="h-5 px-1.5 font-normal">
                                {privacyLabel(playlist.privacy)}
                              </Badge>
                              {playlistCountChanged(playlist) && playlist.baselineItemCount !== undefined ? (
                                <span>
                                  <span className="text-destructive line-through">{playlist.baselineItemCount}</span>{" "}
                                  <span className="font-medium text-emerald-700 dark:text-emerald-400">{playlist.itemCount}</span>{" "}
                                  {playlist.itemCount === 1 ? "video" : "videos"}
                                </span>
                              ) : (
                                <span>
                                  {playlist.itemCount} {playlist.itemCount === 1 ? "video" : "videos"}
                                </span>
                              )}
                              {playlist.publishedAt ? <span>Created {formatCreatedAt(playlist.publishedAt)}</span> : null}
                              {isRecent ? <span>Recent</span> : null}
                              {memberIds.has(playlist.id) ? (
                                <span className="inline-flex items-center gap-1 text-primary">
                                  <Check className="size-3.5" />
                                  Already in
                                </span>
                              ) : null}
                              <OpenPlaylistLink playlist={playlist} />
                            </span>
                          </span>
                        </label>
                        {playlistCountChanged(playlist) ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="mr-1 h-9 shrink-0 px-2"
                            aria-label={`Refresh ${playlist.title}`}
                            disabled={refreshingId === playlist.id}
                            onClick={() => void refreshPlaylist(playlist.id)}
                          >
                            <RefreshCw className={refreshingId === playlist.id ? "animate-spin" : undefined} />
                            Refresh
                          </Button>
                        ) : null}
                      </div>
                      {rowError?.id === playlist.id ? (
                        <p className="px-2 pb-2 text-xs text-destructive">{rowError.message}</p>
                      ) : null}
                    </li>
                  );
                })
              : null}
          </ul>
        </div>

        <div className="sticky bottom-0 z-10 border-t bg-background/95 px-4 py-3 backdrop-blur pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
          <AddControls state={addButton} error={actionError} onAdd={() => void addToPlaylists()} />
        </div>
      </section>
      {mergePlanRequest ? (
        <MergeDialog
          plan={mergePlanRequest}
          sample={status === "sample"}
          onCancel={() => setMergePlanRequest(null)}
          onConfirm={() => void runMerge(mergePlanRequest)}
        />
      ) : null}
    </div>
  );
}

function readChannelThumbnail(value: unknown): string | null {
  return typeof value === "string" ? safeChannelThumbnailUrl(value) : null;
}

function AccountMenu({
  name,
  thumbnail,
  onSignOut,
  onReload,
}: {
  name: string;
  thumbnail: string | null;
  onSignOut: () => void;
  onReload: () => void;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger
        className={cn(buttonVariants({ variant: "outline", size: "icon" }), "size-10 shrink-0 overflow-hidden p-0")}
        aria-label={`${name} account`}
      >
        <AccountAvatar thumbnail={thumbnail} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Menu.Popup className="w-max max-w-[min(20rem,calc(100vw-2rem))] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none">
            <Menu.Item
              className="cursor-default rounded-md px-2 py-2 outline-none data-highlighted:bg-muted"
              onClick={onSignOut}
            >
              <span className="block truncate">{name} (sign out)</span>
            </Menu.Item>
            <Menu.Item
              className="cursor-default rounded-md px-2 py-2 outline-none data-highlighted:bg-muted"
              onClick={onReload}
            >
              Reload sidebar
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function AccountAvatar({ thumbnail }: { thumbnail: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!thumbnail || failedUrl === thumbnail) return <User />;
  return (
    // Already a small YouTube thumbnail. The host is allowlisted before render.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={thumbnail}
      alt=""
      className="size-8 rounded-md bg-muted object-cover"
      onError={() => setFailedUrl(thumbnail)}
    />
  );
}

function AccountBar({
  status,
  connectHref,
  onConnect,
  onSetup,
}: {
  status: Status;
  connectHref?: string;
  onConnect: () => void;
  onSetup: () => void;
}) {
  if (status === "loading") {
    return <p className="text-sm text-muted-foreground">Checking YouTube…</p>;
  }
  if (status === "connected") return null;
  if (status === "signed_out") {
    return (
      <div className="space-y-2">
        {connectHref ? (
          <Button nativeButton={false} render={<a href={connectHref} />} className="h-12 w-full text-base">
            Connect YouTube
          </Button>
        ) : (
          <Button type="button" className="h-12 w-full text-base" onClick={onConnect}>
            Connect YouTube
          </Button>
        )}
        <Button type="button" variant="ghost" className="h-10 w-full" onClick={onSetup}>
          Redirect URI and checklist
        </Button>
      </div>
    );
  }
  return (
    <Button type="button" variant="outline" className="h-12 w-full text-base" onClick={onSetup}>
      Set up YouTube sign-in
    </Button>
  );
}

function SetupPanel({
  status,
  redirectUri,
  copied,
  onCopy,
  onClose,
}: {
  status: Status;
  redirectUri: string;
  copied: boolean;
  onCopy: () => void;
  onClose?: () => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border bg-background p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium">Connect the YouTube account that owns your playlists</p>
        {onClose ? (
          <button type="button" className="text-muted-foreground" onClick={onClose}>
            Hide
          </button>
        ) : null}
      </div>
      <ol className="list-decimal space-y-2 pl-4 text-muted-foreground">
        <li>In Google Cloud Console, enable YouTube Data API v3 for a project.</li>
        <li>
          On the OAuth consent screen, leave the app in Testing and add the Google account that owns the playlists as
          a test user.
        </li>
        <li>
          Create a Web application OAuth client and add this redirect URI exactly. Use this address, not a
          vercel.app address from a Google error page.
        </li>
      </ol>
      <div className="flex gap-2">
        <Input readOnly value={redirectUri} className="h-11 text-base md:text-sm" aria-label="Redirect URI" />
        <Button type="button" variant="outline" className="h-11 shrink-0" onClick={onCopy}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <p className="text-muted-foreground">
        {status === "signed_out"
          ? "Sign-in is ready. Use Connect YouTube and pick the right Google account."
          : "After the client ID and secret are saved for this app, refresh and use Connect YouTube."}
      </p>
    </div>
  );
}

function OpenPlaylistLink({ playlist }: { playlist: Playlist }) {
  return (
    <a
      href={playlistUrl(playlist.id)}
      target="_blank"
      rel="noreferrer"
      aria-label={`Open ${playlist.title} on YouTube`}
      className="inline-flex items-center gap-1 text-primary"
    >
      Open on YouTube
      <ExternalLink className="size-3.5" />
    </a>
  );
}

function VideoCard({ video }: { video: Video }) {
  return (
    <div className="flex gap-3 rounded-xl border bg-background p-2">
      {/* Thumbnail host is fixed to i.ytimg.com from the validated video id. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={video.thumbnail}
        alt=""
        width={128}
        height={72}
        className="h-[4.5rem] w-32 shrink-0 rounded-lg bg-muted object-cover"
      />
      <div className="min-w-0 py-1">
        <p className="line-clamp-2 font-medium leading-snug">{video.title}</p>
        <p className="mt-1 truncate text-sm text-muted-foreground">
          {[video.channel, video.duration].filter(Boolean).join(" · ") || "YouTube"}
        </p>
        {video.partial ? (
          <p className="mt-1 text-xs text-muted-foreground">The title did not load. You can still add it.</p>
        ) : null}
        <a
          href={watchUrl(video.id)}
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-flex items-center gap-1 text-sm text-primary"
        >
          Open on YouTube
          <ExternalLink className="size-3.5" />
        </a>
      </div>
    </div>
  );
}

function reloadPanel() {
  window.location.reload();
}

function AddControls({
  state,
  error,
  onAdd,
}: {
  state: ReturnType<typeof addButtonState>;
  error: string | null;
  onAdd: () => void;
}) {
  return (
    <div className="space-y-2">
      {state.hint ? <p className="text-sm text-destructive">{state.hint}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="button" className="h-12 w-full text-base" disabled={state.disabled} onClick={onAdd}>
        {state.label}
      </Button>
    </div>
  );
}

function Results({
  results,
  titles,
  onDismiss,
}: {
  results: Result[];
  titles: Map<string, string>;
  onDismiss: () => void;
}) {
  const added = results.filter((result) => result.status === "added").length;
  const sample = results.filter((result) => result.status === "sample").length;
  const summary =
    sample > 0
      ? "Sample run. Nothing was added on YouTube."
      : `Added to ${added} of ${results.length}.`;
  return (
    <div className="border-b bg-card px-4 py-3" aria-live="polite">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-sm font-medium">{summary}</p>
        <button type="button" className="text-sm text-muted-foreground" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
      <ul className="max-h-40 space-y-1 overflow-y-auto text-sm">
        {results.map((result) => (
          <li key={result.playlistId} className="flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
            <span className="min-w-0 sm:truncate">{titles.get(result.playlistId) ?? result.playlistId}</span>
            <span
              className={cn(
                "shrink-0",
                result.status === "failed" ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {result.status === "added" ? (
                <span className="inline-flex items-center gap-1 text-primary">
                  <Check className="size-3.5" /> Added
                </span>
              ) : (
                result.message
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function formatCreatedAt(publishedAt: string): string {
  const time = Date.parse(publishedAt);
  if (!Number.isFinite(time)) return publishedAt;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(time);
}

function keptPhrase(plan: MergePlan): string {
  if (plan.keepsOldest) return "the oldest playlist";
  const created = plan.target.publishedAt ? formatCreatedAt(plan.target.publishedAt) : "an unknown date";
  return `the playlist created ${created}`;
}

function playlistCopyLabel(playlist: Playlist): string {
  if (!playlist.publishedAt) return playlist.title;
  return `${playlist.title} (${formatCreatedAt(playlist.publishedAt)})`;
}

function mergeNeedsAttention(body: string): boolean {
  return /quota|couldn't|could not|still there|nothing was deleted|nothing further|left /i.test(body);
}

function DuplicateList({
  groups,
  merging,
  recent,
  targets,
  onKeep,
  onMerge,
}: {
  groups: DuplicateGroup[];
  merging: boolean;
  recent: RecentUse[];
  targets: Record<string, string>;
  onKeep: (title: string, id: string) => void;
  onMerge: (group: DuplicateGroup) => void;
}) {
  if (groups.length === 0) return null;
  return (
    <div className="flex flex-col">
      {groups.map((group) => {
        const ready = group.playlists.every((playlist) => playlist.publishedAt && Number.isFinite(Date.parse(playlist.publishedAt)));
        const chosen = targets[group.title];
        const keptId = group.playlists.some((playlist) => playlist.id === chosen) ? chosen : group.playlists[0]?.id;
        return (
          <section key={group.title} className="border-b border-border">
            <div className="flex items-center gap-3 px-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-medium">{group.title}</p>
                <p className="text-xs text-muted-foreground">
                  {group.playlists.length} playlists · oldest first. Choose which one stays.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-9 shrink-0"
                disabled={merging || !ready}
                onClick={() => onMerge(group)}
              >
                Merge
              </Button>
            </div>
            {!ready ? (
              <p className="px-2 pb-2 text-xs text-muted-foreground">
                Refresh the playlist list to load creation dates before merging.
              </p>
            ) : null}
            <ul>
              {group.playlists.map((playlist, index) => {
                const isRecent = recent.some((item) => item.id === playlist.id);
                const keeping = playlist.id === keptId;
                const created = playlist.publishedAt ? formatCreatedAt(playlist.publishedAt) : "an unknown date";
                return (
                  <li key={playlist.id} className={cn("px-2 py-2", keeping && "bg-primary/10")}>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input
                        type="radio"
                        className="mt-1 size-4 shrink-0"
                        name={`keep-${group.title}`}
                        checked={keeping}
                        disabled={!ready || merging}
                        aria-label={`Keep the playlist created ${created}`}
                        onChange={() => onKeep(group.title, playlist.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{playlist.title}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          {keeping ? <span className="font-medium text-primary">Keeping</span> : null}
                          {index === 0 && ready ? <span className={keeping ? undefined : "text-primary"}>Oldest</span> : null}
                          <Badge variant="outline" className="h-5 px-1.5 font-normal">
                            {privacyLabel(playlist.privacy)}
                          </Badge>
                          <span>
                            {playlist.itemCount} {playlist.itemCount === 1 ? "video" : "videos"}
                          </span>
                          {playlist.publishedAt ? <span>Created {created}</span> : <span>Date unknown</span>}
                          {isRecent ? <span>Recent</span> : null}
                          <OpenPlaylistLink playlist={playlist} />
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function MergeDialog({
  plan,
  sample,
  onCancel,
  onConfirm,
}: {
  plan: MergePlan;
  sample: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const created = plan.target.publishedAt ? formatCreatedAt(plan.target.publishedAt) : "an unknown date";
  const staying = keptPhrase(plan);
  const upperBound = plan.sources.reduce((sum, playlist) => sum + playlist.itemCount, 0);
  const others = `${plan.sources.length} other ${plan.sources.length === 1 ? "playlist" : "playlists"}`;
  const counts =
    plan.copyCount === null
      ? `Video lists for these playlists are not all saved on this device. Up to ${upperBound} ${upperBound === 1 ? "video" : "videos"} will be copied. Videos already on ${staying} are skipped.`
      : plan.copyCount === 0
        ? `Every video is already on ${staying}. The other playlists will be deleted.`
        : `${plan.copyCount} ${plan.copyCount === 1 ? "video" : "videos"} will be copied. ${plan.skipCount ?? 0} ${plan.skipCount === 1 ? "is" : "are"} already on ${staying}.`;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center overflow-y-auto bg-black/40 p-4 sm:items-center">
      <div role="dialog" aria-modal="true" aria-labelledby="merge-title" className="my-auto w-full max-w-md rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg">
        <h2 id="merge-title" className="text-lg font-medium">
          Merge {plan.title}
        </h2>
        <div className="mt-2 space-y-2 text-sm text-muted-foreground">
          <p>
            {plan.keepsOldest ? `Keep the oldest playlist, created ${created}.` : `Keep the playlist created ${created}.`} It is {privacyLabel(plan.target.privacy).toLowerCase()} and has {plan.target.itemCount} {plan.target.itemCount === 1 ? "video" : "videos"}.
          </p>
          <p>
            Append {others} in creation order, then delete them.
          </p>
          <p>{counts}</p>
          {plan.privacyWarning ? <p>{plan.privacyWarning}</p> : null}
          {sample ? (
            <p>This is a sample. Nothing changes on YouTube.</p>
          ) : (
            <p>Each copied video spends YouTube quota. A large merge can stop when the daily limit runs out. A playlist is deleted only after its videos have been copied. This cannot be undone.</p>
          )}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" className="h-10" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" className="h-10" onClick={onConfirm}>
            Merge
          </Button>
        </div>
      </div>
    </div>
  );
}

function formatSavedAt(savedAt: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(savedAt);
}

function Notice({
  title,
  children,
  tone = "info",
  onDismiss,
  onRetry,
}: {
  title?: string;
  children: string;
  tone?: "info" | "warn";
  onDismiss?: () => void;
  onRetry?: () => void;
}) {
  return (
    <div
      className={cn(
        "flex items-start justify-between gap-3 rounded-xl border px-3 py-2 text-sm",
        tone === "warn" ? "border-destructive/40 text-destructive" : "bg-background text-muted-foreground",
      )}
    >
      <div className="min-w-0">
        {title ? <p className="font-medium text-foreground">{title}</p> : null}
        <p className={title ? "mt-1" : undefined}>{children}</p>
        {onRetry ? (
          <Button type="button" variant="outline" className="mt-2 h-8 bg-background text-foreground" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </div>
      {onDismiss ? (
        <button type="button" className="shrink-0 text-foreground" onClick={onDismiss}>
          Dismiss
        </button>
      ) : null}
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="px-3 py-10">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

function SkeletonRows() {
  return (
    <div className="space-y-2 px-2 py-2" aria-hidden>
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" />
      ))}
    </div>
  );
}
