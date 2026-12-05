"""Shared configuration, all from environment variables."""
import datetime as dt
import os


def _int(name: str, default: int) -> int:
    return int(os.environ.get(name, default))


AMQP_URL = os.environ.get("AMQP_URL", "amqp://guest:guest@localhost:5672/")
REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")

QUEUE = "wrapped.jobs"
RETRY_QUEUE = "wrapped.jobs.retry"  # messages wait here (TTL) then go back to QUEUE
DEAD_QUEUE = "wrapped.jobs.dead"
EXCHANGE = "wrapped"
MAX_ATTEMPTS = _int("MAX_ATTEMPTS", 3)
RETRY_DELAY_MS = _int("RETRY_DELAY_MS", 15_000)

RESULT_TTL = _int("RESULT_TTL_SECONDS", 24 * 3600)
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

CURRENT_YEAR = dt.date.today().year
MIN_YEAR = _int("MIN_YEAR", 2015)


def result_key(repo: str, year: int) -> str:
    return f"wrapped:result:{repo}:{year}"


def status_key(repo: str, year: int) -> str:
    return f"wrapped:status:{repo}:{year}"
