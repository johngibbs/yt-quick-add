import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { pasteWithCommand, readClipboard } from "./read-clipboard";

const LINK = "https://youtu.be/dQw4w9WgXcQ";

test("page clipboard does not use the extension paste command", async () => {
  let extra = 0;
  const text = await readClipboard("page", {
    readText: () => Promise.resolve(LINK),
    pasteCommand: () => {
      extra += 1;
      return "from-command";
    },
    focusDocument: () => {
      extra += 1;
    },
  });
  assert.equal(text, LINK);
  assert.equal(extra, 0);
});

test("a blocked page clipboard stays blocked", async () => {
  const blocked = new Error("NotAllowedError");
  await assert.rejects(
    () =>
      readClipboard("page", {
        readText: () => Promise.reject(blocked),
        pasteCommand: () => {
          throw new Error("the page must not fall back to the extension paste command");
        },
      }),
    (error) => error === blocked,
  );
});

test("extension paste uses the command result when the page clipboard is denied", async () => {
  let reads = 0;
  const text = await readClipboard("extension", {
    readText: () => {
      reads += 1;
      return Promise.reject(new Error("NotAllowedError"));
    },
    pasteCommand: () => LINK,
  });
  assert.equal(text, LINK);
  assert.equal(reads, 0);
});

test("extension paste tries the page clipboard when the command cannot run", async () => {
  const order: string[] = [];
  const text = await readClipboard("extension", {
    pasteCommand: () => {
      order.push("paste");
      return null;
    },
    focusDocument: () => {
      order.push("focus");
    },
    readText: () => {
      order.push("read");
      return Promise.resolve(LINK);
    },
  });
  assert.equal(text, LINK);
  assert.deepEqual(order, ["paste", "focus", "read"]);
});

test("extension paste keeps an empty command result when the page clipboard stays denied", async () => {
  const text = await readClipboard("extension", {
    pasteCommand: () => "",
    focusDocument: () => undefined,
    readText: () => Promise.reject(new Error("NotAllowedError")),
  });
  assert.equal(text, "");
});

test("extension paste prefers a page read when the command returns nothing", async () => {
  const text = await readClipboard("extension", {
    pasteCommand: () => "",
    readText: () => Promise.resolve(LINK),
  });
  assert.equal(text, LINK);
});

test("extension paste still fails when both clipboard paths are blocked", async () => {
  const blocked = new Error("NotAllowedError");
  await assert.rejects(
    () =>
      readClipboard("extension", {
        pasteCommand: () => null,
        readText: () => Promise.reject(blocked),
      }),
    (error) => error === blocked,
  );
});

test("extension paste focuses before the page read when the command returns nothing", async () => {
  const order: string[] = [];
  const text = await readClipboard("extension", {
    pasteCommand: () => {
      order.push("paste");
      return "";
    },
    focusDocument: () => {
      order.push("focus");
    },
    readText: () => {
      order.push("read");
      return Promise.resolve(LINK);
    },
  });
  assert.equal(text, LINK);
  assert.deepEqual(order, ["paste", "focus", "read"]);
});

test("paste command returns scratch text after the field takes focus", () => {
  let ran = false;
  const doc = fakePasteDocument({
    takesFocus: true,
    onCommand: (area) => {
      ran = true;
      area.value = LINK;
      return true;
    },
  });
  assert.equal(pasteWithCommand(doc, fakeView()), LINK);
  assert.equal(ran, true);
});

test("paste command does not run when the scratch field cannot take focus", () => {
  let ran = false;
  const doc = fakePasteDocument({
    takesFocus: false,
    onCommand: () => {
      ran = true;
      return true;
    },
  });
  assert.equal(pasteWithCommand(doc, fakeView()), null);
  assert.equal(ran, false);
});

test("paste command keeps an empty clipboard when the command runs", () => {
  const doc = fakePasteDocument({
    takesFocus: true,
    onCommand: () => true,
  });
  assert.equal(pasteWithCommand(doc, fakeView()), "");
});

test("side panel manifest includes clipboardRead", () => {
  const manifestPath = resolve(dirname(fileURLToPath(import.meta.url)), "../../extension/public/manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { permissions?: string[] };
  assert.ok(manifest.permissions?.includes("clipboardRead"));
});

function fakeView(): Window {
  return { focus() {} } as Window;
}

function fakePasteDocument(options: {
  takesFocus: boolean;
  onCommand: (area: { value: string }) => boolean;
}): Document {
  let active: object | null = null;
  const area = {
    value: "",
    style: {} as CSSStyleDeclaration,
    tabIndex: 0,
    autocomplete: "",
    setAttribute() {},
    addEventListener() {},
    focus() {
      if (options.takesFocus) active = area;
    },
    remove() {},
  };
  const doc = {
    body: { appendChild() {} },
    get activeElement() {
      return active;
    },
    createElement() {
      return area;
    },
    execCommand() {
      return options.onCommand(area);
    },
  };
  return doc as unknown as Document;
}
