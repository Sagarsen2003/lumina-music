# Lumina Music — Spatial YouTube Music Player

High-performance, audio-only YouTube Music web application featuring an **Apple Music** spatial UI styled with Apple's **Liquid Glass (iOS / iPadOS 27)** design language, a decoupled audio streaming backend, Web Audio DSP, IndexedDB offline caching, and **Google Account OAuth Library Sync**.

## Architecture & Highlights

- **120fps GPU-Composited Liquid Glass 27:**
  - Translucent gradient fills (`rgba(255, 255, 255, 0.16)` -> `0.05`), `backdrop-filter: blur(24px) saturate(180%)`, `contain: layout style` layer isolation, and specular edge highlights.
  - GPU-composited (`transform: translate3d()`, `opacity`, `will-change: transform`) ambient color mesh driven by `node-vibrant` (`/api/colors`).
  - Unified Framer Motion spring physics (`stiffness: 340, damping: 32, mass: 0.8`) wrapped in `<MotionConfig reducedMotion="user">` with shared-element `layoutId` transitions.
- **Public Google OAuth (`next-auth`) + Per-Account History:**
  - Uses standard `next-auth` Google OAuth with `https://www.googleapis.com/auth/youtube.readonly`, `openid`, `email`, and `profile` scopes (plus automatic OAuth access token refresh).
  - Syncs each user's official YouTube playlists (`/api/sync/playlists`, `/api/sync/playlist/[id]`), liked music tracks (`/api/sync/liked`), and artist subscriptions (`googleapis`).
  - Persists each signed-in user's **Recently Played** track history and **Speed Dial** pins per Google account (`userEmail.toLowerCase()`) in `localStorage` so multiple visitors and accounts remain isolated.
- **Decoupled & Proxy-Hardened Audio Streaming (`/api/stream`):**
  - Supports `STREAM_BACKEND_URL` so the Vercel frontend forwards `/api/stream` (`GET`/`HEAD`/Range/`mode=json`) and `/api/stream/prefetch` to a separate Railway / Render / VPS Node + Python backend while preserving same-origin delivery for browser Web Audio EQ & loudness DSP.
  - Supports `PROXY_URL` passed directly to `yt-dlp --proxy` (`yt-dlp-exec` and `ytdlp-worker.py`) for Cloudflare WARP (`socks5://127.0.0.1:40000`) or residential proxies.
  - Concurrent `Promise.any` Piped/Invidious fallback (`PIPED_INSTANCE_URLS`, `INVIDIOUS_INSTANCE_URLS`) plus `youtubei.js` deciphering when local `yt-dlp` / Python isn't present in a serverless runtime.
- **Web Audio DSP, Gapless Crossfade & Offline Cache:**
  - Dual-deck crossfade (`1s–12s` configurable), 15-second pre-end next-track prefetching, **10-Band Equalizer**, **DynamicsCompressorNode** loudness normalization, `idb` IndexedDB offline downloads, virtualized long playlists (`@tanstack/react-virtual`), and `lrclib.net` synced lyrics.

---

## Local Development Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Google Cloud Console OAuth

Guest browsing works without credentials, and Google OAuth enables personal YouTube playlist & liked-song sync:

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Go to **APIs & Services -> Library**, search for **YouTube Data API v3**, and click **Enable**.
3. Open **APIs & Services -> OAuth consent screen**:
   - Choose **External** (or Internal for Workspace).
   - Under **Scopes**, add `openid`, `email`, `profile`, and `https://www.googleapis.com/auth/youtube.readonly`.
   - Add test user emails if the app is in Testing status (or publish when ready for any public Google account).
4. Go to **APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized JavaScript origins**:
     - `http://localhost:3000`
     - `https://your-production-domain.vercel.app`
   - **Authorized redirect URIs**:
     - `http://localhost:3000/api/auth/callback/google`
     - `https://your-production-domain.vercel.app/api/auth/callback/google`
5. Copy `.env.local.example` to `.env.local` and set your credentials:

```env
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret
NEXTAUTH_SECRET=replace-with-random-32-byte-secret
NEXTAUTH_URL=http://localhost:3000
```

### 3. Run Local Server

```bash
npm run dev
```

Open `http://localhost:3000`.

### 4. Typecheck, Lint & Production Build

```bash
npm run typecheck
npm run lint
npm run build
npm start
```

---

## Production Deployment (Vercel + Cloud Stream Backend)

Because YouTube frequently blocks datacenter IPs and serverless platforms like Vercel do not run persistent Python `yt-dlp` worker pools, Lumina Music supports two clean deployment modes:

### Option A — Vercel Frontend + Dedicated Stream Backend (Recommended)

1. **Deploy the Audio Stream Backend** (same repo) to a persistent Node + Python host (e.g., Railway, Render, Fly.io, or Ubuntu VPS):
   - Ensure Node.js 20+ and Python 3 + `yt-dlp` (`pip install yt-dlp`) are available in the container/server.
   - Start with `npm run build && npm start`.
   - Optionally configure a proxy (Cloudflare WARP local SOCKS5 proxy or residential HTTP/SOCKS proxy):
     ```env
     PROXY_URL=socks5://127.0.0.1:40000
     ```
2. **Deploy the Web App to Vercel**:
   - Connect this repository to Vercel and set the Root Directory to `liquid-glass-music` (if deploying from the monorepo folder).
   - Add these **Environment Variables** in Vercel Project Settings:
     - `NEXTAUTH_URL` = `https://your-app.vercel.app`
     - `NEXTAUTH_SECRET` = `<same random 32-byte base64 secret>`
     - `GOOGLE_CLIENT_ID` = `<your Web OAuth Client ID>`
     - `GOOGLE_CLIENT_SECRET` = `<your Web OAuth Client Secret>`
     - `STREAM_BACKEND_URL` = `https://your-stream-backend.up.railway.app`
3. **Verify Google Cloud Console Redirect URIs**:
   - Confirm `https://your-app.vercel.app` is listed under **Authorized JavaScript origins** and `https://your-app.vercel.app/api/auth/callback/google` is listed under **Authorized redirect URIs** in Google Cloud Console.

### Option B — Serverless Standalone (Piped / Invidious + `youtubei.js` Fallback)

If you deploy to Vercel without setting `STREAM_BACKEND_URL`, the `/api/stream` route skips the Python `yt-dlp` pool immediately when Python is unavailable and races Piped/Invidious mirrors (`PIPED_INSTANCE_URLS`, `INVIDIOUS_INSTANCE_URLS`) alongside `youtubei.js` fallback.
