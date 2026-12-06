export type FanoutClient = {
  /** Empty uses this page's origin. The extension passes the backend origin. */
  origin: string;
  /** When set, Connect YouTube is a normal link. The extension opens a tab instead. */
  connectHref?: string;
  fetch(path: string, init?: RequestInit): Promise<Response>;
  connect(): void;
  /** Fires when sign-in or sign-out happens outside this page. */
  subscribeAuth?(listener: () => void): () => void;
  onSignedOut?(): void | Promise<void>;
};

export const webClient: FanoutClient = {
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
