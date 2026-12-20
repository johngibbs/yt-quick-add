import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const manifest = JSON.parse(readFileSync(`${root}/extension/public/manifest.json`, "utf8")) as {
  permissions: string[];
  host_permissions: string[];
};
const client = readFileSync(`${root}/extension/src/client.ts`, "utf8");
const config = readFileSync(`${root}/extension/src/config.ts`, "utf8");

test("the extension opens in the side panel", () => {
  assert.ok(manifest.permissions.includes("sidePanel"));
});

test("the side panel can read the current tab URL", () => {
  assert.ok(manifest.permissions.includes("tabs"));
});

test("shipped extension can reach the published app and not localhost cookies", () => {
  assert.ok(manifest.permissions.includes("cookies"));
  assert.deepEqual(manifest.host_permissions, ["https://yt-quick-add.apps.grok.bot/*"]);
  const hosts = manifest.host_permissions.join("\n").toLowerCase();
  assert.equal(hosts.includes("127.0.0.1"), false);
  assert.equal(hosts.includes("localhost"), false);
  assert.equal(hosts.includes("http://"), false);
});

test("panel still sends the session cookie to the published app", () => {
  assert.match(config, /export const APP_ORIGIN = "https:\/\/yt-quick-add\.apps\.grok\.bot"/);
  assert.match(client, /credentials:\s*"include"/);
  assert.match(client, /fetch\(`\$\{APP_ORIGIN\}\$\{path\}`/);
});
