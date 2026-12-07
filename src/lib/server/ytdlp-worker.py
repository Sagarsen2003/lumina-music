import json
import os
import sys
import yt_dlp


def main() -> None:
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "format": "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio",
        "noplaylist": True,
        "skip_download": True,
        "nocheckcertificate": True,
        "socket_timeout": 10,
    }
    proxy_url = os.environ.get("PROXY_URL", "").strip()
    if proxy_url:
        ydl_opts["proxy"] = proxy_url

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue

            req_id = None
            try:
                payload = json.loads(line)
                req_id = payload.get("id")
                video_id = payload.get("videoId")
                url = f"https://music.youtube.com/watch?v={video_id}"
                info = ydl.extract_info(url, download=False)
                out = {
                    "id": req_id,
                    "ok": True,
                    "data": {
                        "url": info.get("url"),
                        "ext": info.get("ext") or "m4a",
                        "abr": info.get("abr"),
                        "filesize": info.get("filesize") or info.get("filesize_approx"),
                        "http_headers": info.get("http_headers") or {},
                    },
                }
            except Exception as exc:
                out = {
                    "id": req_id,
                    "ok": False,
                    "error": str(exc),
                }

            sys.stdout.write(json.dumps(out) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
