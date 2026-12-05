# homelab-wrapped

Spotify-Wrapped-style year in review for home-ops style GitOps repos.
Paste a public GitHub repo, get your year as animated cards.

## Architecture

```
browser ──> web (static player) ──> api ──publish──> RabbitMQ ──> worker pool (KEDA 0..N)
                                     │                              │
                                     └──── results cache (Dragonfly / Redis) <──┘
```

- **engine** (`src/wrapped/engine.py`): git-only stats. Works on a bare, blobless clone
  (`git clone --bare --filter=blob:none`), so a big home-ops repo costs ~2 s and ~40 MB.
- **worker**: consumes `wrapped.jobs`, clones into scratch, runs the engine, stores JSON, deletes the clone.
- **api**: validates the repo (public github.com, size cap), checks the cache, enqueues, serves status/results.
- **web**: static page and the in-browser animation, driven by the JSON (`docs/schema.md`).

## Run the engine locally

```sh
git clone --bare --filter=blob:none https://github.com/<owner>/home-ops /tmp/home-ops.git
PYTHONPATH=src python3 -m wrapped.cli /tmp/home-ops.git --year 2026
```

`fixtures/` holds real outputs for a few public repos.

## Configuration (env)

| Var | Used by | Default |
|---|---|---|
| `AMQP_URL` | api, worker | `amqp://guest:guest@localhost:5672/` |
| `REDIS_URL` | api, worker | `redis://localhost:6379/0` (Dragonfly works) |
| `GITHUB_TOKEN` | api | empty: unauthenticated metadata lookups (60/h) |
| `MAX_REPO_KB`, `RATE_LIMIT_PER_HOUR`, `MAX_QUEUE_DEPTH`, `CLIENT_IP_HEADER` | api | 1 GB, 20, 500, empty (socket peer) |
| `RESULT_TTL_SECONDS`, `MAX_ATTEMPTS`, `CLONE_TIMEOUT_SECONDS` | worker | 24 h, 3, 180 |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_DAILY_TOKEN_BUDGET` | worker | off; any OpenAI-compatible endpoint |
| `SKIP_GITHUB_CHECK` | api | dev only |

## Local stack

```sh
docker compose up --build --scale worker=3
curl -X POST localhost:8000/api/wrapped -H 'content-type: application/json' -d '{"repo":"onedr0p/home-ops"}'
curl 'localhost:8000/api/wrapped/onedr0p/home-ops?year=2026'
```
