<div align="center">

<img src="./public/lumina-logo.png" alt="Lumina Music Logo" width="88" />

# LUMINA MUSIC

**Spatial YouTube Music Web Player with Apple Liquid Glass UI, Google OAuth Library Sync, Synced Lyrics, 10-Band Web Audio EQ & Offline Caching**

Built with a **GPU-Composited Liquid Glass 27** design system, dynamic `node-vibrant` ambient color meshes, dual-deck gapless crossfade, resilient multi-tier audio streaming, and per-account YouTube Music history & playlist sync.

### [Live Demo — Launch LUMINA MUSIC](https://lumina-music-seven.vercel.app/)

[![Live Site](https://img.shields.io/badge/LIVE_DEMO-lumina--music-10B981?style=for-the-badge&logo=vercel&logoColor=white)](https://lumina-music-seven.vercel.app/)
[![Next.js](https://img.shields.io/badge/Next.js-16.4.6-060B14?style=for-the-badge&logo=nextdotjs&logoColor=38BDF8)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.0-060B14?style=for-the-badge&logo=react&logoColor=38BDF8)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-060B14?style=for-the-badge&logo=typescript&logoColor=38BDF8)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3.5-060B14?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8)](https://tailwindcss.com/)
[![Framer Motion](https://img.shields.io/badge/Framer_Motion-14.14.0-060B14?style=for-the-badge&logo=framer&logoColor=38BDF8)](https://motion.dev/)

Developed by **[Sagar Sengupta](https://github.com/Sagarsen2003)**

</div>

---

## Live Working Demo

> **Live Website:** https://lumina-music-seven.vercel.app/  
> Interactive walkthrough captured live from the current Vercel production deployment — showcasing the **Home Feed & Pinned Speed Dial**, dynamic artwork-driven **Liquid Glass** color mesh, **Expanded Spatial Player** with **Time-Synced Lyrics**, layered **Up Next Queue Drawer**, **Audio Engine & 10-Band Equalizer**, **Explore Charts & Moods**, **Instant Search**, and **Library & Offline Downloads**.

<div align="center">
  <img src="./docs/demo/lumina-music-demo.gif" alt="Lumina Music — Current Live Interactive Walkthrough Demo" width="100%" />
</div>

---

## Visual Showcase

### 1. Home Feed, Pinned Speed Dial & Floating Capsule Player
![Desktop Home Feed and Floating Capsule Player](./docs/screenshots/01-home-desktop.png)

### 2. Expanded Spatial Player & Live Color-Matched Ambient Glow
![Expanded Spatial Player with Synced Lyrics](./docs/screenshots/02-expanded-player-lyrics.png)

### 3. Time-Synced Lyrics & Layered Up Next Queue Drawer
<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/03-lyrics-sync-scroll.png" alt="Time-Synced Lyrics Auto-Scrolling View" />
    </td>
    <td width="50%">
      <img src="./docs/screenshots/04-queue-drawer-layered.png" alt="Playing Next Queue Drawer Layered Over Expanded Player" />
    </td>
  </tr>
</table>

### 4. Explore Charts & Moods + Instant Multi-Entity Search
<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/06-explore-charts.png" alt="Explore New Releases, Charts, and Moods and Genres" />
    </td>
    <td width="50%">
      <img src="./docs/screenshots/07-search-results.png" alt="Instant Search Top Result, Songs, Albums, and Artists" />
    </td>
  </tr>
</table>

### 5. 10-Band Audio Engine EQ & Library Overview
<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/05-audio-eq-modal.png" alt="10-Band Web Audio Equalizer and Loudness Normalization Modal" />
    </td>
    <td width="50%">
      <img src="./docs/screenshots/08-library-downloads.png" alt="Library, Liked Songs, Offline Downloads, and Recently Played" />
    </td>
  </tr>
</table>

### 6. Mobile Responsive Experience (`390×844` — Zero Horizontal Overflow)
<table>
  <tr>
    <td width="50%">
      <img src="./docs/screenshots/09-mobile-home.png" alt="Mobile Home Feed, Speed Dial, Mini Capsule Player, and Tab Bar" />
    </td>
    <td width="50%">
      <img src="./docs/screenshots/10-mobile-expanded-player.png" alt="Mobile Expanded Player with Marquee Fade and Segmented Tabs" />
    </td>
  </tr>
</table>

<details>
<summary><strong>View Full-Size Smartphone Captures (390×844)</strong></summary>
<br />
<div align="center">
  <img src="./docs/screenshots/09-mobile-home.png" alt="Mobile Home Feed Capture" width="340" />
  &nbsp;&nbsp;&nbsp;
  <img src="./docs/screenshots/10-mobile-expanded-player.png" alt="Mobile Expanded Player Capture" width="340" />
</div>
</details>

---

## Key Features

- **120fps GPU-Composited Liquid Glass 27 Interface**
  - Frosted translucent glass surfaces (`LiquidGlass.tsx`), specular highlights, adjustable glass opacity preferences (`glass-settings.ts`), and an adaptive ambient background (`AmbientMesh.tsx`) powered by `node-vibrant` color extraction (`/api/colors`).
  - Smooth spring physics (`motion.ts`) wrapped in Framer Motion `<MotionConfig reducedMotion="user">` with marquee overflow text fading (`MarqueeText`) and layered `Escape` keyboard navigation across Expanded Player, Queue Drawer, and Equalizer modals.
- **Dual-Deck Spatial Audio Engine, 10-Band EQ & Crossfade**
  - Dual-deck playback with configurable song crossfade (`1s–12s`), pre-end next-track stream prefetching (`/api/stream/prefetch`), **10-Band Web Audio Equalizer** (`32 Hz` to `16 kHz`) with presets (`Flat`, `Bass Boost`, `Vocal Clarity`, `Spatial Air`, `Electronic`, `Late Night`, `Acoustic`), and `DynamicsCompressorNode` Sound Check loudness normalization (`audio-eq.ts`).
  - Automatic YouTube IFrame player fallback (`yt-iframe-player.ts`) keeps music playing cleanly even when upstream datacenter audio extraction is restricted.
- **Time-Synced Lyrics & Virtualized Catalog Exploration**
  - Synced timestamped lyrics with automatic active-line highlight and smooth scrolling powered by `/api/lyrics` (`lrclib.net` + YouTube caption fallbacks).
  - Full discovery suite spanning **Home & 3-Page Pinned Speed Dial**, **Mood Filters** (`Energize`, `Relax`, `Workout`, `Focus`, `Commute`, `Feel Good`, `Sad`), **Explore** (`New Releases`, `Charts`, `Moods & Genres`, `Podcasts`), **Instant Search**, **Artist & Album Detail Pages**, **Continuous Smart Radio**, and virtualized playlists via `@tanstack/react-virtual`.
- **Google OAuth Library Sync & Per-Account Isolation**
  - Standard `next-auth` Google OAuth (`openid`, `email`, `profile`, `youtube.readonly`) with automatic token refresh (`src/lib/auth.ts`, `src/lib/server/youtube-oauth.ts`), privacy/terms routes (`/privacy`, `/terms`), and safe `HTTP 401` expiry handling without wiping cached libraries.
  - Guest mode and signed-in accounts keep **Liked Songs**, custom playlists (with inline create/rename/delete), **Speed Dial** pins, and **Recently Played** cleanly scoped in local/IndexedDB storage (`idb` offline caching in `offline-audio.ts`).
- **Decoupled & Proxy-Hardened Streaming Architecture**
  - `/api/stream` supports byte-range streaming through an optional persistent `STREAM_BACKEND_URL` (Node + Python `yt-dlp` worker pool with `PROXY_URL`), or serverless fallback racing Piped/Invidious mirrors (`PIPED_INSTANCE_URLS`, `INVIDIOUS_INSTANCE_URLS`) alongside `youtubei.js`.
- **Cross-Device Responsive Layout**
  - Audited across Desktop (`1280×800`, `1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) with `0px` horizontal overflow and touch-friendly adaptive navigation (`Sidebar.tsx` + `MobileTabBar.tsx`).

---

## Project Architecture

```text
lumina-music/
├── docs/
│   ├── demo/
│   │   └── lumina-music-demo.gif            # Live animated walkthrough demo (960x600)
│   └── screenshots/                         # Desktop & Mobile production UI captures
├── public/
│   └── lumina-logo.png                      # Lumina Music brand emblem
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── album/[id]/route.ts          # Album metadata & tracklist endpoint
│   │   │   ├── artist/[id]/route.ts         # Artist discography & top songs endpoint
│   │   │   ├── auth/[...nextauth]/route.ts  # NextAuth Google OAuth handler
│   │   │   ├── auth/status/route.ts         # OAuth configuration status check
│   │   │   ├── collection/route.ts          # Playlist & collection resolver
│   │   │   ├── colors/route.ts              # Artwork vibrant palette extractor
│   │   │   ├── explore/route.ts             # Charts, moods, genres & new releases
│   │   │   ├── home/route.ts                # Home feed & mood shelf sections
│   │   │   ├── lyrics/route.ts              # Time-synced & plain lyrics endpoint
│   │   │   ├── radio/route.ts               # Continuous track radio generator
│   │   │   ├── search/route.ts              # Multi-entity catalog search
│   │   │   ├── stream/route.ts              # Range-capable audio stream proxy
│   │   │   ├── stream/prefetch/route.ts     # Next-track stream warm-up endpoint
│   │   │   └── sync/                        # Google OAuth liked, playlists, mutate & subscribe APIs
│   │   ├── privacy/page.tsx                 # Privacy Policy route
│   │   ├── terms/page.tsx                   # Terms of Service route
│   │   ├── error.tsx                        # Route error boundary
│   │   ├── global-error.tsx                 # Root error boundary
│   │   ├── globals.css                      # Liquid Glass tokens & responsive utilities
│   │   ├── layout.tsx                       # Root metadata & font configuration
│   │   └── page.tsx                         # App entry page
│   ├── components/
│   │   ├── ui/LiquidGlass.tsx               # Reusable glass cards, pills & MarqueeText
│   │   ├── AmbientMesh.tsx                  # Dynamic GPU-composited color mesh
│   │   ├── AuthControls.tsx                 # Google Sign-In, Account & glass controls
│   │   ├── CapsulePlayer.tsx                # Floating bottom Capsule Player bar
│   │   ├── EqModal.tsx                      # Audio Engine & 10-Band EQ modal
│   │   ├── ExpandedPlayer.tsx               # Spatial Expanded Player, Lyrics & Related
│   │   ├── ExploreView.tsx                  # Explore, Charts & Moods browser
│   │   ├── HomeView.tsx                     # Home feed, mood chips & Speed Dial
│   │   ├── LibraryView.tsx                  # Liked Songs, Offline Downloads & Playlists
│   │   ├── MusicApp.tsx                     # Root client shell & view orchestrator
│   │   ├── QueueDrawer.tsx                  # Reorderable Up Next Queue drawer
│   │   ├── SearchView.tsx                   # Instant search UI
│   │   └── Sidebar.tsx                      # Desktop navigation & pinned playlists
│   ├── context/
│   │   ├── AudioContext.tsx                 # Dual-deck playback, crossfade & fallback state
│   │   ├── LibraryContext.tsx               # Liked tracks, local playlists, sync & pins
│   │   ├── NavigationContext.tsx            # Active tab & detail view history
│   │   └── OfflineContext.tsx               # IndexedDB offline track downloads
│   └── lib/
│       ├── server/
│       │   ├── stream-extractor.ts          # Direct stream extraction & mirror racing
│       │   ├── stream-proxy.ts              # Same-origin proxy & range forwarding
│       │   ├── youtube-oauth.ts             # Google YouTube Data API v3 helpers
│       │   ├── ytdlp-pool.ts                # Persistent Python yt-dlp worker pool
│       │   ├── ytdlp-worker.py              # Persistent yt-dlp stdin/stdout extractor
│       │   ├── ytmusic-client.ts            # YouTube Music browsing client
│       │   └── ytmusic-explore.ts           # Charts, moods & new releases client
│       ├── audio-eq.ts                      # Web Audio 10-Band EQ & DynamicsCompressor
│       ├── auth.ts                          # NextAuth configuration & token refresh
│       ├── offline-audio.ts                 # idb IndexedDB audio storage helper
│       └── yt-iframe-player.ts              # Resilient YouTube IFrame fallback controller
├── .env.local.example                       # Environment variable template
└── package.json
```

---

## Getting Started

### Prerequisites
- **Node.js** `20+` and **npm**

### Run Locally

```bash
# 1. Clone the repository
git clone https://github.com/Sagarsen2003/lumina-music.git
cd lumina-music

# 2. Install dependencies
npm install

# 3. Copy environment template (optional for guest mode; required for Google OAuth sync)
cp .env.local.example .env.local

# 4. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Optional: Google Cloud Console OAuth Setup

1. Enable **YouTube Data API v3** in [Google Cloud Console](https://console.cloud.google.com/).
2. Configure the **OAuth consent screen** (`openid`, `email`, `profile`, `https://www.googleapis.com/auth/youtube.readonly`).
3. Create a **Web application** OAuth Client ID and authorize:
   - JavaScript origins: `http://localhost:3000`, `https://your-app.vercel.app`
   - Redirect URIs: `http://localhost:3000/api/auth/callback/google`, `https://your-app.vercel.app/api/auth/callback/google`
4. Populate `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, and `NEXTAUTH_URL` in `.env.local` (or Vercel Project Environment Variables).

### Typecheck, Lint & Production Build

```bash
npm run typecheck
npm run lint
npm run build
npm start
```

### Vercel + Dedicated Stream Backend (Optional)

- **Vercel Standalone:** Deploy directly to Vercel. When `STREAM_BACKEND_URL` is unset, `/api/stream` skips the Python worker pool and falls back through Piped/Invidious mirrors, `youtubei.js`, and the client YouTube IFrame player.
- **Dedicated Node + Python Stream Backend:** Host this repo on Railway, Render, or a VPS with Python 3 + `yt-dlp` (plus optional `PROXY_URL` e.g. `socks5://127.0.0.1:40000`), then set `STREAM_BACKEND_URL` in Vercel to enable same-origin direct `<audio>` playback with full 10-band Web Audio EQ, Loudness Normalization, and offline IndexedDB downloads.

---

## Author

**Sagar Sengupta**
- GitHub: [@Sagarsen2003](https://github.com/Sagarsen2003)
- Live App: [lumina-music-seven.vercel.app](https://lumina-music-seven.vercel.app/)

*Built with Next.js, TypeScript, Framer Motion, Web Audio API, YouTube Music catalog data, and synced lyrics via LRCLIB.*
