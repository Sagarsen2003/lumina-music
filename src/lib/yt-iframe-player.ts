export const YT_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

export interface YtFallbackListeners {
  onStateChange?: (state: number) => void;
  onError?: (errorCode: number) => void;
}

interface YtPlayerInstance {
  loadVideoById: (arg: { videoId: string; startSeconds?: number }) => void;
  cueVideoById: (arg: { videoId: string; startSeconds?: number }) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  getIframe: () => HTMLIFrameElement | null;
}

interface YtGlobalNamespace {
  Player: new (
    elementId: string,
    options: {
      height?: string | number;
      width?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (event: { data: number }) => void;
        onError?: (event: { data: number }) => void;
      };
    }
  ) => YtPlayerInstance;
}

declare global {
  interface Window {
    YT?: YtGlobalNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const WRAPPER_ID = "lumina-yt-fallback-wrap";
const HOST_ID = "lumina-yt-fallback-host";
const YT_SCRIPT_SRC = "https://www.youtube.com/iframe_api";

let apiLoadPromise: Promise<YtGlobalNamespace> | null = null;
let playerInstance: YtPlayerInstance | null = null;
let playerReady = false;
let creatingPlayer = false;
let activeListeners: YtFallbackListeners = {};
let desiredVolume = 0.85;
let desiredMuted = false;
let pendingLoad: {
  videoId: string;
  startSeconds: number;
  autoPlay: boolean;
} | null = null;

function ensureHostElement(): string {
  let wrapper = document.getElementById(WRAPPER_ID);
  if (!wrapper) {
    wrapper = document.createElement("div");
    wrapper.id = WRAPPER_ID;
    wrapper.setAttribute("aria-hidden", "true");
    // Place 200x200 fallback container completely outside the viewport so cross-origin OOPIF layers never paint over UI
    Object.assign(wrapper.style, {
      position: "fixed",
      left: "-400px",
      top: "-400px",
      width: "200px",
      height: "200px",
      opacity: "0",
      pointerEvents: "none",
      overflow: "hidden",
      zIndex: "-1",
    });

    const host = document.createElement("div");
    host.id = HOST_ID;
    wrapper.appendChild(host);
    document.body.appendChild(wrapper);
  }
  return HOST_ID;
}

function loadYouTubeIframeApi(): Promise<YtGlobalNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube IFrame API requires a browser"));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) {
    return apiLoadPromise;
  }

  apiLoadPromise = new Promise<YtGlobalNamespace>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${YT_SCRIPT_SRC}"]`
    );
    const timeoutId = window.setTimeout(() => {
      if (window.YT?.Player) {
        resolve(window.YT);
        return;
      }
      apiLoadPromise = null;
      document
        .querySelector<HTMLScriptElement>(`script[src="${YT_SCRIPT_SRC}"]`)
        ?.remove();
      reject(new Error("YouTube IFrame API load timed out"));
    }, 12_000);

    const handleResolve = (yt: YtGlobalNamespace) => {
      window.clearTimeout(timeoutId);
      resolve(yt);
    };

    const handleReject = (err: Error, scriptEl?: HTMLScriptElement | null) => {
      window.clearTimeout(timeoutId);
      apiLoadPromise = null;
      scriptEl?.remove();
      reject(err);
    };

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === "function") {
        try {
          prevReady();
        } catch {
          // Ignore prior handler failure
        }
      }
      if (window.YT?.Player) {
        handleResolve(window.YT);
      }
    };

    if (existing) {
      existing.addEventListener(
        "error",
        () => handleReject(new Error("Failed to load YouTube IFrame API"), existing),
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = YT_SCRIPT_SRC;
    script.async = true;
    script.onerror = () => {
      handleReject(new Error("Failed to load YouTube IFrame API"), script);
    };
    document.head.appendChild(script);
  });

  return apiLoadPromise;
}

function applyVolumeToPlayer(player: YtPlayerInstance): void {
  try {
    if (desiredMuted || desiredVolume <= 0) {
      player.mute();
    } else {
      player.unMute();
      player.setVolume(Math.round(Math.max(0, Math.min(1, desiredVolume)) * 100));
    }
  } catch {
    // Ignore transient player readiness errors
  }
}

function dispatchLoad(
  player: YtPlayerInstance,
  cmd: { videoId: string; startSeconds: number; autoPlay: boolean }
): void {
  applyVolumeToPlayer(player);
  const startSeconds = Math.max(0, cmd.startSeconds || 0);
  if (cmd.autoPlay) {
    player.loadVideoById({ videoId: cmd.videoId, startSeconds });
  } else {
    player.cueVideoById({ videoId: cmd.videoId, startSeconds });
  }
}

function ensurePlayerCreated(): void {
  if (typeof window === "undefined") return;
  if (playerInstance || creatingPlayer) return;
  creatingPlayer = true;

  void loadYouTubeIframeApi()
    .then((YT) => {
      if (playerInstance) {
        creatingPlayer = false;
        return;
      }
      const hostId = ensureHostElement();
      playerInstance = new YT.Player(hostId, {
        width: "200",
        height: "200",
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          enablejsapi: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            creatingPlayer = false;
            playerReady = true;
            const iframe = playerInstance?.getIframe();
            if (iframe) {
              iframe.setAttribute(
                "allow",
                "autoplay; encrypted-media; picture-in-picture"
              );
              iframe.tabIndex = -1;
              iframe.style.opacity = "0";
              iframe.style.pointerEvents = "none";
            }
            if (playerInstance) {
              applyVolumeToPlayer(playerInstance);
              if (pendingLoad) {
                const nextCmd = pendingLoad;
                pendingLoad = null;
                dispatchLoad(playerInstance, nextCmd);
              }
            }
          },
          onStateChange: (event) => {
            activeListeners.onStateChange?.(event.data);
          },
          onError: (event) => {
            activeListeners.onError?.(event.data);
          },
        },
      });
    })
    .catch(() => {
      creatingPlayer = false;
      if (pendingLoad) {
        pendingLoad = null;
        activeListeners.onError?.(2);
      }
    });
}

export function subscribeYtFallbackEvents(
  listeners: YtFallbackListeners
): () => void {
  activeListeners = listeners;
  return () => {
    if (activeListeners === listeners) {
      activeListeners = {};
    }
  };
}

export function warmYtFallbackPlayer(): void {
  ensurePlayerCreated();
}

export function loadYtFallbackVideo(options: {
  videoId: string;
  startSeconds?: number;
  autoPlay?: boolean;
  volume?: number;
  muted?: boolean;
}): void {
  if (typeof options.volume === "number") {
    desiredVolume = options.volume;
  }
  if (typeof options.muted === "boolean") {
    desiredMuted = options.muted;
  }

  const cmd = {
    videoId: options.videoId,
    startSeconds: Math.max(0, options.startSeconds ?? 0),
    autoPlay: options.autoPlay ?? true,
  };

  if (playerInstance && playerReady) {
    pendingLoad = null;
    dispatchLoad(playerInstance, cmd);
    return;
  }

  pendingLoad = cmd;
  ensurePlayerCreated();
}

export function playYtFallback(): void {
  if (pendingLoad && !playerReady) {
    pendingLoad = { ...pendingLoad, autoPlay: true };
    ensurePlayerCreated();
    return;
  }
  try {
    if (playerInstance && playerReady) {
      applyVolumeToPlayer(playerInstance);
      playerInstance.playVideo();
    }
  } catch {
    // Ignore transient errors
  }
}

export function pauseYtFallback(): void {
  if (pendingLoad && !playerReady) {
    pendingLoad = { ...pendingLoad, autoPlay: false };
    return;
  }
  try {
    if (playerInstance && playerReady) {
      playerInstance.pauseVideo();
    }
  } catch {
    // Ignore transient errors
  }
}

export function stopYtFallback(): void {
  pendingLoad = null;
  try {
    if (playerInstance && playerReady) {
      playerInstance.stopVideo();
    }
  } catch {
    // Ignore transient errors
  }
}

export function seekYtFallback(seconds: number): void {
  if (!Number.isFinite(seconds) || seconds < 0) return;
  if (pendingLoad && !playerReady) {
    pendingLoad = { ...pendingLoad, startSeconds: Math.max(0, seconds) };
    return;
  }
  try {
    if (playerInstance && playerReady) {
      playerInstance.seekTo(seconds, true);
    }
  } catch {
    // Ignore transient errors
  }
}

export function setYtFallbackVolume(volume: number, muted: boolean): void {
  desiredVolume = volume;
  desiredMuted = muted;
  if (playerInstance && playerReady) {
    applyVolumeToPlayer(playerInstance);
  }
}

export function getYtFallbackCurrentTime(): number {
  try {
    if (playerInstance && playerReady) {
      const t = playerInstance.getCurrentTime();
      return Number.isFinite(t) && t >= 0 ? t : 0;
    }
  } catch {
    // Ignore transient errors
  }
  return 0;
}

export function getYtFallbackDuration(): number {
  try {
    if (playerInstance && playerReady) {
      const d = playerInstance.getDuration();
      return Number.isFinite(d) && d > 0 ? d : 0;
    }
  } catch {
    // Ignore transient errors
  }
  return 0;
}

export function getYtFallbackState(): number {
  try {
    if (playerInstance && playerReady) {
      return playerInstance.getPlayerState();
    }
  } catch {
    // Ignore transient errors
  }
  return YT_STATE.UNSTARTED;
}
