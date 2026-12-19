<div align="center">

<a href="https://lumina-music-seven.vercel.app/"><img src="./public/lumina-logo.png" alt="Open Lumina Music" width="88" /></a>

# LUMINA MUSIC

**A glass-style web player for streaming, local music and offline listening**

Search for songs, build a queue and open full-screen lyrics. Play Lumina Originals or import audio to use the 10-band equalizer, Sound Check and crossfade.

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

### Charlie Puth · Signed-in playback

**[Open Charlie Puth in Lumina](https://lumina-music-seven.vercel.app/artist/UCQ-ygxSFSlq-O2zGnXxELXQ)** and select **We Don't Talk Anymore (feat. Selena Gomez)** under **Top songs** to listen.

[![Charlie Puth’s artist page, We Don't Talk Anymore playing in Now Playing, Related and Playing Next](./docs/demo/charlie-puth.gif)](https://lumina-music-seven.vercel.app/artist/UCQ-ygxSFSlq-O2zGnXxELXQ)

*This silent 12-second preview shows highlights from a Google-signed-in session on the live site. The account sidebar is cropped out. You can also listen as a guest.*

### Try it yourself

1. Select an artist’s name in search results or the player. Choose **More** to read the biography, **Shuffle** to play songs in random order or **Mix** to start a station.
2. Select the mini-player cover to open **Now Playing**. Try **Related** or **Playing Next**. During the demo, **Attention** by Charlie Puth was next in the queue. Track availability and recommendations vary by region.
3. Open [Downloads](https://lumina-music-seven.vercel.app/downloads) and choose **Play all** to hear **Afterglow**, **Blue Hour** and **Daybreak**. Open **Audio effects** and compare **Flat** with **Bass Boost**.
4. Save a track with the download arrow. Once it appears under **On this device**, disconnect and choose **Play offline**. You can also use **Import audio** with a browser-supported file up to 100 MB.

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

### 2. Artist pages and streaming

[Charlie Puth’s artist page](./docs/screenshots/charlie-artist.jpg) shows a wide banner, monthly audience, biography and top songs. Open **Artist options** to play the full list or copy a link to the artist. **Subscribe** opens the artist’s channel on YouTube.

| We Don't Talk Anymore in Now Playing | Discover the next song in Related |
| --- | --- |
| ![Charlie Puth playing in Lumina](./docs/screenshots/charlie-player.webp) | ![Related music including Attention](./docs/screenshots/charlie-related.webp) |

[Listen on Lumina](https://lumina-music-seven.vercel.app/artist/UCQ-ygxSFSlq-O2zGnXxELXQ) · [See the earlier Blinding Lights demo](./docs/demo/online-streaming.gif)

### 3. Library and Google sign-in

| Likes, playlists and recent plays | Account, appearance and crossfade |
| --- | --- |
| ![Library in dark mode](./docs/screenshots/saved.webp) | ![One Google sign-in option in the account menu](./docs/screenshots/account.webp) |

Use Lumina as a guest or choose **Sign in with Google** in the account menu. Google supplies your name, email and profile photo. Lumina keeps likes, playlists and recent plays in this browser, separated by profile. Signing in on another device starts a separate library.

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
- **Personal library** — Like songs, create playlists and find recently played music in this browser.
- **Appearance** — Switch between light and dark themes and adjust glass transparency in account settings.
- **Motion** — The navigation highlight follows your selection. Pages, search filters, menus and playlist controls use the player's easing and springs. Turn on Reduce Motion in your device settings to skip sliding and scaling transitions.

## How the Site Works

| Audio source | Playback | Offline listening | EQ, Sound Check and crossfade |
| --- | --- | --- | --- |
| YouTube catalog | Embedded YouTube player | Online only | Unavailable |
| Lumina Originals | MP3 streaming from the site | After saving | Supported |
| Imported files | Browser storage | Immediately | Supported |

Downloads and imports use IndexedDB. They are shared across profiles in this browser and remain available after sign-out. Clearing site data or browser storage eviction can remove them. Keep a copy of your original files.

## Project Architecture

| Area | Implementation |
| --- | --- |
| [App Router](./src/app) | Next.js pages and route handlers for the public catalog, search, lyrics, streaming and sign-in |
| [Player](./src/context/AudioContext.tsx) | React playback state, queue, audio decks and Web Audio processing |
| [Library](./src/context/LibraryContext.tsx) | Profile-specific likes, playlists and recent plays in local storage |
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

### Checks and production build

```sh
npm run typecheck
npm run lint
npm run build
npm start
```

In another terminal, run the streaming check. When Google sign-in is configured, the second check verifies the requested scopes and callback URL without logging anyone in.

```sh
node scripts/check-stream.mjs http://localhost:3000
node scripts/check-sign-in.mjs http://localhost:3000
```

### Deploy on Vercel

Import the repository as a Next.js project. For Google sign-in, set the four environment variables in the project settings and register your own production callback URL. Deploy and open `/downloads` to test the built-in collection. Lumina Originals need no separate audio server.

---

## Author

**[Sagar Sengupta](https://github.com/Sagarsen2003)** · [Live website](https://lumina-music-seven.vercel.app/) · [Privacy](https://lumina-music-seven.vercel.app/privacy) · [Terms](https://lumina-music-seven.vercel.app/terms)
