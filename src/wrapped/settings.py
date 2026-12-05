"""Shared configuration, all from environment variables."""
import datetime as dt
import os


def _int(name: str, default: int) -> int:
    return int(os.environ.get(name, default))


REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")

MAX_ATTEMPTS = _int("MAX_ATTEMPTS", 3)
RETRY_DELAY_S = _int("RETRY_DELAY_SECONDS", 15)
CLAIM_IDLE_MS = _int("CLAIM_IDLE_MS", 5 * 60 * 1000)  # take over jobs a dead worker left behind

RESULT_TTL = _int("RESULT_TTL_SECONDS", 14 * 24 * 3600)
FAILED_TTL = _int("FAILED_TTL_SECONDS", 10 * 60)
JOB_TTL = _int("JOB_TTL_SECONDS", 30 * 60)  # how long a queued/running status lives

MAX_REPO_KB = _int("MAX_REPO_KB", 1_000_000)  # GitHub's "size" field, ~1 GB
CLONE_TIMEOUT = _int("CLONE_TIMEOUT_SECONDS", 180)
SCRATCH_DIR = os.environ.get("SCRATCH_DIR", "/tmp/wrapped")
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "")  # optional, raises the metadata API rate limit
# Dev only: skip the api.github.com lookup (no size cap, no rename handling; the clone still fails on private repos)
SKIP_GITHUB_CHECK = os.environ.get("SKIP_GITHUB_CHECK", "").lower() in ("1", "true", "yes")

RATE_LIMIT_PER_HOUR = _int("RATE_LIMIT_PER_HOUR", 20)  # new jobs per client IP
# Header holding the real client IP, set by a proxy you trust (e.g. x-envoy-external-address
# behind Envoy Gateway, cf-connecting-ip behind Cloudflare). Empty = use the socket peer.
# Never point this at a header clients can set themselves when nothing overwrites it.
CLIENT_IP_HEADER = os.environ.get("CLIENT_IP_HEADER", "")
MAX_QUEUE_DEPTH = _int("MAX_QUEUE_DEPTH", 500)

# Share pages and rendered media. The api serves /s/ pages and queues renders; the renderer (headless
# Chromium + ffmpeg, scaled 0..N by KEDA) renders link previews and the video and uploads them to an
# S3-compatible bucket (Cloudflare R2) that serves them publicly at MEDIA_URL.
PUBLIC_URL = os.environ.get("PUBLIC_URL", "").rstrip("/")  # origin used in link previews; empty = from the request
MEDIA_URL = os.environ.get("MEDIA_URL", "").rstrip("/")  # public base URL of the bucket; empty = media off
MEDIA_VERSION = os.environ.get("MEDIA_VERSION", "1")  # bump when the design changes: new keys, old ones expire
MEDIA_TTL = _int("MEDIA_TTL_SECONDS", 29 * 24 * 3600)  # keep just under the bucket's lifecycle rule (30 d)
S3_ENDPOINT = os.environ.get("S3_ENDPOINT", "")
S3_BUCKET = os.environ.get("S3_BUCKET", "")
S3_ACCESS_KEY_ID = os.environ.get("S3_ACCESS_KEY_ID", "")
S3_SECRET_ACCESS_KEY = os.environ.get("S3_SECRET_ACCESS_KEY", "")
WEB_URL = os.environ.get("WEB_URL", "http://web:8080").rstrip("/")  # the static player the browser loads
CHROMIUM_PATH = os.environ.get("CHROMIUM_PATH", "")  # empty = the browser Playwright installed
RENDER_RATE_PER_HOUR = _int("RENDER_RATE_PER_HOUR", 30)  # renders queued per client IP (a video counts 5)
RENDER_TIMEOUT = _int("RENDER_TIMEOUT_SECONDS", 60)  # per image; the video gets this plus its running time
RENDER_VIDEO_TIMEOUT = _int("RENDER_VIDEO_TIMEOUT_SECONDS", 480)  # whole video, under the 10 min reclaim
RENDER_VIDEO_SCALE = _int("RENDER_VIDEO_SCALE", 2)  # 540x960 layout captured at 2x = 1080x1920
RENDER_VIDEO_WORKERS = _int("RENDER_VIDEO_WORKERS", 1)  # browser pages rendering chunks in parallel

CURRENT_YEAR = dt.date.today().year
MIN_YEAR = _int("MIN_YEAR", 2015)


def result_key(repo: str, year: int) -> str:
    return f"wrapped:result:{repo}:{year}"


def status_key(repo: str, year: int) -> str:
    return f"wrapped:status:{repo}:{year}"
