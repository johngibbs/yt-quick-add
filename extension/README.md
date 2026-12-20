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

Accept the clipboard permission if Edge asks when you reload. Paste reads the clipboard inside the side panel. Edge does not show the page clipboard prompt there, so the button stays blocked until `clipboardRead` is granted. Dismissing that prompt leaves Paste blocked, and a later reload does not grant it. Close the side panel and open it again after the reload so it runs the new build.

**Paste** in the side panel is a split control. The main click still pastes from the clipboard. The menu item **Current tab URL** fills Video link with the current tab’s address. Edge asks for the `tabs` permission so the panel can see that address. A non-YouTube tab URL uses the same warning as a pasted non-YouTube link. If the address cannot be read, the field stays as it is and the panel says so.

The panel talks to `https://yt-quick-add.apps.grok.bot` and sends `quickadd_session` with those requests. Its host permission is only that site, so it cannot read cookies on localhost. The website itself still runs at `http://127.0.0.1:4317`.

## Sign in

**Connect YouTube** opens a normal browser tab on this app. Google sign-in finishes in that tab, and the app stores the YouTube session in the `quickadd_session` cookie, the same way the website does.

The panel sends that cookie with its requests to the app. The cookie is `HttpOnly`, so page script cannot read it; the extension can, and it also sends the value as `Authorization: Bearer` for playlist changes. The YouTube client secret stays on the server. When the cookie is present, the panel loads the same signed-in playlist screen. Signing out of either the panel or the website clears that cookie.

Playlist titles, “already in” checks, and recent-use order are saved in the panel’s own storage, the same way the website saves them for its own tab.
