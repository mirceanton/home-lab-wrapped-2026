# Wrapped JSON (schema 1)

Produced by `wrapped.engine.report()`, cached by the API, consumed by the web player.
See `web/demo/mirceanton_home-ops.json` for a real example.

| Field | Meaning | Card |
|---|---|---|
| `repo`, `year` | `owner/name`, calendar year | intro |
| `totals.commits / bot_commits / ai_commits / human_commits / bot_share / authors` | non-merge commits in the year; bots = author matches `[bot]`, renovate, dependabot, flux...; ai = coding agents (Claude, Copilot, Cursor Agent...), counted in neither bots nor humans | total plays |
| `you.name / commits / active_days / longest_streak` | "you" = the human (not bot, not AI agent) with the most commits; spellings differing only by case are merged | intro, streak |
| `top_artists[] {name, commits, bot, ai}` | top 5 authors, bots and AI agents included | top artist |
| `top_artist_is_bot` | true when a bot or AI agent out-committed every human | "your top artist wasn't you" |
| `top_genres[] {name, commits}` | your commits per namespace folder; empty when the repo has no namespace level | top genres |
| `on_repeat[] {app, commits}` | apps you touched most | on repeat |
| `most_bumped[] {app, commits}` | apps bots touched most | bot's favourites |
| `top_deps[] {name, updates}` | names from bot commit subjects ("update X") | most played by the bot |
| `apps` | `null` when we can't read the repo's layout (no Kubernetes apps found, or most of them moved somewhere we can't follow). `on_repeat`, `most_bumped` and `top_genres` are empty then, and the player skips all four cards | |
| `apps.start / end / tried / survivors / new / removed` | app counts: `start` / `end` on 1 Jan and 31 Dec, `tried` = every app present at any point in the year (the year is replayed commit by commit), `new` = in `end` but not `start`, `removed` = tried but gone by 31 Dec. An app is a folder with a ks.yaml (under `apps/` when there is one), a HelmRelease, or failing those a chart, a plain workload or `<app>/<app>.yaml`; one per name, wherever it lives, so moving it is neither new nor removed. `*-crds` and namespace wrappers (`*-system`) are dropped, what's nested in another app's folder is part of that app, and `foo-*` satellites (`foo-operator`, `foo-keys`...) fold into `foo` when it is deployed. A renamed app is one app under its newest name: it left in the same commit a similar one arrived, with the same words in its name (`mcp-flux` / `flux-mcp`, `jellyseerr` / `seerr`) or most of its files unchanged. Replacing plex with jellyfin is a removal | new releases / skipped tracks |
| `apps.rebuilt` | fewer than 30% of today's apps existed on 1 Jan, so treat "new" as "rebuilt" | "you rebuilt everything" |
| `apps.new_sample[] / removed_sample[]` | up to 24 names each; removed ones sorted by your commits on them, most first | logo walls, DELETED stamps on on-repeat |
| `night_owl.commits / pct / latest {time,date,subject}` | your commits 00:00 to 04:59 author-local time | night owl |
| `peak {day, hour, commits}` | busiest weekday + hour slot | peak listening |
| `busiest_month {month, commits}`, `months[12]`, `hours[24]` | your commits by month / hour | charts |
| `weekend_pct` | share of your commits on Sat/Sun | |
| `habits.early_pct / office_pct / short_pct / fix_pct` | share of your commits from 05:00 to 07:59, on weekdays 09:00 to 17:59, with a message of 12 characters or fewer, and with a message that says fix | listening personality |
| `habits.top_message {text, commits}` | your most used commit message | listening personality |
| `habits.focus {ai, observability, media, plumbing}` | share of your commits that touched an app of that kind (plumbing = cluster, network, storage, certs, DNS); themes you never touched are missing | listening personality |
| `habits.uninstalled_pct` | share of the tried apps that you removed, not counting apps that left in a commit that removed five or more: that's a cluster split or a rebuild. `null` when `apps` is | listening personality |

Nullable: `apps`, `habits.top_message`, `you.name`, `night_owl.latest`, `peak`, `peak_hour`, `busiest_month` (empty year, except `apps`).

## `copy` block

Added by the worker (and the CLI) after the stats, from the handmade library in `src/wrapped/library.json`.
Each slot has a few options; the repo and year decide which one shows, so a re-run says the same thing.
The words are ours but the names in them come from the repo, so render as text only here too.
Everything is settled here: the player draws what it says and decides nothing. `web/legacy.js` brings reports
cached before `copy.kinds` (and before `copy`, when there was a `personality {name, why}` instead) into this shape.

| Field | Meaning |
|---|---|
| `copy.persona {id, name, why, art}` | the listening personality that fits best. `art` is its animation: `owl`, or a scene in `web/personas/`; missing on the fallback. `fallback: true` when nothing stood out |
| `copy.persona.live` | `true` when that fallback was replaced by `ai.persona`, name and why included (no `id`). Its emblem is `ai.persona.art`, which can arrive later |
| `copy.lines.{total, top_artist, genres, on_repeat, bot_favourite, apps, night_owl, peak, summary}` | one caption per card, each ≤ 140 chars; missing when no line fits the numbers. Backticks mark code |
| `copy.kinds.{card}` | what a line is, when it isn't a plain caption. `placing` (`top_artist`): where you came and out of how many, separated by a newline and staged one after the other. `aside` (`night_owl`): goes next to the time of the latest commit. Never look at the words for this |
| `copy.genres {raw: friendly}` | genre names for `top_genres[].name`: the library's, then `ai.genres`. Missing when neither has one |

## Optional `ai` block

Present only when the worker has an LLM key configured and the call succeeded. Every string is
model output from stranger-supplied data: render as text only (never innerHTML), and fall back to
the deterministic fields when a key is missing.

| Field | Meaning |
|---|---|
| `ai.persona {name, why}` | only when no handmade persona fits (`copy.persona.fallback`) |
| `ai.persona.art {palette, shapes, motion}` | emblem recipe from `LLM_ART_MODEL`, validated by `enrich.clean_art`, drawn by `web/art.js` |
| `art_status` | `pending` while the worker is still generating the art, then `done` or `failed`; absent when art is off |
| `art_model` | Model that drew the persona art (`LLM_ART_MODEL`); absent when art is off |
| `ai.genres {raw: friendly}` | genre names for the namespaces the library doesn't know; already in `copy.genres` |
| `ai.lines` | captions; only in reports cached before `copy` existed |
