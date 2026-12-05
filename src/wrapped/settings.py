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

# Renderer (share pages, per-card PNGs, video). Needs a volume at DATA_DIR; what it renders stays there.
DATA_DIR = os.environ.get("DATA_DIR", "/data")
WEB_URL = os.environ.get("WEB_URL", "http://web:8080").rstrip("/")  # the static player the browser loads
PUBLIC_URL = os.environ.get("PUBLIC_URL", "").rstrip("/")  # origin used in link previews; empty = from the request
CHROMIUM_PATH = os.environ.get("CHROMIUM_PATH", "")  # empty = the browser Playwright installed
RENDER_CONCURRENCY = _int("RENDER_CONCURRENCY", 2)
RENDER_RATE_PER_HOUR = _int("RENDER_RATE_PER_HOUR", 30)  # uncached renders per client IP (a video counts 5)
RENDER_TIMEOUT = _int("RENDER_TIMEOUT_SECONDS", 60)  # per PNG; the video gets this plus its running time

CURRENT_YEAR = dt.date.today().year
MIN_YEAR = _int("MIN_YEAR", 2015)


def result_key(repo: str, year: int) -> str:
    return f"wrapped:result:{repo}:{year}"


def status_key(repo: str, year: int) -> str:
    return f"wrapped:status:{repo}:{year}"
