import assert from "node:assert/strict";
import test from "node:test";
import { tokenFailureReason, YoutubeError } from "./google";
import { refreshDropsSession } from "./session";

test("token failures keep Google's error code", () => {
  assert.equal(tokenFailureReason(400, { error: "invalid_grant" }), "invalid_grant");
  assert.equal(tokenFailureReason(400, { error: "invalid_request" }), "invalid_request");
  assert.equal(tokenFailureReason(500, { error: "internal_failure" }), "internal_failure");
  assert.equal(tokenFailureReason(401, null), "invalidCredentials");
  assert.equal(tokenFailureReason(400, { error: "Not a code" }), "request_failed");
});

test("only a dead refresh token drops the saved session", () => {
  assert.equal(refreshDropsSession(new YoutubeError(400, "invalid_grant")), true);
  assert.equal(refreshDropsSession(new YoutubeError(400, "invalid_request")), false);
  assert.equal(refreshDropsSession(new YoutubeError(401, "invalid_client")), false);
  assert.equal(refreshDropsSession(new YoutubeError(500, "request_failed")), false);
  assert.equal(refreshDropsSession(new Error("timeout")), false);
});
