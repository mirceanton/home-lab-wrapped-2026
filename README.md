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
