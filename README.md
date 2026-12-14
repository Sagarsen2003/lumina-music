<div align="center">

<img src="./public/lumina-logo.png" alt="Lumina Music" width="80" />

# Lumina Music

**[Open the live player](https://lumina-music-seven.vercel.app/) · [Try downloads and audio effects](https://lumina-music-seven.vercel.app/downloads)**

Browse music, build a queue, and take your own tracks offline.

[![Lumina Music demo showing playback, the equalizer and offline downloads](./docs/demo/lumina-music-demo.gif)](https://lumina-music-seven.vercel.app/downloads)

</div>

## Try it without an account

1. Open [Downloads](https://lumina-music-seven.vercel.app/downloads) and choose **Play all** to hear *Afterglow*, *Blue Hour*, and *Daybreak*.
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

Select the cover to open Now Playing. On phones, you can also swipe up on the mini-player. Drag the cover or top handle down, tap the chevron, or press Escape to return. The transition follows your device's reduced motion setting.

Use **Lyrics** or **Related** to open a panel alongside the controls. Select the same button again to return to the artwork. Synchronized lyrics are available for some catalog tracks.

[![Lumina Now Playing with artwork and playback controls](./docs/screenshots/02-now-playing.png)](https://lumina-music-seven.vercel.app/downloads)

Switch between light and dark mode, search the catalog, like songs, create playlists, and reorder the queue. Google sign-in uses your basic profile. To request optional read-only sync, open the account menu and choose **Connect YouTube library**. Google may show an unverified app warning for this permission. You can leave sync disconnected. Catalog availability depends on the provider and your region.

[![Lumina Music home screen](./docs/screenshots/01-home-desktop.png)](https://lumina-music-seven.vercel.app/)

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

Enable YouTube Data API v3 for the Google Cloud project and create a web OAuth client. Add the exact callback URL for each environment, such as `http://localhost:3000/api/auth/callback/google` and `https://your-domain.example/api/auth/callback/google`. Basic sign-in requests `openid`, `email` and `profile`. Connecting the library separately adds `https://www.googleapis.com/auth/youtube.readonly`. Review [Google’s verification requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) before offering public sync.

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
