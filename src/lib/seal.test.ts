import assert from "node:assert/strict";
import test from "node:test";
import { safeEqual, seal, unseal } from "./seal";

test("seals a payload and rejects tampering or the wrong secret", async () => {
  const token = await seal({ hello: "playlist" }, "test-secret");
  const opened = await unseal<{ hello: string }>(token, "test-secret");
  assert.deepEqual(opened, { hello: "playlist" });
  assert.equal(await unseal(token, "other-secret"), null);
  assert.equal(await unseal(`${token}x`, "test-secret"), null);
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
});
