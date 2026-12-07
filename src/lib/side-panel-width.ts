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
 * The browser window that contains a docked panel is wider than the panel document by the page.
 */
export function isSidePanelWindow(windowWidth: number | undefined, outerWidth: number, innerWidth: number): boolean {
  if (typeof windowWidth !== "number" || !Number.isFinite(windowWidth)) return false;
  if (windowWidth < MIN_PANEL_WIDTH || windowWidth > MAX_PANEL_WIDTH) return false;
  const near = (value: number) => Number.isFinite(value) && value > 0 && Math.abs(windowWidth - value) <= PANEL_WINDOW_TOLERANCE;
  return near(outerWidth) || near(innerWidth);
}

export function widthIncreaseForFilters(overflow: number): number {
  if (!Number.isFinite(overflow) || overflow <= 1) return 0;
  return Math.ceil(overflow) + FILTER_FIT_SLACK;
}

export type PanelWidthChoice = {
  width: number | null;
  /** "window" updates the panel's browser window. "sidePanel" uses a width setter, when the browser has one. */
  via: "sidePanel" | "window" | "none";
};

type WidthInput = {
  remembered: number | null;
  windowId: number | undefined;
  windowWidth: number | undefined;
  outerWidth: number;
  innerWidth: number;
  /** null until the chip row has been laid out. */
  overflow: number | null;
  inTab: boolean;
  sidePanelCanSetWidth: boolean;
};

/**
 * Width to apply when the panel opens.
 * A stored width is used as-is, including when it is narrower than the default.
 * Nothing is returned when the chips already fit and the user has no stored width.
 */
export function choosePanelWidth(input: WidthInput): PanelWidthChoice {
  // The extension page opened as a tab shares its window with the browser. Leave that window alone.
  if (input.inTab) return { width: null, via: "none" };

  const panelWindow = isSidePanelWindow(input.windowWidth, input.outerWidth, input.innerWidth);
  const desired = desiredPanelWidth(input, panelWindow);
  if (desired === null) return { width: null, via: "none" };
  if (panelWindow && input.windowWidth !== undefined && Math.abs(desired - input.windowWidth) <= 1) {
    return { width: null, via: "none" };
  }

  if (input.sidePanelCanSetWidth) return { width: desired, via: "sidePanel" };
  if (panelWindow && input.windowId !== undefined) return { width: desired, via: "window" };
  return { width: null, via: "none" };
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

/**
 * Opens the panel at the stored width, or wide enough for the filter chips,
 * and records later drags. Runs in the side panel page: from there the panel
 * width is the current browser window, when the browser reports it that way.
 */
export function installSidePanelWidth(target: Window = window): () => void {
  if (typeof chrome === "undefined" || !chrome.windows?.getCurrent || !chrome.storage?.local) return () => {};

  let disposed = false;
  let persist = false;
  let saveTimer = 0;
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

  const apply = async () => {
    if (disposed) return;
    persist = false;
    const remembered = await readRemembered();
    if (disposed) return;
    await new Promise((resolve) => {
      target.requestAnimationFrame(() => target.requestAnimationFrame(() => resolve(undefined)));
    });
    if (disposed) return;

    let current: chrome.windows.Window;
    try {
      current = await chrome.windows.getCurrent();
    } catch {
      persist = true;
      return;
    }
    if (disposed) return;

    const choice = choosePanelWidth({
      remembered,
      windowId: current.id,
      windowWidth: current.width,
      outerWidth: target.outerWidth,
      innerWidth: target.innerWidth,
      overflow: overflowOf(),
      inTab: await inTab(),
      sidePanelCanSetWidth: sidePanelWidthSetter(chrome.sidePanel) !== null,
    });

    const panelWindow = isSidePanelWindow(current.width, target.outerWidth, target.innerWidth);
    const resizeWindow = async () => {
      if (!panelWindow || choice.width === null || current.id === undefined) return;
      await chrome.windows.update(current.id, { width: choice.width });
    };
    try {
      if (choice.via === "sidePanel" && choice.width !== null) {
        const setter = sidePanelWidthSetter(chrome.sidePanel);
        if (setter) {
          try {
            await setter(choice.width);
          } catch {
            await resizeWindow();
          }
        } else {
          await resizeWindow();
        }
      } else if (choice.via === "window") {
        await resizeWindow();
      }
    } catch {
      // The browser refused the resize. The chip row still scrolls in theme colors.
    }
    persist = true;
  };

  const save = () => {
    if (!persist || disposed) return;
    target.clearTimeout(saveTimer);
    saveTimer = target.setTimeout(() => {
      void (async () => {
        if (!persist || disposed || (await inTab())) return;
        try {
          const current = await chrome.windows.getCurrent();
          const panelWindow = isSidePanelWindow(current.width, target.outerWidth, target.innerWidth);
          const width = panelWindow
            ? rememberedPanelWidth(current.width)
            : sidePanelWidthSetter(chrome.sidePanel)
              ? rememberedPanelWidth(target.outerWidth)
              : null;
          if (width === null) return;
          await chrome.storage.local.set({ [SIDE_PANEL_WIDTH_KEY]: width });
        } catch {
          // The next open uses the browser's own width when nothing was stored.
        }
      })();
    }, 150);
  };

  target.addEventListener("resize", save, { signal: ac.signal });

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
