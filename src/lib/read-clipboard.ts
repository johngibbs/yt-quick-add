/**
 * Paste for the shared playlist screen.
 *
 * The website reads `navigator.clipboard`. That call can fail for a moment
 * (the page is not focused, or the permission prompt is dismissed). The screen
 * tells the user to tap the field and paste, and a page reload clears that
 * message.
 *
 * Edge's side panel never shows that prompt. `readText` throws NotAllowedError
 * on every click, and reloading the extension does not change the denial.
 * `clipboardRead` in the extension manifest lets `document.execCommand("paste")`
 * read the clipboard during the click, which does not depend on the page prompt.
 */

export type ClipboardReader = {
  readText: () => Promise<string>;
  /** Text from `execCommand("paste")`, or null when that command cannot run. */
  pasteCommand?: () => string | null;
  /** Give the side panel document focus before the async clipboard read. */
  focusDocument?: () => void;
};

export async function readClipboard(source: "page" | "extension", reader: ClipboardReader): Promise<string> {
  if (source === "page") return reader.readText();

  const pasted = reader.pasteCommand?.() ?? null;
  if (pasted) return pasted;

  reader.focusDocument?.();
  try {
    return await reader.readText();
  } catch (error) {
    if (pasted != null) return pasted;
    throw error;
  }
}

function pastedText(event: ClipboardEvent): string {
  const data = event.clipboardData;
  if (!data) return "";
  return data.getData("text/plain") || data.getData("text") || "";
}

/** Sync paste into a scratch field. Must run in the Paste button's click turn. */
export function pasteWithCommand(doc: Document = document, view: Window = window): string | null {
  if (!doc.body || typeof doc.execCommand !== "function") return null;

  const area = doc.createElement("textarea");
  area.setAttribute("aria-hidden", "true");
  area.tabIndex = -1;
  area.autocomplete = "off";
  area.style.position = "fixed";
  area.style.left = "0";
  area.style.top = "0";
  area.style.width = "1px";
  area.style.height = "1px";
  area.style.padding = "0";
  area.style.border = "0";
  area.style.opacity = "0";

  let fromEvent = "";
  const onPaste = (event: Event) => {
    if (event instanceof ClipboardEvent) fromEvent = pastedText(event) || fromEvent;
  };

  area.addEventListener("paste", onPaste);
  doc.body.appendChild(area);
  let ok = false;
  try {
    view.focus();
    area.focus();
    // Paste only if the scratch field actually took focus. Otherwise the command
    // can land in the video link field and the button would wipe that paste.
    if (doc.activeElement === area) ok = doc.execCommand("paste");
  } catch {
    ok = false;
  }
  const text = fromEvent || area.value;
  area.remove();
  if (text) return text;
  return ok ? "" : null;
}

function focusVideoField(doc: Document = document, view: Window = window) {
  try {
    view.focus();
    const field = doc.getElementById("video-url");
    if (field instanceof HTMLElement) field.focus({ preventScroll: true });
  } catch {
    // Focus only helps the clipboard read. A failure here must not hide pasted text.
  }
}

export function readSidePanelClipboard(): Promise<string> {
  return readClipboard("extension", {
    pasteCommand: () => pasteWithCommand(),
    focusDocument: () => focusVideoField(),
    readText: () => navigator.clipboard.readText(),
  }).finally(() => {
    focusVideoField();
  });
}
