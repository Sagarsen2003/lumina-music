<div align="center">

<a href="https://lumina-music-seven.vercel.app/"><img src="./public/lumina-logo.png" alt="Open Lumina Music" width="80" /></a>

# Lumina Music

### [▶ Open the live website](https://lumina-music-seven.vercel.app/)

[https://lumina-music-seven.vercel.app/](https://lumina-music-seven.vercel.app/)

Stream songs from YouTube, discover related artists, and take your own music offline.

[Try offline playback](https://lumina-music-seven.vercel.app/downloads)

[![Searching for Blinding Lights by The Weeknd, playing the song in Lumina and opening Related](./docs/demo/online-streaming.gif)](https://lumina-music-seven.vercel.app/)

*Blinding Lights · The Weeknd — silent preview captured on the live site while signed in with Google. Select the preview to open Lumina.*

</div>

## Stream Blinding Lights by The Weeknd

1. Open [Lumina Music](https://lumina-music-seven.vercel.app/) and search for `Blinding Lights The Weeknd`.
2. Under **YT Music**, select **Songs** and play **Blinding Lights** by **The Weeknd**. The recording in the demo is listed at 3:22.
3. Select the cover in the mini-player to expand **Now Playing**. Open **Related** to pick another song. In the live session, we played **Save Your Tears (Remix)** by **The Weeknd and Ariana Grande** next.

Catalog songs stream through YouTube’s embedded player and require an internet connection. Availability and recommendations can vary by region. For downloads, EQ and crossfade, try the collection below or import your own audio.

## Try offline playback and audio effects

[![Lumina Originals in the web player, with Now Playing, the equalizer and Up Next](./docs/demo/lumina-music-demo.gif)](https://lumina-music-seven.vercel.app/downloads)

You can try all three Lumina Originals as a guest.

1. Open [Downloads](https://lumina-music-seven.vercel.app/downloads) and choose **Play all** or **Shuffle** to hear *Afterglow*, *Blue Hour*, and *Daybreak*.
2. Open **Audio effects** and switch between **Flat** and **Bass Boost**. Adjust any of the ten bands or try loudness normalization. Song crossfade is in the account menu.
3. Click the download arrow beside a track. After it appears under **On this device**, disconnect, reopen the same page in the same browser, and choose **Play offline**.
4. Choose **Import audio** to add music from your device. Start with an MP3. The browser must support the file format, and each file can be up to 100 MB.

| Audio source | Playback | Offline playback | EQ, Sound Check and crossfade |
| --- | --- | --- | --- |
| Lumina Originals | Same-origin MP3 streams | After saving | Yes |
| Imported files | Local browser storage | Immediately | Yes |
| YouTube catalog on the live site | Embedded player | No | No |

Downloads and imported files are stored in IndexedDB on this device. Anyone using the same browser profile can access them, including after sign-out. Removing a download deletes the saved copy. Clearing site data or browser storage eviction can remove all offline music. Keep your original files.

## Explore the player

On [Home](https://lumina-music-seven.vercel.app/), select a cover in **Top Picks** to open a collection or start a song. The round play button starts playback directly. Swipe across the shelf on a phone or tablet. **Recently Played** appears once you have listening history.

[![Home with Top Picks and Speed Dial](./docs/screenshots/01-home-desktop.png)](https://lumina-music-seven.vercel.app/)

[See Home on mobile](./docs/screenshots/09-mobile-home.png). The Home screenshots use a guest session. Recommendations vary by listener and region.

Select the cover in the mini-player to open Now Playing. On phones, you can also swipe up on the mini-player. Drag the cover or top handle down, tap the chevron, or press Escape to return. The transition follows your device's reduced motion setting.

Use **Lyrics** or **Related** to open a panel alongside the controls. Select the same button again to return to the artwork. Synchronized lyrics are available for some catalog tracks.

[![Lumina Now Playing with artwork and playback controls](./docs/screenshots/02-now-playing.png)](https://lumina-music-seven.vercel.app/downloads)

<p align="center">
  <a href="https://lumina-music-seven.vercel.app/downloads"><img src="./docs/screenshots/10-mobile-expanded-player.png" height="355" alt="Daybreak playing in the phone layout" /></a>
  <a href="https://lumina-music-seven.vercel.app/downloads"><img src="./docs/screenshots/11-tablet-expanded-player.png" height="355" alt="Daybreak playing in the tablet layout" /></a>
</p>

[View the equalizer](./docs/screenshots/05-audio-eq-modal.png) · [See the queue](./docs/screenshots/04-queue-drawer-layered.png) · [Browse Downloads](./docs/screenshots/08-library-downloads.png)

## Connect a YouTube library

Open the account menu and choose **Sign in with Google & sync YouTube**. If you already use basic sign-in, choose **Connect YouTube library**. The optional read-only permission lets Lumina show YouTube likes, subscriptions and playlists. Google may show an unverified app warning. **Sign in with Google** remains available for profile-only access.

Home shows subscriptions and liked music when available. By default, Quick picks are generated by Lumina from recent plays, liked songs, playlist tracks and related music. Sync checks up to 250 subscriptions, 150 owned playlists and 200 liked videos, filtering likes for music. Likes and playlist edits made in Lumina stay local.

Google's public API does not return [watch history](https://developers.google.com/youtube/v3/docs/playlistItems/list) or the [personalized Home feed](https://developers.google.com/youtube/v3/docs/activities/list).

### Automatic YouTube Music history and Quick picks

1. [Download the optional desktop companion](https://lumina-music-seven.vercel.app/lumina-companion.zip) and extract it. The [extension source](./companion) is available for review.
2. In Chrome or Edge on a computer, open **Manage extensions**. Turn on **Developer mode**, choose **Load unpacked**, and select the extracted folder containing `manifest.json`. Keep the folder on your computer.
3. In the same browser profile, sign in to [YouTube Music](https://music.youtube.com/) and [Lumina](https://lumina-music-seven.vercel.app/) with the same account. Reload Lumina, open the account menu and choose **Enable automatic sync** once. Either Google sign-in button works for the companion.

The companion opens two temporary background tabs on pairing, on the next Google sign-in and when you return to Lumina after 15 minutes. **Refresh music** runs another check. It reads up to 36 recent tracks and 16 Quick picks from the displayed music pages. It sends only public video IDs, titles and artists to Lumina in this browser. It does not request Google cookies, credentials or access to general browsing history. Disconnect in the account menu to remove the pairing and the synced tracks.

A change to the YouTube avatar path pauses sync as a precaution. This check cannot confirm the account identity. Verify the selected YouTube profile before pairing. The results depend on the visible music page layout, language and available history. If the Quick picks shelf is missing, Lumina uses its own recommendations. This desktop extension does not run in mobile browsers or on iPad.

### Optional history file

For past plays, export YouTube and YouTube Music history in JSON from [Google Takeout](https://takeout.google.com/). Extract the archive and choose **Library > Import YouTube Music history**. Select **watch-history.json** (up to 50 MB). Lumina keeps the latest 36 entries across your local plays and recognized music in the export. The file is parsed in your browser. Reimport a newer export to update past plays.

## Run locally

Use Node.js 20.9 or a newer compatible version and npm.

```sh
git clone https://github.com/Sagarsen2003/lumina-music.git
cd lumina-music
npm ci
npm run dev
```

Open [localhost:3000/downloads](http://localhost:3000/downloads). Guest playback, imports and effects work without Google credentials. Test offline reopening with the production build on localhost or HTTPS.

```sh
npm run typecheck
npm run lint
npm run build
npm start
```

In another terminal, check response headers, byte ranges, full MP3 contents and unknown track rejection.

```sh
node scripts/check-stream.mjs http://localhost:3000
node scripts/check-stream.mjs https://lumina-music-seven.vercel.app
```

## Google sign-in

Enable YouTube Data API v3 for the Google Cloud project and create a web OAuth client. Add the exact callback URL for each environment, such as `http://localhost:3000/api/auth/callback/google` and `https://your-domain.example/api/auth/callback/google`. Basic sign-in requests `openid`, `email` and `profile`. Opting into library sync adds `https://www.googleapis.com/auth/youtube.readonly`. Review [Google’s verification requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) before offering public sync.

Copy `.env.local.example` to `.env.local` for development. Set the same keys in Vercel's environment settings using the production values.

| Variable | Value |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Web OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Web OAuth client secret |
| `NEXTAUTH_SECRET` | Private random secret for the deployment |
| `NEXTAUTH_URL` | Canonical site origin, including the scheme |

Keep secrets outside Git. To test sign-in, use the account menu, complete Google consent, and check that the account menu shows your signed-in profile on return.

## How the audio works

- [The collection](./src/lib/collection.ts) lists the bundled tracks. [The streaming endpoint](./src/app/api/stream/route.ts) resolves those IDs to same-origin assets under [public/audio](./public/audio). Vercel serves the MP3 bytes and range requests directly. The collection does not need a separate server or `STREAM_BACKEND_URL`.
- [The player](./src/context/AudioContext.tsx) routes two HTML audio elements through Web Audio for EQ, compression and crossfade. [Offline storage](./src/lib/offline-audio.ts) saves audio and metadata together. Imported audio stays on the device.
- [The service worker](./public/sw.js) caches the public Downloads page and its static dependencies. API responses, account pages and streamed music are excluded from that cache.

Built with Next.js, React, TypeScript and Tailwind CSS by [Sagar Sengupta](https://github.com/Sagarsen2003).

[Privacy](https://lumina-music-seven.vercel.app/privacy) · [Terms](https://lumina-music-seven.vercel.app/terms)
