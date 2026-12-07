import {
  spawn,
  spawnSync,
  type ChildProcessWithoutNullStreams,
} from "node:child_process";
import path from "node:path";
import readline from "node:readline";

let cachedPythonYtDlpAvailable: boolean | null = null;

/**
 * Checks once per process whether a Python runtime with `yt_dlp` installed is available.
 * Avoids repeatedly spawning `python3` in serverless runtimes that lack Python.
 */
export function isPythonYtDlpAvailable(): boolean {
  if (cachedPythonYtDlpAvailable !== null) {
    return cachedPythonYtDlpAvailable;
  }
  if (process.env.VERCEL && !process.env.PYTHON_BIN) {
    cachedPythonYtDlpAvailable = false;
    return false;
  }
  const pythonCmd =
    process.env.PYTHON_BIN?.trim() ||
    (process.platform === "win32" ? "python" : "python3");
  try {
    const check = spawnSync(
      /*turbopackIgnore: true*/ pythonCmd,
      ["-c", "import yt_dlp"],
      {
        stdio: "ignore",
        timeout: 1500,
        windowsHide: true,
      }
    );
    cachedPythonYtDlpAvailable = check.status === 0;
  } catch {
    cachedPythonYtDlpAvailable = false;
  }
  return cachedPythonYtDlpAvailable;
}

export interface PythonYtDlpResult {
  url: string;
  ext: string;
  abr?: number;
  filesize?: number;
  http_headers?: Record<string, string>;
}

interface PendingJob {
  resolve: (data: PythonYtDlpResult) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

class PythonWorker {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private pending = new Map<string, PendingJob>();
  private busyCount = 0;
  private disabled = false;
  private everSucceeded = false;

  private rejectAllPending(err: Error): void {
    for (const [id, job] of this.pending.entries()) {
      clearTimeout(job.timer);
      job.reject(err);
      this.pending.delete(id);
    }
    this.busyCount = 0;
  }

  private ensureStarted(): ChildProcessWithoutNullStreams {
    if (this.disabled) {
      throw new Error("Python yt_dlp worker is disabled in this runtime");
    }
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return this.proc;
    }

    const scriptPath = path.join(
      process.cwd(),
      "src",
      "lib",
      "server",
      "ytdlp-worker.py"
    );
    const pythonCmd =
      process.env.PYTHON_BIN?.trim() ||
      (process.platform === "win32" ? "python" : "python3");
    const child = spawn(
      /*turbopackIgnore: true*/ pythonCmd,
      ["-u", scriptPath],
      {
        stdio: ["pipe", "pipe", "pipe"],
        env: process.env,
      }
    );

    // Continuously drain stderr so yt_dlp diagnostics never block the OS pipe buffer
    child.stderr.on("data", () => {});
    child.stderr.on("error", () => {});
    child.stdin.on("error", () => {});

    const rl = readline.createInterface({ input: child.stdout });
    rl.on("line", (line) => {
      try {
        const msg = JSON.parse(line) as {
          id?: string;
          ok?: boolean;
          data?: PythonYtDlpResult;
          error?: string;
        };
        if (!msg.id) return;
        this.everSucceeded = true;
        const job = this.pending.get(msg.id);
        if (!job) return;
        clearTimeout(job.timer);
        this.pending.delete(msg.id);
        this.busyCount = Math.max(0, this.busyCount - 1);

        if (msg.ok && msg.data?.url) {
          job.resolve(msg.data);
        } else {
          job.reject(new Error(msg.error || "yt_dlp worker failed"));
        }
      } catch {
        // Ignore malformed non-JSON lines
      }
    });

    child.on("exit", (code) => {
      this.proc = null;
      if (!this.everSucceeded && code !== 0) {
        this.disabled = true;
      }
      this.rejectAllPending(new Error("yt_dlp worker exited unexpectedly"));
    });

    child.on("error", (err) => {
      this.proc = null;
      this.disabled = true;
      this.rejectAllPending(
        err instanceof Error ? err : new Error("Python runtime unavailable")
      );
    });

    this.proc = child;
    return child;
  }

  get isAvailable(): boolean {
    return !this.disabled;
  }

  get load(): number {
    return this.busyCount;
  }

  warm(): void {
    if (this.disabled) return;
    try {
      this.ensureStarted();
    } catch {
      this.disabled = true;
    }
  }

  extract(videoId: string): Promise<PythonYtDlpResult> {
    if (this.disabled) {
      return Promise.reject(
        new Error("Python yt_dlp worker unavailable in this runtime")
      );
    }

    return new Promise((resolve, reject) => {
      let child: ChildProcessWithoutNullStreams;
      try {
        child = this.ensureStarted();
      } catch (err) {
        reject(
          err instanceof Error ? err : new Error("Failed to start yt_dlp worker")
        );
        return;
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      this.busyCount += 1;

      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          this.busyCount = Math.max(0, this.busyCount - 1);
          reject(new Error("yt_dlp worker timed out"));
        }
      }, 15_000);

      this.pending.set(id, { resolve, reject, timer });

      try {
        child.stdin.write(JSON.stringify({ id, videoId }) + "\n");
      } catch (writeErr) {
        clearTimeout(timer);
        this.pending.delete(id);
        this.busyCount = Math.max(0, this.busyCount - 1);
        reject(
          writeErr instanceof Error
            ? writeErr
            : new Error("Failed writing to yt_dlp worker")
        );
      }
    });
  }
}

const POOL_SIZE = 2;
const workers: PythonWorker[] = Array.from(
  { length: POOL_SIZE },
  () => new PythonWorker()
);

export function warmPythonYtDlpPool(): void {
  if (!isPythonYtDlpAvailable()) return;
  for (const w of workers) w.warm();
}

export function extractWithPythonWorker(
  videoId: string
): Promise<PythonYtDlpResult> {
  if (!isPythonYtDlpAvailable()) {
    return Promise.reject(
      new Error("Python yt_dlp pool unavailable in this runtime")
    );
  }
  const available = workers.filter((w) => w.isAvailable);
  if (available.length === 0) {
    return Promise.reject(
      new Error("Python yt_dlp pool unavailable in this runtime")
    );
  }
  const selected = [...available].sort((a, b) => a.load - b.load)[0];
  return selected.extract(videoId);
}
