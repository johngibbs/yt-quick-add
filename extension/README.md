# Edge sidebar

This folder is the Edge (and Chrome) side panel for YT Playlist Quick Add. The panel is a page inside the extension. It uses the same playlist screen as the website. It does not embed the website.

## Load it in Edge

1. From the repo root, install dependencies and build the panel:

   ```bash
   npm install
   npm run extension:build
   ```

2. Open `edge://extensions`.
3. Turn on **Developer mode**.
4. Choose **Load unpacked** and select the `extension/dist` folder (the folder that contains `manifest.json` after the build).
5. Pin **YT Playlist Quick Add** if Edge hid the toolbar button. Click it to open the side panel.

The panel talks to `https://yt-quick-add.apps.grok.bot`. To use a local server instead, change `APP_ORIGIN` in `extension/src/config.ts` to `http://127.0.0.1:4317`, rebuild, and reload the extension on `edge://extensions`. The local server has to be this version of the app, because the panel authenticates with a header the server understands.

## Sign in

**Connect YouTube** opens a normal browser tab on this app. Google sign-in finishes in that tab, and the app stores the YouTube session in the `fanout_session` cookie, the same way the website does.

The panel cannot see that cookie by itself (it is `HttpOnly` and `SameSite=Lax`, and the panel is a different origin). The extension reads the cookie and sends it back to this app’s API as `Authorization: Bearer`. The YouTube client secret stays on the server. When the cookie appears, the panel loads the same signed-in playlist screen. Signing out of either the panel or the website clears that cookie.

Playlist titles, “already in” checks, and recent-use order are saved in the panel’s own storage, the same way the website saves them for its own tab.
