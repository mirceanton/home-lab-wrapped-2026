import { buildCards, element, label, replaceArt } from "./cards.js";
import { animateCard, transition } from "./motion.js";
import { loadScene, stage } from "./personas.js";

const POLL_DELAY = 2_000;
const POLL_TIMEOUT = 5 * 60_000;
const CARD_DURATION = 5_000;
const API = "/api/wrapped";
const LOADING_STEPS = new Map([
  ["cloning", "Cloning your history…"],
  ["crunching", "Counting every bot play…"],
  ["writing", "Pressing the vinyl…"],
  ["retrying", "Hiccup, trying again…"],
]);

const byId = (id) => document.getElementById(id);
const landing = byId("landing");
const loading = byId("loading");
const player = byId("player");
const form = byId("repo-form");
const repoInput = byId("repo");
const formError = byId("form-error");
const loadingTitle = byId("loading-title");
const loadingStatus = byId("loading-status");
const scene = byId("scene");
const sceneStatus = byId("scene-status");
const previous = byId("previous");
const next = byId("next");
const autoplay = byId("autoplay");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const shareButton = byId("share");
const toast = byId("toast");
const SHARE_TAG = "@mirceanton";
// ?render=png|video is used by the renderer service: no chrome, and window.__wrapped (see below).
const RENDER = new URLSearchParams(location.search).get("render");
if (RENDER === "png" || RENDER === "video") document.body.dataset.render = RENDER;

let activeRequest;
let cards = [];
let segments = [];
let index = 0;
let paused = motion.matches;
let elapsed = 0;
let startedAt; // when the card came up, on the clock tick() gets
let frame;
let entrance;
let act; // the persona scene on stage
let current;
let toastTimer;
let videoWarmed = "";

function show(panel) {
  for (const section of [landing, loading, player]) section.hidden = section !== panel;
  document.body.dataset.screen = panel.id;
}

function renderChapters(identity) {
  byId("rail-repo").textContent = `${identity.repo} · ${identity.year}`;
  byId("chapters").replaceChildren(...cards.map((card, position) => {
    const item = element("li");
    const button = element("button", "chapter", card.name);
    button.type = "button";
    button.addEventListener("click", () => showCard(position));
    item.append(button);
    return item;
  }));
}

function formMessage(message, invalid = false) {
  formError.textContent = message;
  if (invalid) {
    repoInput.setAttribute("aria-invalid", "true");
    repoInput.setAttribute("aria-describedby", "form-error");
  } else {
    repoInput.removeAttribute("aria-invalid");
    repoInput.removeAttribute("aria-describedby");
  }
}

function normalizeRepo(value) {
  let slug = value.trim();
  if (/^(?:www\.)?github\.com\//i.test(slug)) slug = `https://${slug}`;
  if (/^https?:\/\//i.test(slug)) {
    if (!URL.canParse(slug)) return null;
    const url = new URL(slug);
    if (!/^(www\.)?github\.com$/.test(url.hostname) || url.username || url.password || url.port) {
      return null;
    }
    slug = url.pathname.slice(1);
  }
  slug = slug.replace(/\/$/, "").replace(/\.git$/i, "");
  const match = /^([a-z\d][a-z\d-]{0,38})\/([a-z\d_.-]{1,100})$/i.exec(slug);
  if (!match || match[2] === "." || match[2] === "..") return null;
  return slug;
}

function parseYear(value) {
  return /^[1-9]\d{3}$/.test(String(value)) ? Number(value) : null;
}

function detail(body) {
  if (Array.isArray(body?.detail)) {
    return body.detail.map((item) => label(item?.msg)).filter(Boolean).join(" ");
  }
  return label(body?.detail) || label(body?.error);
}

async function requestJSON(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { cache: "no-store", ...options });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Couldn’t connect. Check your connection and try again.");
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(detail(body) || `The server returned HTTP ${response.status}. Try again.`);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("The server returned an unreadable Wrapped.");
  }
  return body;
}

function waitForPoll(signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, POLL_DELAY);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
  });
}

function updateLoading(body) {
  const title = LOADING_STEPS.get(body.step)
    ?? (body.status === "queued" ? "Waiting for a worker…" : "Digging through commits…");
  if (loadingTitle.textContent !== title) loadingTitle.textContent = title;
  const { position } = body;
  const message = Number.isSafeInteger(position) && position >= 0 ? `You're #${position} in the queue` : "";
  if (loadingStatus.textContent !== message) loadingStatus.textContent = message;
}

async function fetchWrapped(repo, year, signal) {
  const submit = () => requestJSON(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ repo, year }),
    signal,
  });
  let body = await submit();
  let resubmitted = false;
  while (true) {
    signal.throwIfAborted();
    if (body.status === "failed") throw new Error(label(body.error) || "This Wrapped couldn’t be built.");
    if (body.status === "done") {
      const report = body.result;
      if (!report || typeof report !== "object" || Array.isArray(report)) {
        throw new Error("The server returned an unreadable Wrapped.");
      }
      return report;
    }
    repo = normalizeRepo(label(body.repo)) || repo;
    year = parseYear(body.year) || year;
    if (body.status === "unknown") {
      if (resubmitted) throw new Error("We couldn’t find your Wrapped. Start it again in a moment.");
      resubmitted = true;
      updateLoading({ status: "queued", step: "retrying" });
      body = await submit();
      continue;
    }
    if (body.status !== "queued" && body.status !== "running") {
      throw new Error(detail(body) || "The server returned an unexpected Wrapped status.");
    }
    updateLoading(body);
    await waitForPoll(signal);
    const path = repo.split("/").map(encodeURIComponent).join("/");
    body = await requestJSON(`${API}/${path}?year=${year}`, { signal });
  }
}

async function start({ rawRepo, rawYear = new Date().getFullYear(), demo, startCard = 0 }) {
  activeRequest?.abort();
  activeRequest = null;
  formMessage("");

  let repo;
  let year;
  if (demo !== undefined) {
    if (!/^[\w.-]{1,150}$/.test(demo)) {
      formMessage("Choose a valid demo.");
      return;
    }
  } else {
    repoInput.value = rawRepo;
    repo = normalizeRepo(rawRepo);
    if (!repo) {
      formMessage("Enter a public GitHub repository URL or owner/name.", true);
      repoInput.focus();
      return;
    }
    year = parseYear(rawYear);
    if (!year) {
      formMessage("Choose a four-digit year.");
      repoInput.focus();
      return;
    }
  }

  const request = new AbortController();
  const { signal } = request;
  activeRequest = request;
  loadingTitle.textContent = demo === undefined ? "Cloning your history…" : "Loading the demo…";
  loadingStatus.textContent = "";
  show(loading);
  loadingTitle.focus();

  const timeout = demo === undefined ? setTimeout(() => {
    request.abort(new Error("Your Wrapped is taking longer than five minutes. Try again in a moment."));
  }, POLL_TIMEOUT) : undefined;

  try {
    let report;
    if (demo === undefined) {
      report = await fetchWrapped(repo, year, signal);
    } else {
      try {
        report = await requestJSON(`./demo/${encodeURIComponent(demo)}.json`, { signal });
      } catch (error) {
        if (error.name === "AbortError") throw error;
        throw new Error("Couldn’t load that demo.");
      }
    }
    signal.throwIfAborted();

    const identity = {
      repo: normalizeRepo(label(report.repo)) || repo,
      year: parseYear(report.year) || year,
      demo: demo !== undefined,
    };
    if (!identity.repo || !identity.year) throw new Error("This Wrapped is missing its repository or year.");
    await loadScene(report.copy?.persona?.art);
    signal.throwIfAborted();
    play(report, identity, startCard);
    if (demo === undefined && !RENDER && report.art_status === "pending") waitForArt(identity);
  } catch (error) {
    if (activeRequest !== request) return;
    show(landing);
    formMessage((signal.aborted ? signal.reason : error).message || "Something went wrong. Try again.");
    repoInput.focus();
  } finally {
    clearTimeout(timeout);
    if (activeRequest === request) activeRequest = null;
  }
}

function stopTicking() {
  cancelAnimationFrame(frame);
  frame = undefined;
  startedAt = undefined;
}

function updateAutoplay() {
  const last = index === cards.length - 1;
  autoplay.hidden = last;
  autoplay.setAttribute("aria-label", paused ? "Resume autoplay" : "Pause autoplay");
  autoplay.firstElementChild.className = `icon ${paused ? "icon-play" : "icon-pause"}`;
}

function tick(timestamp) {
  startedAt ??= timestamp - elapsed;
  elapsed = timestamp - startedAt;
  if (!motion.matches) segments[index].style.transform = `scaleX(${Math.min(1, elapsed / CARD_DURATION)})`;
  if (elapsed >= CARD_DURATION) {
    const due = startedAt + CARD_DURATION;
    showCard(index + 1);
    // The next tick starts its clock, which is a frame late. A visitor can't tell, but in the video every
    // card would last a frame too long.
    if (RENDER === "video") startedAt = due;
  } else {
    frame = requestAnimationFrame(tick);
  }
}

function schedule() {
  stopTicking();
  if (!player.hidden && !paused && !document.hidden && index < cards.length - 1) {
    frame = requestAnimationFrame(tick);
  }
}

function leaveCard() {
  act?.pause();
  act = undefined;
  entrance?.revert();
  entrance = undefined;
}

function showCard(target) {
  leaveCard();
  const gsap = window.gsap;
  const animated = Boolean(gsap) && !motion.matches;
  const wipe = animated && player.dataset.theme && target !== index
    ? transition(gsap, player, cards[target].theme) : null;
  index = target;
  elapsed = 0;
  const card = cards[index];
  const last = index === cards.length - 1;
  const focused = document.activeElement;
  player.dataset.theme = card.theme;
  document.body.dataset.theme = card.theme;
  byId("chapters").querySelectorAll(".chapter").forEach((chapter, position) => {
    if (position === index) chapter.setAttribute("aria-current", "step");
    else chapter.removeAttribute("aria-current");
  });
  scene.replaceChildren(card.node);
  scene.scrollTop = 0;
  previous.disabled = index === 0;
  next.disabled = last;
  if ((previous.disabled && focused === previous) || (last && (focused === next || focused === autoplay))) {
    scene.focus({ preventScroll: true });
  }
  byId("position").textContent = `${index + 1} / ${cards.length}`;
  sceneStatus.textContent = `Card ${index + 1} of ${cards.length}. ${card.name}.`;
  segments.forEach((segment, position) => {
    segment.style.transform = `scaleX(${position < index || last ? 1 : 0})`;
  });
  updateAutoplay();
  act = gsap ? stage(gsap, card.node, !animated) : null;
  wipe?.();
  if (animated) entrance = animateCard(gsap, card, player);
  if (index >= VIDEO_WARM_CARD) warmVideo();
  schedule();
}

// The worker queues the video as soon as a Wrapped is done, so this is a no-op for fresh ones. It
// covers Wrappeds whose video expired from the bucket: queue it on the first card.
const VIDEO_WARM_CARD = 0;
function warmVideo() {
  if (RENDER || !current || current.demo) return;
  const key = `${current.repo}/${current.year}`;
  if (videoWarmed === key) return;
  videoWarmed = key;
  const path = current.repo.split("/").map(encodeURIComponent).join("/");
  fetch(`/s/${path}/${current.year}/wrapped.mp4/warm`, { method: "POST", keepalive: true }).catch(() => {});
}

// Persona art is generated after the Wrapped is ready. Poll for it quietly while the story plays;
// until it lands (or if it never does) the card shows a fixed fallback emblem.
let artWatch = 0;
async function waitForArt({ repo, year }) {
  const watch = ++artWatch;
  const path = repo.split("/").map(encodeURIComponent).join("/");
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    if (watch !== artWatch || player.hidden) return;
    let body;
    try {
      body = await requestJSON(`${API}/${path}?year=${year}`);
    } catch {
      continue;
    }
    if (watch !== artWatch) return;
    const result = body?.status === "done" ? body.result : null;
    if (!result || result.art_status === "pending") continue;
    const svg = result.art_status === "done" ? replaceArt(cards, result.ai?.persona?.art) : null;
    if (svg && cards[index]?.theme === "personality") entrance?.addArt?.(svg);
    return;
  }
}

function play(report, identity, startCard = 0) {
  artWatch++;
  current = identity;
  shareButton.hidden = Boolean(identity.demo);
  cards = buildCards(report, identity);
  paused = motion.matches || RENDER === "png";
  segments = cards.map(() => element("i"));
  byId("progress").replaceChildren(...segments.map((fill) => {
    const track = element("span");
    track.append(fill);
    return track;
  }));
  renderChapters(identity);
  show(player);
  delete player.dataset.theme;
  showCard(startCard < cards.length ? startCard : 0);
  scene.focus({ preventScroll: true });
  if (RENDER) stateFacts();
}

// All the renderer knows about the player (src/wrapped/player.py), described in README.md. It appears
// once the story is on screen with the fonts of every card loaded.
async function stateFacts() {
  await Promise.allSettled([...document.fonts].map((font) => font.load()));
  window.__wrapped = {
    ready: true,
    count: cards.length,
    lastCardAt: ((cards.length - 1) * CARD_DURATION) / 1000,
    get index() { return index; },
    get colors() {
      const style = getComputedStyle(player);
      return { background: style.background, color: style.color, "--accent": style.getPropertyValue("--accent") };
    },
  };
}

function say(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  if (message) toastTimer = setTimeout(() => { toast.textContent = ""; }, 5_000);
}

// Shares a link to the card on screen. /s/... is served by the api: it answers crawlers with a
// preview image of that card (rendered into the media bucket) and sends people on to the player.
async function shareCard() {
  if (!current || current.demo) return;
  const { repo, year } = current;
  const path = repo.split("/").map(encodeURIComponent).join("/");
  const url = new URL(`/s/${path}/${year}/${index}`, location.origin);
  // Start rendering the preview now so it's ready by the time anyone's crawler asks for it.
  fetch(`${url.pathname}/warm`, { method: "POST", keepalive: true }).catch(() => {});
  const title = `${repo} · ${year} Homelab Wrapped`;
  const text = `My ${year} Homelab Wrapped. Make yours and tag ${SHARE_TAG}`;
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url: url.href });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url.href}`);
    say("Link copied.");
  } catch {
    say(url.href);
    getSelection()?.selectAllChildren(toast);
  }
}

function move(direction) {
  const target = index + direction;
  if (target >= 0 && target < cards.length) showCard(target);
}

function returnToForm() {
  activeRequest?.abort();
  activeRequest = null;
  stopTicking();
  leaveCard();
  const url = new URL(location.href);
  for (const key of ["demo", "repo", "year", "card"]) url.searchParams.delete(key);
  history.replaceState(null, "", url);
  delete document.body.dataset.theme;
  show(landing);
  repoInput.focus();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  start({ rawRepo: repoInput.value });
});
repoInput.addEventListener("input", () => formMessage(""));
byId("cancel").addEventListener("click", returnToForm);
byId("close").addEventListener("click", returnToForm);
byId("rail-new").addEventListener("click", returnToForm);
shareButton.addEventListener("click", shareCard);
previous.addEventListener("click", () => move(-1));
next.addEventListener("click", () => move(1));
autoplay.addEventListener("click", () => {
  paused = !paused;
  updateAutoplay();
  schedule();
});
document.addEventListener("visibilitychange", schedule);
motion.addEventListener("change", () => {
  if (player.hidden || !motion.matches) return;
  paused = true;
  act?.progress(1).pause();
  leaveCard();
  updateAutoplay();
  schedule();
});

player.addEventListener("click", (event) => {
  if (event.target.closest("button, a, input, select, .toast") || getSelection()?.toString()) return;
  const { left, width } = player.getBoundingClientRect();
  move(event.clientX < left + width * .38 ? -1 : 1);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && (!player.hidden || !loading.hidden)) {
    returnToForm();
    return;
  }
  if (player.hidden || event.target.closest("input, select, textarea")) return;
  if (event.key === " " && !event.target.closest("button, a")) {
    event.preventDefault();
    autoplay.click();
    return;
  }
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  }
});

// GSAP loads async. The renderer needs it, for the motion or for the last frame of a persona scene, but
// a blocked or slow CDN only costs the motion. The page's load event waits for the script, loaded or
// failed, so it also covers a script that failed before this ran. AbortSignal.timeout covers one that
// never answers: it runs in real time, where setTimeout stands still on the video's clock.
const GSAP_WAIT = 10_000;
function gsapLoaded() {
  if (window.gsap || document.readyState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    window.addEventListener("load", resolve, { once: true });
    AbortSignal.timeout(GSAP_WAIT).addEventListener("abort", resolve, { once: true });
  });
}

const params = new URLSearchParams(location.search);
(RENDER ? gsapLoaded() : Promise.resolve()).then(() => {
  if (params.has("demo")) start({ demo: params.get("demo") });
  else if (params.has("repo")) {
    const card = Number.parseInt(params.get("card") ?? "0", 10);
    start({
      rawRepo: params.get("repo"),
      rawYear: params.get("year") ?? new Date().getFullYear(),
      startCard: Number.isSafeInteger(card) && card > 0 ? card : 0,
    });
  }
});
