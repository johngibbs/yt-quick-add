export type QuickAddClient = {
  /** Empty uses this page's origin. The extension passes the backend origin. */
  origin: string;
  /** When set, Connect YouTube is a normal link. The extension opens a tab instead. */
  connectHref?: string;
  fetch(path: string, init?: RequestInit): Promise<Response>;
  /**
   * Side panel clipboard read. The website leaves this unset and uses the page
   * clipboard, which can be briefly blocked until the page is reloaded.
   */
  readClipboard?: () => Promise<string>;
  /**
   * Current browser tab URL. The extension can read it. The website leaves this
   * unset and keeps Paste as the way to fill Video link.
   */
  readCurrentTabUrl?: () => Promise<string | null>;
  connect(): void;
  /** Fires when sign-in or sign-out happens outside this page. */
  subscribeAuth?(listener: () => void): () => void;
  onSignedOut?(): void | Promise<void>;
};

export const webClient: QuickAddClient = {
  origin: "",
  connectHref: "/api/auth/start",
  fetch(path, init) {
    return fetch(path, init);
  },
  connect() {
    const anchor = document.createElement("a");
    anchor.href = "/api/auth/start";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  },
};
