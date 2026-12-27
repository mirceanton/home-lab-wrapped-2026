# homelab-wrapped

Spotify-Wrapped-style year in review for home-ops style GitOps repos.
Paste a public GitHub repo, get your year as animated cards.

## Architecture

```
browser ──> web (static player) ──> api ──XADD──> Dragonfly stream ──> worker pool (KEDA 0..N)
                                     │                                     │
                                     └──── results cache (same Dragonfly) <┘
```

- **engine** (`src/wrapped/engine.py`): git-only stats. Works on a bare, blobless clone
  (`git clone --bare --filter=blob:none`), so a big home-ops repo costs ~2 s and ~40 MB. Which apps
  the repo runs, and which came, stayed and left, is worked out from paths alone in `src/wrapped/catalogue.py`.
- **queue** (`src/wrapped/queue.py`): Redis Streams on Dragonfly, `wrapped:jobs` (group `workers`) and
  `wrapped:renders` (group `renderers`), under the same rules. Finished entries are deleted, so the stream length is
  the backlog KEDA scales on. A failed job is tried again a little later: 3 attempts for a Wrapped, 2 for a render
  (a video costs minutes of CPU), then it goes to `wrapped:dead`. A dead worker's job is taken over with XAUTOCLAIM
  and counts as a failed attempt, so a job that kills its worker can't come back forever.
- **record** (`src/wrapped/record.py`): one Wrapped in Dragonfly (its status, its result, whether its art has landed).
  The api, worker and renderer all go through it, so the keys and their expiries live in one place.
- **worker**: reads `wrapped:jobs`, clones into scratch, runs the engine, stores JSON, deletes the clone.
- **api**: validates the repo (public github.com, size cap), checks the cache, enqueues, serves status/results.
- **web**: static page and the in-browser animation, driven by the JSON (`docs/schema.md`).
- **renderer** (`src/wrapped/renderer.py`): headless Chromium + ffmpeg, scaled 0..N by KEDA like the workers. Takes
  render jobs from the `wrapped:renders` stream (queued by the api), renders a card's 1200x630 link preview or the
  whole story as an MP4 by driving the real web player (`?render=png|video`), and uploads them to an S3-compatible
  bucket (Cloudflare R2) that serves them publicly. It keeps nothing on disk. `src/wrapped/player.py` is the only
  part that knows how to drive the player ([what the player tells it](web/README.md#render-mode)), and
  `src/wrapped/output.py` makes the files. The video is not a screen recording:
  `src/wrapped/clock.js` puts the player's timers, animation frames, GSAP and CSS animations on a virtual clock, and
  the renderer steps it one frame at a time (1/30 s), screenshots each frame and pipes it to ffmpeg. Every frame is
  exact whatever the load, and the time it takes depends only on the CPU: `RENDER_VIDEO_WORKERS` pages render
  chunks of the story in parallel and the parts are joined without re-encoding.

## Run the engine locally

```sh
git clone --bare --filter=blob:none https://github.com/<owner>/home-ops /tmp/home-ops.git
PYTHONPATH=src python3 -m wrapped.cli /tmp/home-ops.git --year 2026
```

`web/demo/mirceanton_home-ops.json` is a real output. The tests and the player's demo use it.

`tests/test_player.py` renders the real player in a real browser. It needs ffmpeg and Chromium (`playwright install
chromium`, or `CHROMIUM_PATH`) and downloads GSAP once; what is missing is skipped, except in CI
(`BROWSER_TESTS=required`).

## Configuration (env)

| Var | Used by | Default |
|---|---|---|
| `REDIS_URL` | api, worker | `redis://localhost:6379/0` (Dragonfly works) |
| `GITHUB_TOKEN` | api | empty: unauthenticated metadata lookups (60/h) |
| `MAX_REPO_KB`, `RATE_LIMIT_PER_HOUR`, `MAX_QUEUE_DEPTH`, `CLIENT_IP_HEADER` | api | 1 GB, 20, 500, empty (socket peer) |
| `RESULT_TTL_SECONDS`, `MAX_ATTEMPTS`, `RETRY_DELAY_SECONDS`, `CLAIM_IDLE_MS`, `CLONE_TIMEOUT_SECONDS` | worker (`RETRY_DELAY_SECONDS`: renderer too) | 14 d, 3, 15, 5 min, 180 |
| `PUBLIC_URL` | api | empty: origin for share links, taken from the request's Host header; set it to your public URL |
| `MEDIA_URL`, `MEDIA_VERSION`, `MEDIA_TTL_SECONDS` | api, worker, renderer | empty (public base URL of the bucket; empty turns previews and video off), `1` (bump when the design changes: everything re-renders under new keys), 29 d (keep below the bucket's lifecycle rule) |
| `RENDER_RATE_PER_HOUR` | api | 30 renders queued per client IP; a video counts 5 |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | renderer | the bucket it uploads to; the key only needs object read/write on that bucket |
| `WEB_URL`, `RENDER_TIMEOUT_SECONDS`, `CHROMIUM_PATH` | renderer | `http://web:8080` (where Chromium loads the player), 60, empty (the Chromium Playwright installed) |
| `RENDER_VIDEO_WORKERS`, `RENDER_VIDEO_SCALE`, `RENDER_VIDEO_TIMEOUT_SECONDS` | renderer | 1 (pages rendering video chunks in parallel; about one per core), 2 (540x960 layout captured at 1080x1920), 480 |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_DAILY_TOKEN_BUDGET` | worker | off; any OpenAI-compatible endpoint |
| `LLM_ART_MODEL`, `LLM_ART_TIMEOUT_SECONDS` | worker | `qwen3.8-max`, 90 s; persona emblem made after the Wrapped is ready. Empty model disables it |
| `METRICS_PORT` | worker | `9000`; Prometheus metrics while the worker runs (`0` disables). The api serves `/metrics` on its own port |
| `SKIP_GITHUB_CHECK` | api | dev only |

## Local stack

```sh
docker compose up --build --scale worker=3
# first request for a card or video renders it; the story player is at http://localhost:8080
curl -X POST localhost:8000/api/wrapped -H 'content-type: application/json' -d '{"repo":"mirceanton/home-ops"}'
curl 'localhost:8000/api/wrapped/mirceanton/home-ops?year=2026'
```

## Sharing

The Share button (in the story header, on every card) shares `/s/{owner}/{name}/{year}/{card}`, served by the api.
Crawlers get Open Graph tags; people get redirected to `/?repo=...&year=...&card=N`, which plays the cached Wrapped
from that card. The preview image is that card's render in the bucket once it exists, and the generic
`/assets/og.png` until then; sharing (and a crawler asking) queues the render.

The summary card's "Download image" is drawn in the browser. "Download video" polls
`/s/{owner}/{name}/{year}/wrapped.mp4` (202 while rendering, then a 302 to the bucket, served as an attachment). The
worker queues the video and the first card's preview as soon as a Wrapped is done (after its art), so the video
renders while its owner watches the story; the player also asks on the first card, for Wrappeds whose files expired.
Each file is rendered once per Wrapped and design version.

The gateway must route `/s/` to the api, next to `/api/` (see `web/nginx.dev.conf`). The bucket should allow public
reads, CORS GET from the site, and a lifecycle rule that deletes objects after about 30 days.

## Metrics

The api serves Prometheus metrics at `/metrics` (not routed publicly; the gateway only forwards `/api/`), the worker on `:9000/metrics`.

- `wrapped_requests_total{result}`: cache hits, new jobs and rejections by status code
- `wrapped_jobs_total{outcome}`: done, failed, retried, dead
- `wrapped_job_phase_seconds{phase}`: clone, stats, captions, art
- `wrapped_job_seconds`: generation time per Wrapped, clone to playable (art excluded)
- `wrapped_job_llm_tokens{kind}`: tokens per generation, per agent (captions, art)
- `wrapped_queue_wait_seconds`, `wrapped_queue_depth`, `wrapped_queue_pending`, `wrapped_dead_letters` (jobs and renders)
- `wrapped_renders_total{kind,outcome}` (ok, skipped, retried, failed), `wrapped_render_seconds{kind}`, `wrapped_render_frames_total` (renderer, `:9000`), `wrapped_render_queue_depth` (api)
- `wrapped_llm_calls_total{kind,model,outcome}`, `wrapped_llm_tokens_total{kind,model}`
- `wrapped_year_total{year,counter}` and `wrapped_year_unique_repos{year}`: durable totals kept in
  Dragonfly (`wrapped:stats:<year>`, plus a HyperLogLog of repos), so they survive pod restarts and
  short Prometheus retention. Counters: `submitted`, `generated`, `failed`, `art_generated`,
  `art_failed`, `llm_tokens_captions`, `llm_tokens_art`.
- `wrapped_year_dist{year,metric,stat}`: durable count/sum/min/max per year (`wrapped:dist:<year>`),
  for exact min/max/average. Metrics: `job_seconds`, `art_seconds`, `queue_wait_seconds`,
  `queue_depth` (depth right after each submit), `tokens_captions`, `tokens_art`.
  Percentiles come from the histograms above.
