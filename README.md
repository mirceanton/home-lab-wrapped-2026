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
  (`git clone --bare --filter=blob:none`), so a big home-ops repo costs ~2 s and ~40 MB.
- **queue**: a Redis Stream (`wrapped:jobs`, group `workers`) on Dragonfly. Acked jobs are deleted, so the
  stream length is the backlog KEDA scales on. Dead workers' jobs are reclaimed with XAUTOCLAIM.
- **worker**: reads `wrapped:jobs`, clones into scratch, runs the engine, stores JSON, deletes the clone.
- **api**: validates the repo (public github.com, size cap), checks the cache, enqueues, serves status/results.
- **web**: static page and the in-browser animation, driven by the JSON (`docs/schema.md`).
- **renderer** (`src/wrapped/renderer.py`): headless Chromium + ffmpeg. Serves the share pages (`/s/...`) with
  link previews, renders the card being shared to a PNG, and records the whole story as an MP4. It drives the real
  web player (`?render=png|video`) and answers the player's `/api/wrapped` calls from the cached result, so it
  never enqueues work. Everything it renders is kept on a volume at `DATA_DIR`, including a copy of the result, so
  shared links keep working after the Redis result expires.

## Run the engine locally

```sh
git clone --bare --filter=blob:none https://github.com/<owner>/home-ops /tmp/home-ops.git
PYTHONPATH=src python3 -m wrapped.cli /tmp/home-ops.git --year 2026
```

`fixtures/` holds real outputs for a few public repos.

## Configuration (env)

| Var | Used by | Default |
|---|---|---|
| `REDIS_URL` | api, worker | `redis://localhost:6379/0` (Dragonfly works) |
| `GITHUB_TOKEN` | api | empty: unauthenticated metadata lookups (60/h) |
| `MAX_REPO_KB`, `RATE_LIMIT_PER_HOUR`, `MAX_QUEUE_DEPTH`, `CLIENT_IP_HEADER` | api | 1 GB, 20, 500, empty (socket peer) |
| `RESULT_TTL_SECONDS`, `MAX_ATTEMPTS`, `RETRY_DELAY_SECONDS`, `CLAIM_IDLE_MS`, `CLONE_TIMEOUT_SECONDS` | worker | 14 d, 3, 15, 5 min, 180 |
| `DATA_DIR` | renderer | `/data`: mount a PVC here; PNGs, videos and result copies are kept until it's deleted |
| `WEB_URL`, `PUBLIC_URL` | renderer | `http://web:8080` (where Chromium loads the player), empty (origin for link previews; set it to your public URL, otherwise it's taken from the request's Host header) |
| `RENDER_CONCURRENCY`, `RENDER_RATE_PER_HOUR`, `RENDER_TIMEOUT_SECONDS` | renderer | 2, 30 (new renders per client IP, a video counts 5), 60 |
| `CHROMIUM_PATH` | renderer | empty: the Chromium Playwright installed |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_DAILY_TOKEN_BUDGET` | worker | off; any OpenAI-compatible endpoint |
| `LLM_ART_MODEL`, `LLM_ART_TIMEOUT_SECONDS` | worker | `qwen3.8-max`, 90 s; persona emblem made after the Wrapped is ready. Empty model disables it |
| `METRICS_PORT` | worker | `9000`; Prometheus metrics while the worker runs (`0` disables). The api serves `/metrics` on its own port |
| `SKIP_GITHUB_CHECK` | api | dev only |

## Local stack

```sh
docker compose up --build --scale worker=3
# first request for a card or video renders it; the story player is at http://localhost:8080
curl -X POST localhost:8000/api/wrapped -H 'content-type: application/json' -d '{"repo":"onedr0p/home-ops"}'
curl 'localhost:8000/api/wrapped/onedr0p/home-ops?year=2026'
```

## Sharing

The Share button (in the story header, on every card) shares `/s/{owner}/{name}/{year}/{card}`. Crawlers get Open
Graph tags and a 1200x630 preview of that card; people get redirected to `/?repo=...&year=...&card=N`, which plays the
cached Wrapped from that card, with the landing form one tap away to make their own. The summary card also has
"Download video" (`/s/{owner}/{name}/{year}/wrapped.mp4`, about a minute to render the first time, then cached).
The player pre-renders it once the viewer reaches card 3 (`POST .../wrapped.mp4/warm`), so it's usually ready by
the summary card. Videos render one at a time; if one is already rendering the pre-render is skipped and the
download renders on demand.

The gateway must route `/s/` to the renderer (port 8001), next to `/api/` to the api (see `web/nginx.dev.conf`).
Give it a PVC at `/data`. Nothing prunes that volume; delete it when you take the app down.

## Metrics

The api serves Prometheus metrics at `/metrics` (not routed publicly; the gateway only forwards `/api/`), the worker on `:9000/metrics`.

- `wrapped_requests_total{result}`: cache hits, new jobs and rejections by status code
- `wrapped_jobs_total{outcome}`: done, failed, retried, dead
- `wrapped_job_phase_seconds{phase}`: clone, stats, captions, art
- `wrapped_job_seconds`: generation time per Wrapped, clone to playable (art excluded)
- `wrapped_job_llm_tokens{kind}`: tokens per generation, per agent (captions, art)
- `wrapped_queue_wait_seconds`, `wrapped_queue_depth`, `wrapped_queue_pending`, `wrapped_dead_letters`
- `wrapped_llm_calls_total{kind,model,outcome}`, `wrapped_llm_tokens_total{kind,model}`
- `wrapped_year_total{year,counter}` and `wrapped_year_unique_repos{year}`: durable totals kept in
  Dragonfly (`wrapped:stats:<year>`, plus a HyperLogLog of repos), so they survive pod restarts and
  short Prometheus retention. Counters: `submitted`, `generated`, `failed`, `art_generated`,
  `art_failed`, `llm_tokens_captions`, `llm_tokens_art`.
- `wrapped_year_dist{year,metric,stat}`: durable count/sum/min/max per year (`wrapped:dist:<year>`),
  for exact min/max/average. Metrics: `job_seconds`, `art_seconds`, `queue_wait_seconds`,
  `queue_depth` (depth right after each submit), `tokens_captions`, `tokens_art`.
  Percentiles come from the histograms above.
