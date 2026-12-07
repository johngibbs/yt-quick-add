/** Last side-panel width, in browser-window pixels. A remembered value may be narrower than the default. */
export const SIDE_PANEL_WIDTH_KEY = "fanout-side-panel-width";

/**
 * Content width at which All, Public, Unlisted, Private, Modified, and
 * Duplicates sit on one line. Measured with the panel's 16px page padding
 * and a classic scrollbar: the row stops overflowing between 500 and 504,
 * and 520 leaves a little room past Duplicates.
 */
export const DEFAULT_SIDE_PANEL_CONTENT_WIDTH = 520;

/** Extra pixels so a subpixel or a font swap does not bring the scrollbar back. */
const FILTER_FIT_SLACK = 16;

const MIN_PANEL_WIDTH = 160;
const MAX_PANEL_WIDTH = 2400;

/** Window width and the panel document can disagree by a border, not by a whole page. */
const PANEL_WINDOW_TOLERANCE = 24;

const FILTER_ROW = "[data-playlist-filters]";

export function rememberedPanelWidth(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const width = Math.round(value);
  if (width < MIN_PANEL_WIDTH || width > MAX_PANEL_WIDTH) return null;
  return width;
}

export function storedPanelWidth(stored: unknown): number | null {
  if (!stored || typeof stored !== "object") return null;
  return rememberedPanelWidth((stored as Record<string, unknown>)[SIDE_PANEL_WIDTH_KEY]);
}

/**
 * True when `windowWidth` is the side panel's own window.
 * A docked panel reports the browser as outerWidth and windows.getCurrent(), and the pane as innerWidth.
 * Those two differ by the page, not by a border, so that window must not be resized.
 */
export function isSidePanelWindow(windowWidth: number | undefined, outerWidth: number, innerWidth: number): boolean {
  if (typeof windowWidth !== "number" || !Number.isFinite(windowWidth)) return false;
  if (windowWidth < MIN_PANEL_WIDTH || windowWidth > MAX_PANEL_WIDTH) return false;
  if (innerWidth > 0 && outerWidth - innerWidth > 200) return false;
  const near = (value: number) => Number.isFinite(value) && value > 0 && Math.abs(windowWidth - value) <= PANEL_WINDOW_TOLERANCE;
  return near(outerWidth) || near(innerWidth);
}

export function widthIncreaseForFilters(overflow: number): number {
  if (!Number.isFinite(overflow) || overflow <= 1) return 0;
  return Math.ceil(overflow) + FILTER_FIT_SLACK;
}

export type PanelWidthChoice = {
  width: number | null;
  /**
   * "window" updates a browser window that is the panel itself.
   * "document" resizes the side-panel document. Edge docks the panel inside the
   * browser window, so chrome.windows.getCurrent() is that wide window and must not be updated.
   * "sidePanel" uses a width setter, when the browser has one.
   */
  via: "sidePanel" | "window" | "document" | "none";
};

export type PanelContext = "side-panel" | "tab" | "unknown";

export type PanelPlacement = "tab" | "panel-window" | "docked" | "other";

type WidthInput = {
  remembered: number | null;
  windowId: number | undefined;
  windowWidth: number | undefined;
  outerWidth: number;
  innerWidth: number;
  /** null until the chip row has been laid out. */
  overflow: number | null;
  inTab: boolean;
  /**
   * The page is the docked side panel. Its width is innerWidth.
   * outerWidth and windows.getCurrent() are the browser, and updating that window would resize the browser.
   */
  docked?: boolean;
  sidePanelCanSetWidth: boolean;
};

/**
 * Where this document lives.
 * Edge's side panel reports the active tab from tabs.getCurrent() and the browser from windows.getCurrent().
 * A SIDE_PANEL context is the panel even then. A large gap alone is not enough when this document is a tab.
 */
export function panelPlacement(input: {
  context: PanelContext;
  inTab: boolean;
  windowWidth: number | undefined;
  outerWidth: number;
  innerWidth: number;
}): PanelPlacement {
  const panelWindow = isSidePanelWindow(input.windowWidth, input.outerWidth, input.innerWidth);
  if (input.context === "side-panel") return panelWindow ? "panel-window" : "docked";

  // Edge's side panel can answer tabs.getCurrent() with the active tab.
  // The pane is still the narrow document; the tab beside it is not.
  const gap = (input.windowWidth ?? 0) - input.innerWidth;
  const narrowPane =
    input.innerWidth > 0 && input.windowWidth !== undefined && gap > 400 && input.innerWidth < input.windowWidth * 0.6;
  if (narrowPane && input.context !== "tab") return "docked";

  if (input.context === "tab" || (input.context === "unknown" && input.inTab)) return "tab";
  if (panelWindow) return "panel-window";
  return "other";
}

/**
 * Width to apply when the panel opens.
 * A stored width is used as-is, including when it is narrower than the default.
 * Nothing is returned when the chips already fit and the user has no stored width.
 */
export function choosePanelWidth(input: WidthInput): PanelWidthChoice {
  // The extension page opened as a tab shares its window with the browser. Leave that window alone.
  if (input.inTab) return { width: null, via: "none" };

  const panelWindow = isSidePanelWindow(input.windowWidth, input.outerWidth, input.innerWidth);
  const docked = input.docked === true && !panelWindow;
  const desired = docked ? dockedPanelWidth(input) : desiredPanelWidth(input, panelWindow);
  if (desired === null) return { width: null, via: "none" };
  if (panelWindow && input.windowWidth !== undefined && Math.abs(desired - input.windowWidth) <= 1) {
    return { width: null, via: "none" };
  }
  if (docked && Math.abs(desired - input.innerWidth) <= 1) return { width: null, via: "none" };

  if (input.sidePanelCanSetWidth) return { width: desired, via: "sidePanel" };
  if (panelWindow && input.windowId !== undefined) return { width: desired, via: "window" };
  if (docked) return { width: desired, via: "document" };
  return { width: null, via: "none" };
}

/** The docked pane's width is innerWidth. outerWidth is the browser that contains it. */
function dockedPanelWidth(input: WidthInput): number | null {
  if (input.remembered !== null) return input.remembered;
  if (input.overflow === null) {
    if (input.innerWidth >= DEFAULT_SIDE_PANEL_CONTENT_WIDTH) return null;
    return DEFAULT_SIDE_PANEL_CONTENT_WIDTH;
  }
  const increase = widthIncreaseForFilters(input.overflow);
  if (increase === 0) return null;
  if (input.innerWidth > 0) return Math.round(input.innerWidth + increase);
  return DEFAULT_SIDE_PANEL_CONTENT_WIDTH;
}

function desiredPanelWidth(input: WidthInput, panelWindow: boolean): number | null {
  if (input.remembered !== null) return input.remembered;

  const frame = panelWindow && input.windowWidth && input.innerWidth > 0 ? Math.max(0, input.windowWidth - input.innerWidth) : 0;

  if (input.overflow === null) {
    if (input.innerWidth >= DEFAULT_SIDE_PANEL_CONTENT_WIDTH) return null;
    return DEFAULT_SIDE_PANEL_CONTENT_WIDTH + frame;
  }

  const increase = widthIncreaseForFilters(input.overflow);
  if (increase === 0) return null;
  if (panelWindow && input.windowWidth) return input.windowWidth + increase;
  if (input.innerWidth > 0) return input.innerWidth + increase;
  return DEFAULT_SIDE_PANEL_CONTENT_WIDTH;
}

type SidePanelApi = {
  setWidth?: (width: number) => Promise<void> | void;
  setPanelWidth?: (width: number) => Promise<void> | void;
};

/** The Side Panel API has no width field today. Use a setter only when this browser added one. */
export function sidePanelWidthSetter(api: object | null | undefined): ((width: number) => Promise<void>) | null {
  if (!api) return null;
  const record = api as SidePanelApi;
  if (typeof record.setWidth === "function") {
    const setWidth = record.setWidth;
    return (width) => Promise.resolve(setWidth(width));
  }
  if (typeof record.setPanelWidth === "function") {
    const setPanelWidth = record.setPanelWidth;
    return (width) => Promise.resolve(setPanelWidth(width));
  }
  return null;
}

/** A real panel window the size of this pane. The normal browser window is never a match. */
async function panelSizedWindow(
  outerWidth: number,
  innerWidth: number,
  browserWindowId: number | undefined,
): Promise<chrome.windows.Window | null> {
  if (innerWidth <= 0) return null;
  try {
    const windows = await chrome.windows.getAll({ windowTypes: ["panel"] });
    return (
      windows.find((item) => {
        if (item.id === undefined || item.id === browserWindowId || item.type !== "panel") return false;
        if (typeof item.width !== "number") return false;
        if (Math.abs(item.width - innerWidth) <= PANEL_WINDOW_TOLERANCE) return true;
        return outerWidth - innerWidth <= 200 && Math.abs(item.width - outerWidth) <= PANEL_WINDOW_TOLERANCE;
      }) ?? null
    );
  } catch {
    return null;
  }
}

/**
 * Opens the panel at the stored width, or wide enough for the filter chips,
 * and records later drags.
 * In Edge the panel is docked: windows.getCurrent() and outerWidth are the browser,
 * and the pane is innerWidth. A drag changes innerWidth, which is what we store.
 * The Side Panel API has no width field. A panel-type window is updated when one
 * exists; otherwise the document is resized. The browser window is put back if
 * that resize changes it.
 */
export function installSidePanelWidth(target: Window = window): () => void {
  if (typeof chrome === "undefined" || !chrome.windows?.getCurrent || !chrome.storage?.local) return () => {};

  let disposed = false;
  let persist = false;
  let saveTimer = 0;
  let where: PanelPlacement = "other";
  /** innerWidth after the last apply or save. A later change is the user dragging the panel edge. */
  let baseline = 0;
  /** Pane width left by the last open. A later drag is the user's, and a click must not resize over it. */
  let openedAt = target.innerWidth;
  const ac = new AbortController();

  const overflowOf = (): number | null => {
    const row = target.document.querySelector(FILTER_ROW);
    if (!(row instanceof HTMLElement) || row.clientWidth <= 0) return null;
    return row.scrollWidth - row.clientWidth;
  };

  const readRemembered = async (): Promise<number | null> => {
    try {
      const stored = await chrome.storage.local.get(SIDE_PANEL_WIDTH_KEY);
      return storedPanelWidth(stored);
    } catch {
      return null;
    }
  };

  const inTab = async (): Promise<boolean> => {
    if (!chrome.tabs?.getCurrent) return false;
    try {
      return Boolean(await chrome.tabs.getCurrent());
    } catch {
      return false;
    }
  };

  const readContext = async (): Promise<PanelContext> => {
    const getContexts = chrome.runtime?.getContexts;
    if (!getContexts) return "unknown";
    try {
      const contexts = await getContexts({ contextTypes: ["SIDE_PANEL", "TAB"] });
      const path = target.location.href.split("?")[0];
      const mine = contexts.filter((context) => (context.documentUrl ?? "").split("?")[0] === path);
      const side = mine.some((context) => context.contextType === "SIDE_PANEL");
      const asTab = mine.some((context) => context.contextType === "TAB");
      // A tab of this page can be open beside the panel. tabs.getCurrent() is set
      // for that tab and unset for the panel, even when both share the path.
      if ((await inTab()) && asTab) return "tab";
      if (side) return "side-panel";
      if (asTab) return "tab";
    } catch {
      // Older browsers leave the placement to the window-size check.
    }
    return "unknown";
  };

  const resizeDocument = async (width: number) => {
    const html = target.document.documentElement;
    const before = target.innerWidth;
    html.style.minWidth = `${width}px`;
    await new Promise((resolve) => target.requestAnimationFrame(() => resolve(undefined)));
    if (disposed) return;
    if (target.innerWidth > before + 8) return;

    html.style.minWidth = "";
    const height = target.outerHeight > 0 ? target.outerHeight : target.innerHeight;
    try {
      target.resizeTo(width, Math.max(height, 1));
    } catch {
      // resizeTo can throw when the view has no window frame. The drag is still recorded.
    }
  };

  const restoreBrowserWidth = async (browser: chrome.windows.Window | undefined) => {
    if (browser?.id === undefined || browser.width === undefined) return;
    try {
      const after = await chrome.windows.getCurrent();
      if (after.id === browser.id && after.width !== undefined && Math.abs(after.width - browser.width) > 20) {
        await chrome.windows.update(browser.id, { width: browser.width });
      }
    } catch {
      // The browser window was not ours to put back.
    }
  };

  const apply = async () => {
    if (disposed) return;
    persist = false;
    const remembered = await readRemembered();
    if (disposed) return;
    await new Promise((resolve) => {
      target.requestAnimationFrame(() => target.requestAnimationFrame(() => resolve(undefined)));
    });
    if (disposed) return;

    let current: chrome.windows.Window | undefined;
    try {
      current = await chrome.windows.getCurrent();
    } catch {
      current = undefined;
    }
    if (disposed) return;

    const placement = panelPlacement({
      context: await readContext(),
      inTab: await inTab(),
      windowWidth: current?.width,
      outerWidth: target.outerWidth,
      innerWidth: target.innerWidth,
    });
    where = placement;
    const choice = choosePanelWidth({
      remembered,
      windowId: current?.id,
      windowWidth: current?.width,
      outerWidth: target.outerWidth,
      innerWidth: target.innerWidth,
      overflow: overflowOf(),
      inTab: placement === "tab" || placement === "other",
      docked: placement === "docked",
      sidePanelCanSetWidth: sidePanelWidthSetter(chrome.sidePanel) !== null,
    });

    const panelWindow = isSidePanelWindow(current?.width, target.outerWidth, target.innerWidth);
    const resizeWindow = async () => {
      if (!panelWindow || choice.width === null || current?.id === undefined) return;
      await chrome.windows.update(current.id, { width: choice.width });
    };
    try {
      if (choice.via === "sidePanel" && choice.width !== null) {
        const setter = sidePanelWidthSetter(chrome.sidePanel);
        if (setter) {
          try {
            await setter(choice.width);
          } catch {
            if (placement === "docked") {
              await resizeDocument(choice.width);
              await restoreBrowserWidth(current);
            } else {
              await resizeWindow();
            }
          }
        } else if (placement === "docked") {
          await resizeDocument(choice.width);
          await restoreBrowserWidth(current);
        } else {
          await resizeWindow();
        }
      } else if (choice.via === "window") {
        await resizeWindow();
      } else if (choice.via === "document" && choice.width !== null) {
        const separate = await panelSizedWindow(target.outerWidth, target.innerWidth, current?.id);
        if (separate?.id !== undefined) {
          try {
            await chrome.windows.update(separate.id, { width: choice.width });
          } catch {
            await resizeDocument(choice.width);
            await restoreBrowserWidth(current);
          }
        } else {
          await resizeDocument(choice.width);
          await restoreBrowserWidth(current);
        }
      }
    } catch {
      // The browser refused the resize. The chip row still scrolls in theme colors.
    }
    baseline = target.innerWidth;
    const landed =
      choice.width !== null &&
      (placement === "panel-window"
        ? Math.abs(target.innerWidth - choice.width) <= 80
        : Math.abs(target.innerWidth - choice.width) <= 24);
    if (landed && choice.width !== null && placement !== "tab" && placement !== "other") {
      const width = rememberedPanelWidth(placement === "panel-window" ? choice.width : target.innerWidth);
      if (width !== null) {
        try {
          await chrome.storage.local.set({ [SIDE_PANEL_WIDTH_KEY]: width });
        } catch {
          // The drag listener records the next width the panel actually keeps.
        }
      }
    }
    openedAt = target.innerWidth;
    persist = true;
  };

  const save = () => {
    if (!persist || disposed) return;
    target.clearTimeout(saveTimer);
    saveTimer = target.setTimeout(() => {
      void (async () => {
        if (!persist || disposed) return;
        const width = rememberedPanelWidth(target.innerWidth);
        // Ignore the open itself. A drag moves the pane off the width apply left behind.
        if (width === null || Math.abs(width - baseline) < 8) return;
        try {
          const current = await chrome.windows.getCurrent();
          const placement = panelPlacement({
            context: await readContext(),
            inTab: await inTab(),
            windowWidth: current.width,
            outerWidth: target.outerWidth,
            innerWidth: target.innerWidth,
          });
          if (placement !== "docked" && placement !== "panel-window") return;
          const stored = placement === "panel-window" ? rememberedPanelWidth(current.width) : width;
          if (stored === null) return;
          baseline = stored;
          await chrome.storage.local.set({ [SIDE_PANEL_WIDTH_KEY]: stored });
        } catch {
          // The next open uses the browser's own width when nothing was stored.
        }
      })();
    }, 150);
  };

  target.addEventListener("resize", save, { signal: ac.signal });
  // Closing the panel can beat the debounce. Write the pane width during pagehide.
  target.addEventListener(
    "pagehide",
    () => {
      if (!persist || disposed || (where !== "docked" && where !== "panel-window")) return;
      const width = rememberedPanelWidth(target.innerWidth);
      if (width === null || Math.abs(width - baseline) < 8) return;
      baseline = width;
      void chrome.storage.local.set({ [SIDE_PANEL_WIDTH_KEY]: width });
    },
    { signal: ac.signal },
  );
  // Retry once from a click when the pane is still the width the open left behind.
  target.addEventListener(
    "pointerdown",
    () => {
      if (Math.abs(target.innerWidth - openedAt) > 8) return;
      void apply();
    },
    { capture: true, once: true, signal: ac.signal },
  );

  const opened = chrome.sidePanel?.onOpened;
  const onOpened = () => {
    void apply();
  };
  opened?.addListener(onOpened);

  const start = () => {
    const fonts = target.document.fonts?.ready ?? Promise.resolve();
    void Promise.race([fonts, new Promise((resolve) => target.setTimeout(resolve, 1000))]).then(() => {
      if (!disposed) void apply();
    });
  };

  const row = target.document.querySelector(FILTER_ROW);
  let observer: MutationObserver | null = null;
  if (row) start();
  else {
    observer = new MutationObserver(() => {
      if (!target.document.querySelector(FILTER_ROW)) return;
      observer?.disconnect();
      start();
    });
    observer.observe(target.document.documentElement, { childList: true, subtree: true });
  }

  return () => {
    disposed = true;
    ac.abort();
    observer?.disconnect();
    target.clearTimeout(saveTimer);
    opened?.removeListener(onOpened);
  };
}
