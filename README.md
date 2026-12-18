<div align="center">

<a href="https://lumina-music-seven.vercel.app/"><img src="./public/lumina-logo.png" alt="Open Lumina Music" width="88" /></a>

# LUMINA MUSIC

**A glass-style web player for streaming, local music and offline listening**

Sign in with Google to carry your music library across devices, or listen as a guest. Search for songs, build a queue and open full-screen lyrics. Play Lumina Originals or import audio to use the 10-band equalizer, Sound Check and crossfade.

### [Live Demo — Launch Lumina Music](https://lumina-music-seven.vercel.app/)

[![Live Site](https://img.shields.io/badge/LIVE_DEMO-LUMINA-10B981?style=for-the-badge&logo=vercel&logoColor=white)](https://lumina-music-seven.vercel.app/)
[![Next.js](https://img.shields.io/badge/Next.js-16.4.6-060B14?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.0-060B14?style=for-the-badge&logo=react&logoColor=38BDF8)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-060B14?style=for-the-badge&logo=typescript&logoColor=38BDF8)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3.5-060B14?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8)](https://tailwindcss.com/)

Developed by **[Sagar Sengupta](https://github.com/Sagarsen2003)**

</div>

---

## Live Working Demo

**[https://lumina-music-seven.vercel.app/](https://lumina-music-seven.vercel.app/)** · [Open Downloads](https://lumina-music-seven.vercel.app/downloads) · [See the interface in motion](#the-interface-in-motion)

### [Play Lumina Originals](https://lumina-music-seven.vercel.app/originals)

Press **Play** to start **Afterglow** in the full-screen player. The album streams directly from Lumina with no sign-in, video or file picker. Open **Related** to see the other recordings or press **Next** to play **Blue Hour**.

| Afterglow in Now Playing | Choose another track in Related |
| --- | --- |
| [![Afterglow playing with full album artwork](./docs/screenshots/originals-player.jpg)](https://lumina-music-seven.vercel.app/originals) | [![Blue Hour and Daybreak in Related](./docs/screenshots/originals-related.jpg)](https://lumina-music-seven.vercel.app/originals) |

**Catalog availability** · You can [browse Charlie Puth’s songs](https://lumina-music-seven.vercel.app/artist/UCQ-ygxSFSlq-O2zGnXxELXQ). A catalog listing supplies artwork and metadata. Playback requires a matching recording on the [audio server](#direct-audio-server) or one already saved on this device. The public demo includes three Lumina Originals. Other titles show **Audio unavailable** when no recording is available.

### Try it yourself

1. Collapse the player to browse while you listen. Select the mini-player cover to return to **Now Playing**.
2. Open **Playing Next** to see the album queue. Try **Audio effects** and compare **Flat** with **Bass Boost**.
3. Open [Downloads](https://lumina-music-seven.vercel.app/downloads) to save an Original. Once it appears under **On this device**, disconnect and choose **Play offline**. **Import audio** also accepts browser-supported files up to 100 MB.

---

## Visual Showcase

### Full site tour

[![A guest tour of Lumina Music from Home and Explore to search, playback, the queue and Downloads](./docs/demo/lumina-tour.gif)](https://lumina-music-seven.vercel.app/)

### The interface in motion

Watch **Afterglow** keep playing while you open the Library, start a playlist, check account settings and bring up the queue. The mini-player stays in place until you expand Now Playing.

[![An 11-second preview of Lumina moving between Downloads, the Library, settings, the queue and Now Playing](./docs/demo/interface-motion.gif)](https://lumina-music-seven.vercel.app/downloads)

*This silent clip was recorded as a guest on a local production build. [Try it live](https://lumina-music-seven.vercel.app/downloads) by selecting **Play all** and opening **Library**.*

### 1. Home, Explore and Radio

[![Top Picks and Speed Dial on Home](./docs/screenshots/01-home-desktop.png)](https://lumina-music-seven.vercel.app/)

| Explore releases, moods and [charts](./docs/screenshots/06-explore-charts.png) | Browse Radio stations |
| --- | --- |
| ![Explore](./docs/screenshots/explore.webp) | ![Radio](./docs/screenshots/radio.webp) |

### 2. Artist pages and album artwork

[Charlie Puth’s artist page](./docs/screenshots/charlie-artist.jpg) shows a wide banner, monthly audience, biography and top songs. Open **Artist options** to play the full list or copy a link to the artist. **Subscribe** opens the artist’s channel on YouTube.

*[Earlier signed-in demo](./docs/demo/charlie-puth.gif) · These images show a previous version. The live demo does not include this recording.*

| We Don't Talk Anymore in Now Playing | Discover the next song in Related |
| --- | --- |
| ![Charlie Puth playing in Lumina](./docs/screenshots/charlie-player.webp) | ![Related music including Attention](./docs/screenshots/charlie-related.webp) |

[Browse on Lumina](https://lumina-music-seven.vercel.app/artist/UCQ-ygxSFSlq-O2zGnXxELXQ) · [See the earlier Blinding Lights demo](./docs/demo/online-streaming.gif)

### 3. Library and Google sign-in

| Likes, playlists and recent plays | Account, appearance and crossfade |
| --- | --- |
| ![Library in dark mode](./docs/screenshots/saved.webp) | ![One Google sign-in option in the account menu](./docs/screenshots/account.webp) |

Choose **Sign in with Google** in [Lumina](https://lumina-music-seven.vercel.app/). Your Google account has its own library. Lumina brings in your existing signed-in library from this browser on first sync. Guest activity stays separate.

| Synced with Supabase | Kept on this device |
| --- | --- |
| Playlists, track order and liked songs | Downloaded audio, imported files and their local entries |
| Recent songs, albums and playlists played in Lumina | Current queue, playback position and volume |
| Light or dark theme, glass transparency, EQ, normalization, autoplay and crossfade | Guest library and guest preferences |

**Try it on two devices.** Like a song, create a playlist and change the theme. Open the account menu and wait for **Library and settings synced**. Sign in on a second device with the same Google account and open Library. Changes sync after edits, on reconnect, when you return to the tab and once a minute while active. Select **Sync now** to refresh immediately.

Use **Clear history** in Library to remove recent plays across devices. Signing out leaves a local cache. On a shared computer, clear site data after signing out. [Read the privacy policy](https://lumina-music-seven.vercel.app/privacy).

[See the Library in light mode](./docs/screenshots/light.webp)

### 4. Downloads, equalizer and queue

[![Lumina Originals and saved music on this device](./docs/screenshots/08-library-downloads.png)](https://lumina-music-seven.vercel.app/downloads)

| Adjust the 10-band EQ | Review Playing Next |
| --- | --- |
| ![Bass Boost and Sound Check](./docs/screenshots/05-audio-eq-modal.png) | ![Playing Next with Lumina Originals](./docs/screenshots/04-queue-drawer-layered.png) |

[Watch the audio controls demo](./docs/demo/lumina-music-demo.gif) · [Try Lumina Originals](https://lumina-music-seven.vercel.app/downloads)

### 5. Phone and tablet layouts

<p align="center">
  <a href="https://lumina-music-seven.vercel.app/"><img src="./docs/screenshots/09-mobile-home.png" alt="Home on a phone" width="19%" /></a>
  <a href="https://lumina-music-seven.vercel.app/downloads"><img src="./docs/screenshots/phone-dock.webp" alt="Mini-player above mobile navigation" width="19%" /></a>
  <a href="https://lumina-music-seven.vercel.app/downloads"><img src="./docs/screenshots/10-mobile-expanded-player.png" alt="Expanded phone player" width="19%" /></a>
  <a href="https://lumina-music-seven.vercel.app/downloads"><img src="./docs/screenshots/11-tablet-expanded-player.png" alt="Expanded tablet player" width="29%" /></a>
</p>

Swipe up on the phone mini-player to expand it. Drag the artwork or top handle down to collapse it. The full site tour and responsive screenshots use guest sessions. The streaming and audio controls clips were captured while signed in, with the account sidebar cropped out.

---

## Key Features

- **Discovery** — Top Picks, Speed Dial, mood filters, Quick picks and mixes based on music you play in Lumina.
- **Playback** — [Full-screen artwork](./docs/screenshots/02-now-playing.png), a floating mini-player, shuffle, repeat, queue controls and time-synced lyrics where available.
- **Personal library** — Sync your playlists, likes, recent listening and preferences with your Google account.
- **Appearance** — Switch between light and dark themes and adjust glass transparency in account settings.
- **Motion** — The navigation highlight follows your selection. Pages, search filters, menus and playlist controls use the player's easing and springs. Turn on Reduce Motion in your device settings to skip sliding and scaling transitions.

## How the Site Works

| Audio source | Playback | Offline listening | EQ, Sound Check and crossfade |
| --- | --- | --- | --- |
| Catalog songs and albums | Matching recordings on the audio server | Previously saved recordings | Supported for playable audio |
| Lumina Originals | MP3 streaming from the site | After saving | Supported |
| Imported files | Browser storage | Immediately | Supported |

Downloads and imports use IndexedDB. They are shared across profiles in this browser and remain available after sign-out. Clearing site data or browser storage eviction can remove them. Keep a copy of your original files.

### Direct audio server

The [stream endpoint](./src/app/api/stream/route.ts) serves the bundled album with byte-range seeking. To add a recording for a catalog song, match its exact 11-character track ID (`videoId`). Each track in an album resolves independently.

- **Bundled MP3s** — Place `<videoId>.mp3` in `public/audio/` before building. Files committed to this public repository will be publicly accessible.
- **HTTPS storage** — Set `AUDIO_ORIGIN_URL` to a trusted base URL such as `https://media.example.com/tracks`. Lumina requests `<base>/<videoId>.mp3`.
- **Existing service** — Alternatively set `STREAM_BACKEND_URL` to a service base URL. Lumina requests `<base>/api/stream?videoId=<videoId>`.

Use an origin that responds directly to GET, HEAD and byte ranges with an audio content type. Redirects are rejected. If required, set `AUDIO_ORIGIN_TOKEN` as a server-only bearer token. Use `.env.local` locally or Vercel environment variables in production, then redeploy. Keep credentials out of Git.

Only serve recordings you have permission to distribute publicly. Anyone can request audio through Lumina, even when the upstream uses a token. The server does not extract audio from YouTube or embed a hidden video player. See [YouTube’s developer policies](https://developers.google.com/youtube/terms/developer-policies).

## Project Architecture

| Area | Implementation |
| --- | --- |
| [App Router](./src/app) | Next.js pages and route handlers for the public catalog, search, lyrics, streaming and sign-in |
| [Player](./src/context/AudioContext.tsx) | React playback state, queue, audio decks and Web Audio processing |
| [Library](./src/context/LibraryContext.tsx) | Per-account browser cache and [Supabase sync](./src/lib/library-sync.ts) |
| [Offline storage](./src/lib/offline-audio.ts) | IndexedDB for saved audio and metadata |
| [Service worker](./public/sw.js) | Caches the public Downloads page and its static assets for offline reopening |
| [Google sign-in](./src/lib/auth.ts) | NextAuth sessions with `openid email profile` scopes |
| [Bundled music](./src/lib/collection.ts) | Lumina Originals served from [public/audio](./public/audio) with byte-range seeking |

---

## Getting Started

### Prerequisites

Use Node.js 20.9 or newer and npm. Guest playback works without Google credentials.

### Run locally

```sh
git clone https://github.com/Sagarsen2003/lumina-music.git
cd lumina-music
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000/) or go straight to [Downloads](http://localhost:3000/downloads). Test offline reopening with a production build on localhost or HTTPS.

### Optional Google sign-in

Create a Google OAuth web application client and register the exact callback address for each environment.

| Environment | Authorized redirect URI |
| --- | --- |
| Local | `http://localhost:3000/api/auth/callback/google` |
| Live | `https://lumina-music-seven.vercel.app/api/auth/callback/google` |

Copy [the environment template](./.env.local.example) to `.env.local`. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET` and `NEXTAUTH_URL`. Use a random session secret and the base URL of your deployment. Keep credentials out of Git.

### Supabase library sync

Google sign-in stays with NextAuth. No second Google login or YouTube account permissions are needed. For a separate deployment, use a fresh Supabase project and keep all three sync variables on the server.

1. Run [the schema](./supabase/migrations/20261216000100_lumina_sync.sql) and then [the owner policies](./supabase/migrations/20261216000200_enforce_library_owner.sql) in the Supabase SQL Editor. Keep the `lumina_private` schema outside the exposed Data API schemas. Row-level security restricts library access to the owner identified by the server.
2. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from your project. Generate a unique 32-byte random secret with `openssl rand -hex 32` and set it as `LUMINA_SYNC_SECRET`. Keep it separate from the NextAuth secret. Never use a `NEXT_PUBLIC_` prefix.
3. With those values in `.env.local`, print **only the digest** on Node 20.12 or newer.

```sh
node --env-file=.env.local -e "console.log(require('node:crypto').createHash('sha256').update(process.env.LUMINA_SYNC_SECRET).digest('hex'))"
```

4. Replace the placeholder below with the 64-character digest and run the statement in the SQL Editor. Restart the app or redeploy after configuring the server variables.

```sql
insert into lumina_private.config (secret_sha256) values ('<digest>')
on conflict (singleton) do update set secret_sha256 = excluded.secret_sha256;
```

The [sync route](./src/app/api/library/route.ts) derives the owner from the signed Google subject. The database verifies the server secret and rejects stale revisions. Lumina compares the last confirmed snapshot against both devices' edits to merge changes. Deletions win over edits to an existing item. Simultaneous changes to the same setting use the last successful update.

Uploads are limited to 2 MiB per library. The browser keeps up to 25 recent tracks and 36 listening activities. Without Supabase configuration, signed-in changes remain in the browser and the account menu reports paused sync. Clearing site data removes local changes that haven't synced yet.

### Checks and production build

On Node.js 22.18 or newer, run `node --test scripts/check-library.mjs` for the library merge tests.

```sh
npm run typecheck
npm run lint
npm run build
npm start
```

In another terminal, check streaming and Explore. The Explore check visits New releases, Charts, Podcasts and every mood and genre in the current catalog. It also verifies that current and older podcast links return episodes. With Google sign-in configured, the last check verifies the requested scopes and callback URL without logging anyone in.

```sh
node scripts/check-stream.mjs http://localhost:3000
node scripts/check-explore.mjs http://localhost:3000
node scripts/check-sign-in.mjs http://localhost:3000
```

### Deploy on Vercel

Import the repository as a Next.js project. For Google sign-in, set the four environment variables in the project settings and register your own production callback URL. Add the three Supabase variables above for cross-device sync. Deploy and open `/originals` to test the built-in collection. Lumina Originals need no separate audio server.

---

## Author

**[Sagar Sengupta](https://github.com/Sagarsen2003)** · [Live website](https://lumina-music-seven.vercel.app/) · [Privacy](https://lumina-music-seven.vercel.app/privacy) · [Terms](https://lumina-music-seven.vercel.app/terms)
