import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_SIDE_PANEL_CONTENT_WIDTH,
  SIDE_PANEL_WIDTH_KEY,
  choosePanelWidth,
  isSidePanelWindow,
  panelPlacement,
  rememberedPanelWidth,
  sidePanelWidthSetter,
  storedPanelWidth,
  widthIncreaseForFilters,
} from "./side-panel-width";

const panel = {
  windowId: 7,
  windowWidth: 360,
  outerWidth: 360,
  innerWidth: 360,
  overflow: 143,
  inTab: false,
  sidePanelCanSetWidth: false,
} as const;

test("a remembered width is restored even when it is narrower than the default", () => {
  assert.equal(rememberedPanelWidth(380), 380);
  assert.ok(380 < DEFAULT_SIDE_PANEL_CONTENT_WIDTH);
  assert.deepEqual(choosePanelWidth({ ...panel, remembered: 380 }), { width: 380, via: "window" });
});

test("without a remembered width the panel grows until the filter chips fit", () => {
  const choice = choosePanelWidth({ ...panel, remembered: null });
  assert.equal(choice.via, "window");
  assert.equal(choice.width, 360 + widthIncreaseForFilters(143));
  assert.ok((choice.width ?? 0) >= DEFAULT_SIDE_PANEL_CONTENT_WIDTH - 20);
});

test("an unmeasured row still opens at the default chip width", () => {
  assert.deepEqual(choosePanelWidth({ ...panel, remembered: null, overflow: null }), {
    width: DEFAULT_SIDE_PANEL_CONTENT_WIDTH,
    via: "window",
  });
});

test("chips that already fit stay at the width the browser opened", () => {
  assert.equal(widthIncreaseForFilters(0), 0);
  assert.equal(widthIncreaseForFilters(1), 0);
  assert.deepEqual(choosePanelWidth({ ...panel, remembered: null, overflow: 0, windowWidth: 540, outerWidth: 540, innerWidth: 540 }), {
    width: null,
    via: "none",
  });
});

test("the browser window that contains the panel is not resized", () => {
  assert.equal(isSidePanelWindow(1440, 360, 348), false);
  assert.deepEqual(
    choosePanelWidth({
      ...panel,
      remembered: null,
      windowId: 3,
      windowWidth: 1440,
      outerWidth: 360,
      innerWidth: 348,
    }),
    { width: null, via: "none" },
  );
});

test("a docked panel stores the pane and does not resize the browser that contains it", () => {
  // Live Chromium side panel: outerWidth and windows.getCurrent().width are the browser.
  assert.equal(isSidePanelWindow(1568, 1568, 360), false);
  const live = {
    context: "side-panel" as const,
    inTab: false,
    windowWidth: 1568,
    outerWidth: 1568,
    innerWidth: 360,
  };
  assert.equal(panelPlacement(live), "docked");
  // Edge can answer tabs.getCurrent() with the active tab. The pane is still the narrow document.
  assert.equal(panelPlacement({ ...live, context: "unknown", inTab: true }), "docked");
  // The tab of this page beside an open panel is wide. Leave that window alone.
  assert.equal(
    panelPlacement({ context: "tab", inTab: true, windowWidth: 1568, outerWidth: 1568, innerWidth: 1150 }),
    "tab",
  );
  assert.equal(
    panelPlacement({ context: "unknown", inTab: true, windowWidth: 1440, outerWidth: 1440, innerWidth: 1420 }),
    "tab",
  );

  const grown = choosePanelWidth({
    ...panel,
    remembered: null,
    windowId: 3,
    windowWidth: 1568,
    outerWidth: 1568,
    innerWidth: 360,
    docked: true,
  });
  assert.equal(grown.via, "document");
  assert.equal(grown.width, 360 + widthIncreaseForFilters(143));
  assert.notEqual(grown.via, "window");

  assert.deepEqual(
    choosePanelWidth({
      ...panel,
      remembered: 380,
      windowWidth: 1568,
      outerWidth: 1568,
      innerWidth: 360,
      overflow: 0,
      docked: true,
    }),
    { width: 380, via: "document" },
  );
  assert.deepEqual(
    choosePanelWidth({
      ...panel,
      remembered: null,
      windowWidth: 1568,
      outerWidth: 1568,
      innerWidth: 360,
      overflow: null,
      docked: true,
    }),
    { width: DEFAULT_SIDE_PANEL_CONTENT_WIDTH, via: "document" },
  );
});

test("a side panel width setter is preferred and still receives the panel width", () => {
  const choice = choosePanelWidth({
    ...panel,
    remembered: null,
    windowWidth: 1440,
    outerWidth: 360,
    innerWidth: 348,
    sidePanelCanSetWidth: true,
  });
  assert.equal(choice.via, "sidePanel");
  assert.equal(choice.width, 348 + widthIncreaseForFilters(143));
  assert.ok((choice.width ?? 0) < 1000);
});

test("an extension tab does not resize its browser window", () => {
  assert.equal(isSidePanelWindow(900, 900, 880), true);
  assert.deepEqual(choosePanelWidth({ ...panel, remembered: 520, inTab: true, windowWidth: 900, outerWidth: 900, innerWidth: 880 }), {
    width: null,
    via: "none",
  });
});

test("stored widths ignore empty and nonsense values", () => {
  assert.equal(storedPanelWidth(undefined), null);
  assert.equal(storedPanelWidth({ [SIDE_PANEL_WIDTH_KEY]: "520" }), null);
  assert.equal(storedPanelWidth({ [SIDE_PANEL_WIDTH_KEY]: 40 }), null);
  assert.equal(storedPanelWidth({ [SIDE_PANEL_WIDTH_KEY]: 380.2 }), 380);
});

test("the side panel api sets width only through a real setter", async () => {
  assert.equal(sidePanelWidthSetter({ setOptions() {}, getLayout() {} }), null);
  assert.equal(sidePanelWidthSetter(undefined), null);
  let applied = 0;
  const setWidth = sidePanelWidthSetter({
    setWidth(width: number) {
      applied = width;
    },
  });
  if (!setWidth) return;
  await setWidth(520);
  assert.equal(applied, 520);
});
