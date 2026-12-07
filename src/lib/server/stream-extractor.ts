import fs from "node:fs";
import path from "node:path";
import ytdlpDefault, { create as createYtDlp } from "yt-dlp-exec";
import { Innertube, UniversalCache } from "youtubei.js";
import { TtlLruCache } from "@/lib/server/lru-cache";
import {
  extractWithPythonWorker,
  isPythonYtDlpAvailable,
  warmPythonYtDlpPool,
} from "@/lib/server/ytdlp-pool";

export type StreamSource =
  | "yt-dlp-pool"
  | "yt-dlp"
  | "piped"
  | "invidious"
  | "youtubei";

export interface ResolvedStream {
  videoId: string;
  url: string;
  mimeType: string;
  ext: string;
  bitrate?: number;
  filesize?: number;
  expiresAt: number;
  headers: Record<string, string>;
  source: StreamSource;
}

export interface HeadChunkEntry {
  data: Uint8Array;
  contentType: string;
  totalSize: number;
  expiresAt: number;
}

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
const EXPIRY_SAFETY_BUFFER_MS = 5 * 60 * 1000;
const HEAD_CHUNK_SIZE = 262_144; // 256 KB (~16s of 128kbps AAC audio)

const STREAM_CACHE = new TtlLruCache<string, ResolvedStream>({
  maxEntries: 500,
  defaultTtlMs: FOUR_HOURS_MS,
});
const HEAD_CHUNK_CACHE = new TtlLruCache<string, HeadChunkEntry>({
  maxEntries: 25,
  defaultTtlMs: FOUR_HOURS_MS,
});
const IN_FLIGHT = new Map<string, Promise<ResolvedStream>>();

const PIPED_INSTANCES = [
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.tokhmi.xyz",
  "https://pipedapi.moomoo.me",
];

const INVIDIOUS_INSTANCES = [
  "https://inv.nadeko.net",
  "https://invidious.nerdvpn.de",
  "https://yewtu.be",
];

function getConfiguredProxyUrl(): string | undefined {
  const raw = process.env.PROXY_URL?.trim();
  return raw ? raw : undefined;
}

function getInstanceUrls(envKey: string, defaults: string[]): string[] {
  const raw = process.env[envKey]?.trim();
  if (!raw) return defaults;
  const parsed = raw
    .split(",")
    .map((u) => u.trim().replace(/\/+$/, ""))
    .filter((u) => /^https?:\/\//i.test(u));
  return parsed.length > 0 ? parsed : defaults;
}

export function hasDirectExtractorCapabilities(): boolean {
  return (
    process.platform === "win32" ||
    isPythonYtDlpAvailable() ||
    Boolean(getConfiguredProxyUrl()) ||
    Boolean(process.env.PIPED_INSTANCE_URLS?.trim()) ||
    Boolean(process.env.INVIDIOUS_INSTANCE_URLS?.trim())
  );
}

let innertubePromise: Promise<Innertube> | null = null;

export function warmStreamExtractor(): void {
  warmPythonYtDlpPool();
}

function getYtDlpClient() {
  const binaryName = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  const localBin = path.join(
    process.cwd(),
    "node_modules",
    "yt-dlp-exec",
    "bin",
    binaryName
  );
  if (fs.existsSync(localBin)) {
    return createYtDlp(localBin);
  }
  return ytdlpDefault;
}

async function getInnertube(): Promise<Innertube> {
  if (!innertubePromise) {
    innertubePromise = Innertube.create({
      cache: new UniversalCache(false),
      generate_session_locally: true,
    }).catch((err) => {
      innertubePromise = null;
      throw err;
    });
  }
  return innertubePromise;
}

function parseExpireFromUrl(streamUrl: string): number {
  try {
    const parsed = new URL(streamUrl);
    const expireSec = Number(parsed.searchParams.get("expire"));
    if (Number.isFinite(expireSec) && expireSec > 0) {
      return expireSec * 1000 - EXPIRY_SAFETY_BUFFER_MS;
    }
  } catch {
    // Fallback to conservative TTL
  }
  return Date.now() + FOUR_HOURS_MS;
}

function mimeFromExt(ext: string | undefined): string {
  switch ((ext || "").toLowerCase()) {
    case "m4a":
    case "mp4":
      return "audio/mp4";
    case "webm":
    case "opus":
      return "audio/webm";
    case "ogg":
      return "audio/ogg";
    case "mp3":
      return "audio/mpeg";
    default:
      return "audio/mp4";
  }
}

function pickSafeHeaders(
  rawHeaders: Record<string, string> | undefined
): Record<string, string> {
  const safe: Record<string, string> = {};
  if (!rawHeaders) return safe;
  if (rawHeaders["User-Agent"]) {
    safe["User-Agent"] = String(rawHeaders["User-Agent"]);
  }
  if (rawHeaders["Accept-Language"]) {
    safe["Accept-Language"] = String(rawHeaders["Accept-Language"]);
  }
  return safe;
}

export function isValidVideoId(videoId: string): boolean {
  return /^[a-zA-Z0-9_-]{6,20}$/.test(videoId);
}

export function invalidateStreamCache(videoId: string): void {
  STREAM_CACHE.delete(videoId);
  HEAD_CHUNK_CACHE.delete(videoId);
}

export function getCachedHeadChunk(videoId: string): HeadChunkEntry | undefined {
  const entry = HEAD_CHUNK_CACHE.get(videoId);
  if (entry && entry.expiresAt > Date.now()) {
    return entry;
  }
  if (entry) HEAD_CHUNK_CACHE.delete(videoId);
  return undefined;
}

async function extractViaPythonPool(videoId: string): Promise<ResolvedStream> {
  const info = await extractWithPythonWorker(videoId);
  const ext = info.ext || "m4a";
  return {
    videoId,
    url: info.url,
    mimeType: mimeFromExt(ext),
    ext,
    bitrate: typeof info.abr === "number" ? info.abr : undefined,
    filesize: typeof info.filesize === "number" ? info.filesize : undefined,
    expiresAt: parseExpireFromUrl(info.url),
    headers: pickSafeHeaders(info.http_headers),
    source: "yt-dlp-pool",
  };
}

async function extractViaYtDlp(videoId: string): Promise<ResolvedStream> {
  const ytdlp = getYtDlpClient();
  const watchUrl = `https://music.youtube.com/watch?v=${videoId}`;
  const proxyUrl = getConfiguredProxyUrl();

  const info = await ytdlp(watchUrl, {
    dumpSingleJson: true,
    format: "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio",
    noWarnings: true,
    noCheckCertificate: true,
    noPlaylist: true,
    skipDownload: true,
    ...(proxyUrl ? { proxy: proxyUrl } : {}),
  });

  if (!info || typeof info.url !== "string" || !info.url.startsWith("http")) {
    throw new Error("yt-dlp did not return a direct audio URL");
  }

  const rawHeaders =
    info.http_headers && typeof info.http_headers === "object"
      ? (info.http_headers as Record<string, string>)
      : {};

  const ext = info.ext || "m4a";
  return {
    videoId,
    url: info.url,
    mimeType: mimeFromExt(ext),
    ext,
    bitrate: typeof info.abr === "number" ? info.abr : undefined,
    filesize: typeof info.filesize === "number" ? info.filesize : undefined,
    expiresAt: parseExpireFromUrl(info.url),
    headers: pickSafeHeaders(rawHeaders),
    source: "yt-dlp",
  };
}

async function extractViaYoutubei(videoId: string): Promise<ResolvedStream> {
  const yt = await getInnertube();
  const info = await yt.getBasicInfo(videoId, { client: "IOS" });
  const format = info.chooseFormat({ type: "audio", quality: "best" });
  const url = format ? await format.decipher(yt.session.player) : "";

  if (!url || !url.startsWith("http")) {
    throw new Error("youtubei.js could not decipher an audio format URL");
  }

  const mimeRaw = format.mime_type || "audio/mp4";
  const mimeType = mimeRaw.split(";")[0] || "audio/mp4";
  const ext = mimeType.includes("webm") ? "webm" : "m4a";

  return {
    videoId,
    url,
    mimeType,
    ext,
    bitrate: format.bitrate ? Math.round(format.bitrate / 1000) : undefined,
    filesize: format.content_length ?? undefined,
    expiresAt: parseExpireFromUrl(url),
    headers: {},
    source: "youtubei",
  };
}

async function fetchSinglePipedInstance(
  base: string,
  videoId: string
): Promise<ResolvedStream> {
  const res = await fetch(`${base}/streams/${videoId}`, {
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) {
    throw new Error(`Piped HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    audioStreams?: Array<{
      url?: string;
      mimeType?: string;
      bitrate?: number;
      contentLength?: number;
    }>;
  };
  const best = (data.audioStreams ?? [])
    .filter((s) => s.url && s.url.startsWith("http"))
    .sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];

  if (!best?.url) {
    throw new Error("No audio stream in Piped response");
  }
  const mimeType = (best.mimeType || "audio/mp4").split(";")[0];
  const ext = mimeType.includes("webm") ? "webm" : "m4a";
  return {
    videoId,
    url: best.url,
    mimeType,
    ext,
    bitrate: best.bitrate ? Math.round(best.bitrate / 1000) : undefined,
    filesize: best.contentLength,
    expiresAt: parseExpireFromUrl(best.url),
    headers: {},
    source: "piped",
  };
}

async function fetchSingleInvidiousInstance(
  base: string,
  videoId: string
): Promise<ResolvedStream> {
  const res = await fetch(`${base}/api/v1/videos/${videoId}`, {
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) {
    throw new Error(`Invidious HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    adaptiveFormats?: Array<{
      url?: string;
      type?: string;
      bitrate?: string;
      clen?: string;
    }>;
  };
  const best = (data.adaptiveFormats ?? [])
    .filter(
      (f) =>
        f.url &&
        f.url.startsWith("http") &&
        (f.type || "").startsWith("audio/")
    )
    .sort((a, b) => Number(b.bitrate ?? 0) - Number(a.bitrate ?? 0))[0];

  if (!best?.url) {
    throw new Error("No audio format in Invidious response");
  }
  const mimeType = (best.type || "audio/mp4").split(";")[0];
  const ext = mimeType.includes("webm") ? "webm" : "m4a";
  return {
    videoId,
    url: best.url,
    mimeType,
    ext,
    bitrate: best.bitrate ? Math.round(Number(best.bitrate) / 1000) : undefined,
    filesize: best.clen ? Number(best.clen) : undefined,
    expiresAt: parseExpireFromUrl(best.url),
    headers: {},
    source: "invidious",
  };
}

async function extractViaPipedOrInvidious(
  videoId: string,
  excludeSources: Set<StreamSource> = new Set()
): Promise<ResolvedStream> {
  const attempts: Promise<ResolvedStream>[] = [];

  if (!excludeSources.has("piped")) {
    for (const base of getInstanceUrls("PIPED_INSTANCE_URLS", PIPED_INSTANCES)) {
      attempts.push(fetchSinglePipedInstance(base, videoId));
    }
  }
  if (!excludeSources.has("invidious")) {
    for (const base of getInstanceUrls(
      "INVIDIOUS_INSTANCE_URLS",
      INVIDIOUS_INSTANCES
    )) {
      attempts.push(fetchSingleInvidiousInstance(base, videoId));
    }
  }

  if (attempts.length === 0) {
    throw new Error("No Piped or Invidious mirrors enabled");
  }

  try {
    return await Promise.any(attempts);
  } catch {
    throw new Error("All audio stream extractors failed for videoId: " + videoId);
  }
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function performExtraction(
  videoId: string,
  excludeSources: Set<StreamSource> = new Set()
): Promise<ResolvedStream> {
  const canUsePythonWorker = isPythonYtDlpAvailable();
  const canUseYtDlpCli =
    process.platform === "win32" || canUsePythonWorker;

  if (!excludeSources.has("yt-dlp-pool") && canUsePythonWorker) {
    try {
      return await withTimeout(
        extractViaPythonPool(videoId),
        7000,
        "yt-dlp-pool"
      );
    } catch (poolErr) {
      console.warn(`[stream] yt-dlp worker failed for ${videoId}:`, poolErr);
    }
  }

  if (!excludeSources.has("yt-dlp") && canUseYtDlpCli) {
    try {
      return await withTimeout(extractViaYtDlp(videoId), 6500, "yt-dlp");
    } catch (ytdlpErr) {
      console.warn(`[stream] yt-dlp-exec failed for ${videoId}:`, ytdlpErr);
    }
  }

  if (!excludeSources.has("piped") || !excludeSources.has("invidious")) {
    try {
      return await extractViaPipedOrInvidious(videoId, excludeSources);
    } catch (mirrorErr) {
      console.warn(`[stream] Piped/Invidious failed for ${videoId}:`, mirrorErr);
    }
  }

  if (!excludeSources.has("youtubei")) {
    try {
      return await withTimeout(extractViaYoutubei(videoId), 6000, "youtubei");
    } catch (ytErr) {
      console.warn(`[stream] youtubei failed for ${videoId}:`, ytErr);
      throw ytErr;
    }
  }

  throw new Error("No available audio stream extractor succeeded for " + videoId);
}

export async function resolveAudioStream(
  videoId: string,
  forceRefresh = false,
  excludeSources?: Set<StreamSource>
): Promise<ResolvedStream> {
  if (!isValidVideoId(videoId)) {
    throw new Error("Invalid videoId format");
  }

  const now = Date.now();
  if (!forceRefresh) {
    const cached = STREAM_CACHE.get(videoId);
    if (cached && cached.expiresAt > now) {
      return cached;
    }
  } else {
    STREAM_CACHE.delete(videoId);
    HEAD_CHUNK_CACHE.delete(videoId);
  }

  const existingFlight = IN_FLIGHT.get(videoId);
  if (existingFlight && !forceRefresh) {
    return existingFlight;
  }

  const extraction = performExtraction(videoId, excludeSources)
    .then((resolved) => {
      const ttlMs = Math.min(
        FOUR_HOURS_MS,
        Math.max(60_000, resolved.expiresAt - Date.now())
      );
      STREAM_CACHE.set(videoId, resolved, ttlMs);
      return resolved;
    })
    .finally(() => {
      IN_FLIGHT.delete(videoId);
    });

  IN_FLIGHT.set(videoId, extraction);
  return extraction;
}

async function warmHeadChunk(resolved: ResolvedStream): Promise<void> {
  if (HEAD_CHUNK_CACHE.get(resolved.videoId)) return;
  try {
    const res = await fetch(resolved.url, {
      headers: {
        ...resolved.headers,
        Range: `bytes=0-${HEAD_CHUNK_SIZE - 1}`,
      },
      signal: AbortSignal.timeout(4500),
    });
    if (res.status !== 206) return;

    const contentRange = res.headers.get("content-range") || "";
    const match = /\/(\d+)$/.exec(contentRange);
    const totalSize = match ? Number(match[1]) : 0;
    if (!totalSize) return;

    const buffer = new Uint8Array(await res.arrayBuffer());
    if (buffer.byteLength === 0) return;

    HEAD_CHUNK_CACHE.set(resolved.videoId, {
      data: buffer,
      contentType: res.headers.get("content-type") || resolved.mimeType,
      totalSize,
      expiresAt: resolved.expiresAt,
    });
  } catch {
    // Optional head pre-buffer
  }
}

export async function prefetchAudioStreams(videoIds: string[]): Promise<number> {
  const unique = Array.from(new Set(videoIds))
    .filter((id) => isValidVideoId(id))
    .slice(0, 6);

  const results = await Promise.allSettled(
    unique.map((id) => resolveAudioStream(id, false))
  );

  // Warm the initial 256KB audio chunk for the top 3 resolved tracks for <5ms start!
  const fulfilled = results
    .filter(
      (r): r is PromiseFulfilledResult<ResolvedStream> =>
        r.status === "fulfilled"
    )
    .map((r) => r.value);

  void Promise.allSettled(fulfilled.slice(0, 3).map((r) => warmHeadChunk(r)));
  return fulfilled.length;
}
