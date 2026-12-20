# YT Playlist Quick Add

YT Playlist Quick Add adds one YouTube video to several playlists that already exist on your YouTube channel. Paste a link, filter the playlist list, select as many as you need, and add the video in one step.

It works in a phone browser and on a desktop browser. On an iPhone you can paste from the share sheet, filter by name, and tap through the list. On Windows, press `/` to jump to the filter.

## Run it locally

```bash
npm install
npm run dev
```

Open the app at `http://127.0.0.1:4317`.

Until a Google OAuth client is configured, the app loads sample playlists and the add button only rehearses the flow. It does not change a YouTube account in that mode.

## Load it in Edge

The side panel is an unpacked extension. It uses the same screen as the website. Build it from the repo root:

```bash
npm install
npm run extension:build
```

1. Open `edge://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and select the `extension/dist` folder. That folder contains `manifest.json` after the build.
4. Pin **YT Playlist Quick Add** if Edge hid the toolbar button. Click the button to open the side panel.

Chrome uses the same build. Open `chrome://extensions`, turn on Developer mode, and load `extension/dist`.

After you change the extension, run `npm run extension:build` again, then choose **Reload** on its card in `edge://extensions`. Close the side panel and open it again so the browser runs the new build.

**Connect YouTube** in the panel opens a normal browser tab for Google sign-in. When Edge asks for the clipboard permission, allow it. Paste stays blocked if that prompt is dismissed. After this change Edge also asks for the tabs permission, so **Current tab URL** can read the current tab’s address. Sign-in, the clipboard, and the split Paste control are described in [extension/README.md](extension/README.md).

## Connect your YouTube account

Playlist edits use the YouTube Data API on behalf of the Google account you sign in with.

1. In [Google Cloud Console](https://console.cloud.google.com/), create or choose a project and enable **YouTube Data API v3**.
2. Configure the OAuth consent screen. While the app is in **Testing**, add the Google account that owns the playlists as a test user. YouTube does not offer a playlist-only permission, so the consent screen asks to manage the YouTube account. The app uses that access to list your playlists and insert one video into the ones you select.
3. Create an OAuth client of type **Web application**.
4. Add the redirect URI shown in the app (`http://127.0.0.1:4317/api/auth/callback` locally, and the equivalent `/api/auth/callback` URL on the hosted app).
5. Provide `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the app. Locally, put them in `.env.local`. On the hosted app, add them in Cursor's secret form. Do not commit them.

Refresh the app and choose **Connect YouTube**. Pick the Google account that owns the playlists.

Watch Later and Liked videos are not editable through the API, and they usually do not appear in the list.

Each playlist insert spends YouTube quota (about 50 units). The app sends at most 20 playlists per click.

## Scripts

```bash
npm test
npm run lint
npm run build
npm run extension:build
```
