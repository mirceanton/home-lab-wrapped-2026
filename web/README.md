# Homelab Wrapped web player

Serve this directory over HTTP. The player runs directly in the browser with no build step and uses local fonts. Card and chart entrances use GSAP 3.15.1 with Subresource Integrity. Playback and navigation work without those entrances if the script fails to load. The summary preview and 1080 × 1350 PNG export use the same Canvas drawing. [GSAP on cdnjs](https://cdnjs.com/libraries/gsap/3.15.1)

## Run locally

Run this from the repository root.

```sh
python3 -m http.server 8080 --directory web
```

The demos play the reports in `demo/` without the API. Use `?demo=mirceanton_home-ops` for a standard report and `?demo=ai-sample` for the Mircea report with an AI persona and AI captions, as cached before the library existed. [Standard demo](http://localhost:8080/?demo=mirceanton_home-ops) · [AI demo](http://localhost:8080/?demo=ai-sample)

Use the left or right side of the story, the arrow buttons, or the arrow keys to navigate. Autoplay advances every five seconds until the summary. Use the center button to pause or resume. Reduced-motion mode starts paused and skips animated transitions. Share links such as `/?repo=owner/name&year=2026&card=3` open the repository's Wrapped automatically, starting at that card. The Share button in the header shares the card on screen as `/s/owner/name/2026/3`, served by the renderer so it has a link preview. It uses the native share sheet where available and copies the link elsewhere. The summary card's "Download video" fetches `/s/owner/name/2026/wrapped.mp4`. Neither is available for `?demo=` runs.

## Render mode

`?render=png|video` is for the renderer, and `src/wrapped/player.py` is the only code that uses it. It hides the controls, adds a footer, and waits up to ten seconds for GSAP before the story starts. `png` stays on the card in `card`; `video` plays, on the renderer's own clock (`src/wrapped/clock.js`). Once the story is on screen and its fonts are loaded, the player states the facts the renderer needs in `window.__wrapped`:

| Field | Meaning |
|---|---|
| `ready` | always `true`: the object only exists once there is something to capture |
| `count` | the number of cards |
| `index` | the card on screen, from 0 |
| `lastCardAt` | seconds from the start until autoplay reaches the last card, where the story stays |
| `colors` | `background`, `color` and `--accent` of the card on screen, as style properties |

Change timing or colours here freely. To rename or drop a field, change `player.py` with it, and deploy the web image first.

## API contract

Requests go to the same origin. The form accepts a GitHub repository URL or `owner/name` and sends the normalized `owner/name` with the current year from the browser's local clock. Existing shared links retain their specified year.

The [Git logo](https://git-scm.com/community/logos) is by Jason Long and is licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The SVG is sourced from [Authentic Brand Logos](https://www.svgnexus.com/en/icons/authentic-brand-logos/git).

- Submit with `POST /api/wrapped`, `Content-Type: application/json`, and body `{"repo":"owner/name","year":2026}`.
- Job responses include `status`, `repo`, and `year`. A cached POST returns HTTP 200 with `status: "done"` and the report in `result`. [Report schema](../docs/schema.md)
- A pending POST returns HTTP 202. The player polls `GET /api/wrapped/{owner}/{name}?year=YYYY` every two seconds using the returned repository and year. GET reports job status in its HTTP 200 body. A queued job may include a numeric `position`. Running jobs report `step` as `cloning`, `crunching`, or `writing`. A queued job with `step: "retrying"` is being retried by the worker.
- `done` starts the story from `result`. `failed` stops polling and shows `error`. If GET returns `unknown`, the player submits the job once more. A second `unknown` shows an error. The player times out after five minutes, including the resubmission. Cancel stops the browser's requests.
- The player surfaces JSON `detail` on HTTP errors, including 400, 404, 413, 429, 502, and 503.

### Card copy

- `copy` holds the captions (`copy.lines`) and genre names (`copy.genres`) picked from the handmade library in `src/wrapped/library.json`, with the gaps filled by the LLM. Add or change lines there, not in the player. The raw namespace always shows under its name.
- `copy.kinds` says which lines are more than a caption: a `placing` ("You came 2nd… / Out of 2.") is staged in two lines with a trophy under a bot top artist, and an `aside` ("← late, or early?") sits next to the time of the latest-night commit. Rewording a line in the library never changes where it goes.
- `legacy.js` turns the copy of reports cached before `copy.kinds` into the current shape, so the cards only know one.
- `copy.persona` is the listening personality, with the `art` that goes with it: `owl` is the owl from the Short, anything else is a scene in `personas/`. Each scene is one module with a drawing and a GSAP timeline ([how to write one](personas/kit.js)). To add one, put its name in a persona's `art` in `library.json`. Reduced motion and link previews show the scene's last frame. A live persona (`copy.persona.live`) gets the emblem in `ai.persona.art`, or one of the fixed ones in `art.js`.
- The player renders all of it as plain text, capped at 140 characters each. A card whose line is missing, empty, or not a string goes without.

### Cards

`cards.js` lists the cards in story order. The cards are in `cards/`, a few per file: `opening.js`, `lists.js`, `habits.js` and `closing.js`, with the shared bits of DOM in `cards/kit.js`. A card is one object that has everything about it: `draw()` returns its parts by name, `play()` animates those same parts with the moves from `motion.js`, and `wipe` is how it comes in. What `draw()` returns has to look finished by itself: without GSAP or with reduced motion nothing else runs. A card without a `play` or a `wipe` stops the player from loading, so it can't go unnoticed.

To add one, write it, add it to the list in `cards.js`, and give its `theme` colours in `styles.css`.

## Container

Run this from the repository root.

```sh
docker build -t homelab-wrapped-web web
```

The unprivileged NGINX 1.31.7 Alpine image serves the player on port 8080. In production the gateway routes `/api/` straight to the api Service, so the image's `nginx.conf` only serves static files and starts without any backend. For local runs, mount `nginx.dev.conf` over `/etc/nginx/conf.d/default.conf`; it also proxies `/api/` to `http://api:8000`. It serves a Content Security Policy that allows local scripts and cdnjs, compresses JavaScript, CSS, and JSON with gzip, and caches assets and fonts for 30 days.
