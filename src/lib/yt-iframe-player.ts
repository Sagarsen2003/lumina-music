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
  getVideoData?: () => { video_id?: string };
  destroy?: () => void;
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
        onAutoplayBlocked?: () => void;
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
let transitionGain = 1;
interface LoadCommand {
  videoId: string;
  startSeconds: number;
  autoPlay: boolean;
  started: boolean;
  beforeSeek?: number;
}
let pendingLoad: LoadCommand | null = null;

// Keep a single startup/rebuffer check. Play, pause and skip supersede older loads.
let activeLoad: LoadCommand | null = null;
let recoveryTimer: number | undefined;

function cancelRecovery() {
  window.clearTimeout(recoveryTimer);
  recoveryTimer = undefined;
}

function matchesLoad(player: YtPlayerInstance, load: LoadCommand) {
  const id = player.getVideoData?.()?.video_id;
  return !id || id === load.videoId;
}

function watchProgress(load: LoadCommand, stage = 0) {
  cancelRecovery();
  if (!load.autoPlay) return;
  const initial = load.startSeconds;
  recoveryTimer = window.setTimeout(() => {
    recoveryTimer = undefined;
    if (activeLoad !== load || !load.autoPlay) return;
    const player = playerReady ? playerInstance : null;
    const state = getYtFallbackState();
    const current = player && matchesLoad(player, load);
    const position = current ? getYtFallbackCurrentTime() : 0;
    if (current && state === YT_STATE.PLAYING && position > initial + 0.15) {
      // A missed PLAYING event must not leave the UI spinning.
      if (!load.started) handlePlayerState(player, YT_STATE.PLAYING);
      return;
    }

    if (stage === 0) {
      // Give a buffering player time to finish. Nudge a load that never started.
      if (current && (state === YT_STATE.CUED || state === YT_STATE.PAUSED ||
          state === YT_STATE.UNSTARTED)) player.playVideo();
    } else if (stage === 1 && player) {
      // During a stalled seek YouTube can report the requested position even
      // though it cannot play there. Retry from the last playing position.
      if (current && load.started) {
        load.startSeconds = load.beforeSeek ?? (position > 0 ? position : load.startSeconds);
      }
      load.beforeSeek = undefined;
      load.started = false;
      dispatchLoad(player, load);
    } else if (stage === 2) {
      activeLoad = null;
      pendingLoad = null;
      if (!playerReady && playerInstance) {
        playerInstance.destroy?.();
        playerInstance = null;
        creatingPlayer = false;
        document.getElementById(WRAPPER_ID)?.remove();
      } else {
        player?.pauseVideo();
      }
      activeListeners.onError?.(-1);
      return;
    }
    if (activeLoad === load) watchProgress(load, stage + 1);
  }, [3000, 5000, 12000][stage]);
}

function handlePlayerState(player: YtPlayerInstance, state: number) {
  const load = activeLoad;
  if (!load || !matchesLoad(player, load)) return;
  if (!load.autoPlay && state === YT_STATE.PLAYING) {
    player.pauseVideo();
    return;
  }
  if (state === YT_STATE.PLAYING) {
    load.started = true;
    load.beforeSeek = undefined;
  } else if (state === YT_STATE.BUFFERING) {
    if (!load.autoPlay) return;
    if (recoveryTimer === undefined) {
      load.startSeconds = getYtFallbackCurrentTime();
      watchProgress(load);
    }
  } else if (state === YT_STATE.PAUSED || state === YT_STATE.CUED) {
    // A switch can emit PAUSED for the previous video before the new one starts.
    if (load.autoPlay && !load.started && recoveryTimer !== undefined) return;
    cancelRecovery();
    load.autoPlay = false;
  } else if (state === YT_STATE.ENDED) {
    if (!load.started || !load.autoPlay || player.getPlayerState() !== YT_STATE.ENDED) return;
    cancelRecovery();
    load.autoPlay = false;
  }
  activeListeners.onStateChange?.(state);
}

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
      player.setVolume(Math.round(Math.max(0, Math.min(1, desiredVolume * transitionGain)) * 100));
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
      const player = new YT.Player(hostId, {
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
            if (playerInstance !== player) return;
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
            if (playerInstance === player) handlePlayerState(player, event.data);
          },
          onAutoplayBlocked: () => {
            if (playerInstance !== player || !activeLoad || !matchesLoad(player, activeLoad)) return;
            cancelRecovery();
            activeLoad.autoPlay = false;
            activeLoad.started = false;
            activeListeners.onStateChange?.(YT_STATE.PAUSED);
          },
          onError: (event) => {
            if (playerInstance !== player || !activeLoad || !matchesLoad(player, activeLoad)) return;
            cancelRecovery();
            activeLoad = null;
            activeListeners.onError?.(event.data);
          },
        },
      });
      playerInstance = player;
    })
    .catch(() => {
      creatingPlayer = false;
      if (pendingLoad) {
        pendingLoad = null;
        activeLoad = null;
        cancelRecovery();
        activeListeners.onError?.(-1);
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
  initialGain?: number;
}): void {
  if (typeof options.volume === "number") {
    desiredVolume = options.volume;
  }
  if (typeof options.muted === "boolean") {
    desiredMuted = options.muted;
  }

  transitionGain = options.initialGain ?? 1;
  const cmd = {
    videoId: options.videoId,
    started: false,
    startSeconds: Math.max(0, options.startSeconds ?? 0),
    autoPlay: options.autoPlay ?? true,
  };

  activeLoad = cmd;
  watchProgress(cmd);
  if (playerInstance && playerReady) {
    pendingLoad = null;
    dispatchLoad(playerInstance, cmd);
    return;
  }

  pendingLoad = cmd;
  ensurePlayerCreated();
}

export function playYtFallback(): void {
  if (!activeLoad) return;
  activeLoad.autoPlay = true;
  activeLoad.started = false;
  if (playerReady) activeLoad.startSeconds = getYtFallbackCurrentTime();
  watchProgress(activeLoad);
  if (pendingLoad && !playerReady) {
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
  cancelRecovery();
  if (activeLoad) activeLoad.autoPlay = false;
  if (pendingLoad && !playerReady) return;
  try {
    if (playerInstance && playerReady) {
      playerInstance.pauseVideo();
    }
  } catch {
    // Ignore transient errors
  }
}

export function stopYtFallback(): void {
  cancelRecovery();
  transitionGain = 1;
  activeLoad = null;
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
  if (activeLoad) {
    if (activeLoad.autoPlay && activeLoad.started && getYtFallbackState() === YT_STATE.PLAYING) {
      activeLoad.beforeSeek ??= getYtFallbackCurrentTime();
    }
    activeLoad.startSeconds = seconds;
    if (activeLoad.autoPlay) watchProgress(activeLoad);
  }
  if (pendingLoad && !playerReady) return;
  try {
    if (playerInstance && playerReady) {
      playerInstance.seekTo(seconds, true);
    }
  } catch {
    // Ignore transient errors
  }
}

// Change only the iframe volume. Never change the saved volume or unmute
// the user while a transition is in progress.
export function setYtTransitionGain(value: number): void {
  const gain = Math.min(1, Math.max(0, value));
  const level = Math.round(100 * desiredVolume * gain);
  const changed = level !== Math.round(100 * desiredVolume * transitionGain);
  transitionGain = gain;
  if (!changed || !playerReady || !playerInstance || desiredMuted || !activeLoad) return;
  try {
    playerInstance.setVolume(level);
  } catch {
    // Inline players on some mobile browsers only support device volume.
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
      if (activeLoad && !matchesLoad(playerInstance, activeLoad)) return activeLoad.startSeconds;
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
      if (activeLoad && !matchesLoad(playerInstance, activeLoad)) return 0;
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
