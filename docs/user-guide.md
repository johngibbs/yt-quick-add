# YT Playlist Quick Add — user guide

Handoff for the next agent. This describes how the app is meant to work. Fold it into `README.md` or keep it as its own document. Preserve the behavior below unless the user asks to change it.

The live app is [https://yt-quick-add.apps.grok.bot](https://yt-quick-add.apps.grok.bot). The source repository on GitHub is `johngibbs/yt-quick-add`. Origin `johngibbs/johngibbs-yt-quick-add` is an inbound mirror of that GitHub repository.

## What it does

YT Playlist Quick Add puts one YouTube video into several playlists that already exist on the signed-in channel. It does not create playlists. Watch Later and Liked videos are not editable through the YouTube API, and they do not appear in the list.

Without Google OAuth credentials the app loads sample playlists and the add button only rehearses the flow. It does not change a YouTube account in that mode.

## Workflow

1. Connect the Google account that owns the playlists. The consent screen asks to manage the YouTube account because YouTube has no playlist-only permission. The app uses that access to list playlists and insert one video into the ones you select.
2. Paste a YouTube link or video id. The app looks up the title, channel, and thumbnail. A share-sheet link works. On a desktop keyboard, press `/` to jump to the name filter. In the Edge side panel, **Paste** is a split control: the main click pastes from the clipboard, and the menu item **Current tab URL** fills Video link with the current tab’s address. If that address is not a YouTube link, the usual warning for a non-YouTube link shows. If the tab address cannot be read, the field stays as it is and the panel says so. The website cannot see the current tab, so it keeps Paste.
3. Narrow the list with the name filter and the chips (All, Public, Unlisted, Private, Modified, Duplicates). The name filter is a regular expression. The help button on the field lists example patterns and inserts the one you choose. The filter ignores case and accents. `jazz|cooking` matches a title that contains either word. `^late` matches only titles that start with “late”. A space is part of the pattern, so `jazz | cooking` looks for “jazz ” or “ cooking”, not “jazz” or “cooking”. An empty side, as in `jazz|`, matches every title. An invalid pattern matches nothing, and the field explains what is wrong. Characters that mean something in a regular expression, such as `.`, `*`, `(`, and `?`, have to be written as `\.`, `\*`, `\(`, and `\?` when they should be plain text.
4. Playlists that already contain this video are checked, labeled **Already in**, and kept at the top. That comes from video ids saved on this device, not from a fresh YouTube lookup on every paste.
5. Check any other playlists that should receive the video. **Clear selection** removes those extra checks. It leaves **Already in** playlists checked. Uncheck an **Already in** row yourself when this video should stay out of that playlist.
6. Press **Add to N playlists**. The app sends at most 20 playlists per click, because each insert spends YouTube quota (about 50 units). Add the rest in another click. Each result is marked added, already present, or failed.
7. A successful add does three things on this device: the playlist becomes **Recent**, its saved video count goes up by one, and the video is recorded as already in that playlist. The next paste of the same video pins it at the top.

The pasted link and the current checks are kept in the tab, so a reconnect does not wipe the form.

## How the list is ordered

Three groups, top to bottom:

1. **Already in**, for playlists you have not unchecked. Ordered by most recent use, then A–Z.
2. **Other checked playlists.** Same order: most recent use, then A–Z.
3. **Everything else that matches** the name filter and privacy chip, in whatever sort is selected.

The first two groups stay on screen even when the name filter would hide them. Their order does not follow the sort menu. The sort menu orders only the third group.

Each row shows when the playlist was created, next to its privacy and video count. A list saved before creation dates were kept has no date until the next **Refresh playlist list**. Each row also has an **Open on YouTube** link that opens that playlist in a new browser tab (`https://www.youtube.com/playlist?list=…`). The same link is on each copy in the Duplicates view. In the sample playlist mode the id is not a real YouTube playlist, so the page YouTube opens will not be one of your lists.

**Duplicates** does not use this order. It shows only titles that appear at least twice, after trimming the ends. Capitalization still counts, so “Jazz” and “jazz” stay apart. Groups are A–Z. Inside a group the playlists run from oldest to newest, and the sort menu does not apply.

## Merge duplicate playlists

**Merge** sits on the right of a duplicate group. It is unavailable until every playlist in the group has a creation date.

Each playlist in the group has a choice for which one stays. The oldest is selected until you choose another. The other playlists are appended in creation order, and the videos inside a playlist keep their current order. A video already on the playlist you are keeping is skipped. Choosing the playlist that already has the most videos copies fewer videos and spends less of the daily quota. When every video from another playlist has been copied, or skipped because YouTube will not accept it, that playlist is deleted. Private videos, deleted videos, and videos removed for a Terms of Service violation are skipped. YouTube refuses to copy them and reports a precondition failure. A video YouTube rejects for any other reason stays uncopied, that playlist stays, and the merge continues with the remaining playlists. The note names the video and YouTube’s reason. If the daily quota or the playlist size limit runs out, the merge stops and does not delete a playlist whose videos are not all copied.

The note stays under **Saved on this device**, titled **Merge duplicate playlists:** and the shared playlist name. When a message is about one copy in the group, the body includes that copy’s creation date. Only one merge runs at a time. A refresh that fails, including when the daily quota is used up, uses the same place, titled **Refresh playlist list**, and the playlists already on screen stay listed. **Try again** repeats the refresh.

The confirm step names the playlist that stays, by its creation date, and says how many videos will be copied and how many are already on it when those video lists are saved on this device. It also says when the playlists do not share a privacy setting. Privacy stays with the playlist you keep, so a private playlist merged into a public one puts those videos on the public playlist.

Each copied video spends YouTube quota (about 50 units). The app sends a few videos at a time. In the sample playlist mode, **Merge** only rehearses the flow and does not change a YouTube account.

## Recent menu

The menu sits to the right of **Clear selection**. Its button shows the short name of the current sort: **A–Z**, **Z–A**, **Recent**, or **Recent, A–Z**. The choice is saved on this device and the default is **Recent**.

| Menu item | What it does |
| --- | --- |
| Name, A–Z | One alphabetical list. |
| Name, Z–A | One reverse alphabetical list. |
| Recent on top | Playlists you have added to, newest first. The rest follow A–Z. Two playlists used at the same time are A–Z. |
| Recent on top, A–Z | Playlists you have added to, as a group sorted A–Z, then the rest A–Z. |
| Clear recent labels | Forgets last-used times on this device. Checks stay as they are. |

**Recent** is recorded only when an add succeeds. Selecting a playlist, or finding that the video was already in it, does not update the time. The times live in this browser only. They are not part of the YouTube account and they do not follow you to another device.

A playlist with a saved time shows a **Recent** label. If it is not checked, the row gets a quiet tint, lighter than the checked-row tint, in both light and dark mode. A checked row keeps the stronger tint.

**Clear recent labels** removes the times, the **Recent** labels, and those quiet tints. It does not uncheck anything and it does not change the sort you picked.

## Refresh menu

Playlist titles, privacy, and video counts are saved on this device, along with the video ids inside each playlist. Opening the app uses that copy when it still belongs to the same channel, so YouTube is not read again on every visit. The line under the toolbar says when that copy was saved.

The **Refresh** menu is to the right of the sort menu. It is unavailable while a refresh is already running.

| Menu item | What it does |
| --- | --- |
| Refresh playlist list | Downloads titles, privacy, creation dates, and video counts again. It does not re-read the video ids inside each playlist. |
| Refresh changed playlists | Re-reads video ids only for playlists whose count changed, then accepts the new counts. Disabled until you are signed in and at least one count differs. |
| Refresh all video IDs | Downloads the playlist list again, then reads every playlist’s video ids from YouTube and accepts the new counts. This is the heavy option. |

When **Refresh playlist list** finds a count that differs from the count saved on this device, that row shows the old count struck through and the new count in green, and it grows its own **Refresh** button. That button re-reads that one playlist, including its video ids, and clears the difference.

Counts this app itself just increased do not show as differences. A successful add updates both the displayed count and the saved baseline. A later list refresh still highlights changes that happened on YouTube or somewhere else.

The first time video ids are missing, the app fills them in on its own. If YouTube rate-limits that read, it pauses for a minute and keeps whatever it already saved. A quota error stops the run. Saved ids stay saved.

The playlist list stops after 5,000 playlists. When YouTube still has more, the app says the list is incomplete.
