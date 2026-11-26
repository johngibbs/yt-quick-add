import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { addVideoToPlaylists, copyVideosToPlaylist } from "./google";

const VIDEO = "dQw4w9WgXcQ";

type Call = { url: string; method: string; body: string };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function playlistIdFrom(url: string): string {
  return new URL(url).searchParams.get("playlistId") ?? "";
}

async function withYoutube(
  handler: (call: Call) => Response | Promise<Response>,
  run: () => Promise<void>,
) {
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? init.body : "";
    return handler({ url, method, body });
  }) as typeof fetch;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
}

describe("addVideoToPlaylists", { concurrency: 1 }, () => {
test("does not insert a video that is already in the playlist", async () => {
  const calls: Call[] = [];
  await withYoutube((call) => {
    calls.push(call);
    if (call.method === "GET") {
      const playlistId = playlistIdFrom(call.url);
      if (playlistId === "PLhas") {
        return jsonResponse({
          items: [{ contentDetails: { videoId: VIDEO }, snippet: { resourceId: { videoId: VIDEO } } }],
        });
      }
      if (playlistId === "PLother") {
        return jsonResponse({
          items: [{ contentDetails: { videoId: "aaaaaaaaaaa" }, snippet: { resourceId: { videoId: "aaaaaaaaaaa" } } }],
        });
      }
      return jsonResponse({ items: [] });
    }
    return jsonResponse({ id: "pli-new" });
  }, async () => {
    const results = await addVideoToPlaylists("token", VIDEO, ["PLhas", "PLother", "PLnew"]);
    assert.deepEqual(
      results.map((result) => ({ playlistId: result.playlistId, status: result.status, message: result.message })),
      [
        { playlistId: "PLhas", status: "already", message: "Already in this playlist" },
        { playlistId: "PLother", status: "added", message: "Added" },
        { playlistId: "PLnew", status: "added", message: "Added" },
      ],
    );
  });

  const posts = calls.filter((call) => call.method === "POST");
  assert.deepEqual(
    posts.map((call) => JSON.parse(call.body).snippet.playlistId).sort(),
    ["PLnew", "PLother"],
  );
  assert.equal(calls.filter((call) => call.method === "GET" && playlistIdFrom(call.url) === "PLhas").length, 1);
});

test("treats a duplicate insert response as already present", async () => {
  const calls: Call[] = [];
  await withYoutube((call) => {
    calls.push(call);
    if (call.method === "GET") return jsonResponse({ items: [] });
    return jsonResponse(
      {
        error: {
          code: 409,
          message: "Video already in playlist.",
          errors: [{ message: "Video already in playlist.", reason: "videoAlreadyInPlaylist" }],
        },
      },
      409,
    );
  }, async () => {
    const results = await addVideoToPlaylists("token", VIDEO, ["PLrace"]);
    assert.equal(results[0]?.status, "already");
    assert.equal(results[0]?.message, "Already in this playlist");
  });
  assert.equal(calls.filter((call) => call.method === "POST").length, 1);
});

test("does not insert when the playlist lookup fails", async () => {
  const calls: Call[] = [];
  await withYoutube((call) => {
    calls.push(call);
    return jsonResponse(
      { error: { code: 403, message: "quota", errors: [{ reason: "quotaExceeded" }] } },
      403,
    );
  }, async () => {
    const results = await addVideoToPlaylists("token", VIDEO, ["PLfull"]);
    assert.equal(results[0]?.status, "failed");
  });
  assert.equal(calls.filter((call) => call.method === "POST").length, 0);
});

test("skips an unavailable video and keeps copying the rest", async () => {
  const posts: string[] = [];
  await withYoutube((call) => {
    if (call.method === "GET") return jsonResponse({ items: [] });
    const videoId = JSON.parse(call.body).snippet.resourceId.videoId as string;
    posts.push(videoId);
    if (videoId === "bbbbbbbbbbb") {
      return jsonResponse(
        { error: { code: 404, errors: [{ reason: "videoNotFound" }] } },
        404,
      );
    }
    return jsonResponse({ id: "pli-new" });
  }, async () => {
    const copied = await copyVideosToPlaylist("token", "PLtarget", ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]);
    assert.equal(copied.stopped, null);
    assert.deepEqual(
      copied.results.map((result) => result.status),
      ["added", "skipped", "added"],
    );
  });
  assert.deepEqual(posts, ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]);
});

test("keeps copying after one video fails for another reason", async () => {
  await withYoutube((call) => {
    if (call.method === "GET") return jsonResponse({ items: [] });
    const videoId = JSON.parse(call.body).snippet.resourceId.videoId as string;
    if (videoId === "bbbbbbbbbbb") {
      return jsonResponse(
        { error: { code: 400, errors: [{ reason: "invalidValue", message: "Bad video" }] } },
        400,
      );
    }
    return jsonResponse({ id: "pli-new" });
  }, async () => {
    const copied = await copyVideosToPlaylist("token", "PLtarget", ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]);
    assert.equal(copied.stopped, null);
    assert.deepEqual(
      copied.results.map((result) => [result.videoId, result.status]),
      [
        ["aaaaaaaaaaa", "added"],
        ["bbbbbbbbbbb", "failed"],
        ["ccccccccccc", "added"],
      ],
    );
    assert.match(copied.results[1]?.message ?? "", /couldn't complete/i);
  });
});

test("skips a removed or private video that YouTube rejects with a precondition error", async () => {
  const posts: string[] = [];
  await withYoutube((call) => {
    const videoId = call.method === "GET" ? new URL(call.url).searchParams.get("videoId") ?? "" : JSON.parse(call.body).snippet.resourceId.videoId as string;
    if (call.method === "GET") {
      if (videoId === "ccccccccccc") {
        return jsonResponse(
          { error: { code: 400, message: "Precondition check failed.", errors: [{ reason: "failedPrecondition", message: "Precondition check failed." }] } },
          400,
        );
      }
      return jsonResponse({ items: [] });
    }
    posts.push(videoId);
    if (videoId === "bbbbbbbbbbb" || videoId === "ccccccccccc") {
      return jsonResponse(
        { error: { code: 400, message: "Precondition check failed.", status: "FAILED_PRECONDITION" } },
        400,
      );
    }
    return jsonResponse({ id: "pli-new" });
  }, async () => {
    const copied = await copyVideosToPlaylist("token", "PLtarget", ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]);
    assert.equal(copied.stopped, null);
    assert.deepEqual(
      copied.results.map((result) => [result.videoId, result.status, result.message]),
      [
        ["aaaaaaaaaaa", "added", "Added"],
        ["bbbbbbbbbbb", "skipped", "That video isn't available"],
        ["ccccccccccc", "skipped", "That video isn't available"],
      ],
    );
  });
  assert.deepEqual(posts, ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]);
});

test("stops a copy when YouTube rate-limits the account", async () => {
  const posts: string[] = [];
  await withYoutube((call) => {
    if (call.method === "GET") return jsonResponse({ items: [] });
    const videoId = JSON.parse(call.body).snippet.resourceId.videoId as string;
    posts.push(videoId);
    if (videoId === "bbbbbbbbbbb") {
      return jsonResponse(
        { error: { code: 403, errors: [{ reason: "userRateLimitExceeded" }] } },
        403,
      );
    }
    return jsonResponse({ id: "pli-new" });
  }, async () => {
    const copied = await copyVideosToPlaylist("token", "PLtarget", ["aaaaaaaaaaa", "bbbbbbbbbbb", "ccccccccccc"]);
    assert.equal(copied.stopped, "rate");
    assert.deepEqual(
      copied.results.map((result) => result.videoId),
      ["aaaaaaaaaaa", "bbbbbbbbbbb"],
    );
  });
  assert.deepEqual(posts, ["aaaaaaaaaaa", "bbbbbbbbbbb"]);
});
});
