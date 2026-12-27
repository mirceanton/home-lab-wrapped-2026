// The handmade persona animations: one module per scene in personas/, drawn as inline SVG and moved
// by one GSAP timeline. library.json lists which scenes a persona can get; the report says which one.
// A scene's start frame is mostly empty, so it only goes on stage when GSAP is there to play it, or
// to jump to its last frame for reduced motion and link previews. Until then the holder keeps
// whatever emblem buildCards() put in it.
import { svg } from "./personas/kit.js";

const SCENE_ID = /^\d\d[a-z]-[a-z]+$/;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FILLER = ["grafana", "cilium", "cert-manager", "volsync"]; // for repos with fewer apps than a scene has spots
const START = 0.2; // the card is still wiping in

const loaded = new Map();
const holders = new WeakMap();

// Fetch the scene before its story starts. Without it the card shows an emblem instead.
export async function loadScene(id) {
  if (typeof id !== "string" || !SCENE_ID.test(id) || loaded.has(id)) return;
  try {
    loaded.set(id, (await import(`./personas/${id}.js`)).default);
  } catch (error) {
    console.warn(`No persona scene ${id}`, error);
  }
}

// Names come from the repo: letters, digits and a little punctuation is all a scene ever sees.
const plain = (value) => (typeof value === "string" ? value.replace(/[^\p{L}\p{N}\p{Emoji_Presentation} ._:()/+-]/gu, "").trim() : "");
const whole = (value) => (Number.isSafeInteger(value) && value > 0 ? value : 0);
const names = (list) => (Array.isArray(list) ? list.map(plain).filter(Boolean) : []);

function sceneData(report) {
  const removed = names(report.apps?.removed_sample);
  const [app = "homelab", ...others] = names(report.on_repeat?.map?.((entry) => entry?.app));
  const running = [...others.filter((name) => !removed.includes(name)), ...names(report.apps?.new_sample), ...FILLER];
  const message = report.habits?.top_message;
  const months = MONTHS.map((_, i) => whole(report.months?.[i]));
  return {
    app,
    removed,
    kept: [...new Set(running)].filter((name) => name !== app).slice(0, 4),
    streak: whole(report.you?.longest_streak),
    months,
    month: MONTHS.indexOf(report.busiest_month?.month) + 1 || months.indexOf(Math.max(...months)) + 1,
    message: plain(message?.text) || "wip",
    messageCount: whole(message?.commits),
  };
}

// Reserve the holder for a scene. False when there is no such scene.
export function reserve(holder, id, report) {
  if (!loaded.has(id)) return false;
  holders.set(holder, { scene: loaded.get(id), data: sceneData(report) });
  holder.classList.add("scene-art");
  return true;
}

// Draw the scene from scratch and play it, or show its last frame. The timeline is ours, not the
// card's: when the card leaves, it is paused where it is, so the outgoing copy looks the same.
export function stage(gsap, card, still) {
  const holder = card.querySelector(".scene-art");
  const entry = holder && holders.get(holder);
  if (!entry) return null;
  const { scene, data } = entry;
  const node = svg(scene.draw(data));
  node.classList.add("persona-scene");
  holder.replaceChildren(node);
  const tl = gsap.timeline({ paused: true });
  scene.play(tl, (selector) => node.querySelectorAll(selector), data);
  if (still) tl.progress(1);
  else tl.progress(0).delay(START).restart(true);
  return tl;
}
