import { C, at, box, mono, display } from "./kit.js";

// A wall of dashboard panels powers on one by one, every chart alive. The big one in the middle loads, and loads: "No data".
const ID = "09b";
const BIG = { x: 39, y: -2, w: 82, h: 62 };
// Clockwise from the top left, which is also the order they power on. h: 30 on every row, 4 between panels.
const PANELS = [
  { x: -10, y: -36, w: 45, h: 30, fill: C.lime, kind: "area" },
  { x: 39, y: -36, w: 39, h: 30, fill: C.orange, kind: "gauge", swing: [-62, 20, -8, 48, 30, 62] },
  { x: 82, y: -36, w: 39, h: 30, fill: C.paper, kind: "bars" },
  { x: 125, y: -36, w: 45, h: 30, fill: C.pink, kind: "line" },
  { x: 125, y: -2, w: 45, h: 29, fill: C.yellow, kind: "heat" },
  { x: 125, y: 31, w: 45, h: 29, fill: C.lime, kind: "rows" },
  { x: 125, y: 64, w: 45, h: 30, fill: C.orange, kind: "area" },
  { x: 82, y: 64, w: 39, h: 30, fill: C.yellow, kind: "donut" },
  { x: 39, y: 64, w: 39, h: 30, fill: C.pink, kind: "gauge", swing: [40, -50, 10, -30, 22, -12] },
  { x: -10, y: 64, w: 45, h: 30, fill: C.paper, kind: "line" },
  { x: -10, y: 31, w: 45, h: 29, fill: C.orange, kind: "bars" },
  { x: -10, y: -2, w: 45, h: 29, fill: C.teal, kind: "uptime" },
];
const WAVE = [9, 14, 11, 17, 12, 6, 13, 18, 10, 15, 7, 12, 19, 11, 14, 8, 16, 12, 9, 15, 11, 18, 13];
const BARS = [0.45, 0.8, 0.6, 1, 0.35, 0.7];

const wave = (p) => WAVE.map((v, i) => `${p.x + i * 6.4},${p.y + p.h - 1 - v}`).join(" ");
const charts = {
  area: (p) => `<g class="slide"><polygon points="${p.x},${p.y + p.h} ${wave(p)} ${p.x + 22 * 6.4},${p.y + p.h}" fill="${C.ink}"/></g>`,
  line: (p) => `<g class="slide"><polyline points="${wave(p)}" fill="none" stroke="${C.ink}" stroke-width="3" stroke-linejoin="round"/></g>`,
  gauge: (p) => {
    const cx = p.x + p.w / 2, cy = p.y + p.h - 7;
    return `<path d="M${cx - 13} ${cy}a13 13 0 0 1 26 0" fill="none" stroke="${C.ink}" stroke-width="5"/>
      <g class="needle">${box(cx - 1.1, cy - 12, 2.2, 12, C.paper, 1.1)}</g><circle cx="${cx}" cy="${cy}" r="3" fill="${C.paper}"/>`;
  },
  bars: (p) => { const step = (p.w - 7) / 6; return BARS.map((v, i) => `<g class="bar">${box(p.x + 4.4 + i * step, p.y + p.h - 4 - v * 20, step - 1.8, v * 20, C.ink, 1)}</g>`).join(""); },
  rows: (p) => [30, 21, 26].map((w, i) => `<g class="row">${box(p.x + 5, p.y + 5 + i * 7, w, 4.6, C.ink, 1)}</g>`).join(""),
  heat: (p) => Array.from({ length: 24 }, (_, i) => `<rect class="cell" x="${p.x + 4.7 + (i % 6) * 6.1}" y="${p.y + 3.2 + Math.floor(i / 6) * 5.9}" width="5" height="4.8" rx="1" fill="${C.ink}" opacity="${[1, 0.25, 0.6][(i * 5 + Math.floor(i / 6)) % 3]}"/>`).join(""),
  uptime: (p) => Array.from({ length: 9 }, (_, i) => `<g class="tick">${box(p.x + 4.6 + i * 4.1, p.y + 6, 2.9, p.h - 12, i === 6 ? C.pink : C.paper, 1.2)}</g>`).join(""),
  donut: (p) => { const cx = p.x + p.w / 2, cy = p.y + p.h / 2; return `<g class="donut"><circle cx="${cx}" cy="${cy}" r="8.6" fill="none" stroke="${C.ink}" stroke-width="5.6"/>
      <path d="M${cx} ${cy - 8.6}a8.6 8.6 0 0 1 8.6 8.6" fill="none" stroke="${C.pink}" stroke-width="5.6"/></g>`; },
};
const mid = (p) => [p.x + p.w / 2, p.y + p.h / 2];

const panel = (p, i) => `<g class="panel" data-i="${i}">${box(p.x, p.y, p.w, p.h, C.ink, 3)}<circle cx="${p.x + p.w - 4}" cy="${p.y + p.h - 4}" r="1.1" fill="${C.pink}"/>
  <clipPath id="c${ID}-${i}">${box(p.x, p.y, p.w, p.h, "#000", 3)}</clipPath>
  <g clip-path="url(#c${ID}-${i})"><g class="p-screen">${box(p.x - 0.2, p.y - 0.2, p.w + 0.4, p.h + 0.4, p.fill, 3)}${charts[p.kind](p)}</g></g></g>`;

export default {
  draw: () => {
    const [cx, cy] = mid(BIG);
    return `${PANELS.map(panel).join("")}
    <g class="big">${box(BIG.x, BIG.y, BIG.w, BIG.h, C.ink, 4)}
      <g class="load">${box(cx - 28, cy - 4, 56, 8, C.deep, 4)}<clipPath id="c${ID}-load">${box(cx - 28, cy - 4, 56, 8, "#000", 4)}</clipPath>
        <g clip-path="url(#c${ID}-load)"><g class="fill">${box(cx - 28, cy - 4, 56, 8, C.lime, 4)}</g></g></g>
      <clipPath id="c${ID}-big">${box(BIG.x, BIG.y, BIG.w, BIG.h, "#000", 4)}</clipPath>
      <g clip-path="url(#c${ID}-big)"><g class="bigscreen">${box(BIG.x, BIG.y, BIG.w, BIG.h, C.paper, 4)}
        ${[0, 1, 2, 3].map((i) => box(BIG.x + 7, BIG.y + 18 + i * 12, BIG.w - 14, 1, "#e2d8ee", 0.5)).join("")}
        ${mono(BIG.x + 7, BIG.y + 11, 6.4, "is it healthy?", "#7a68a0")}
        <g class="none">${box(cx - 34, cy - 7, 68, 20, C.paper, 0)}${display(cx, cy + 10.6, 18, "No data", C.ink, 'text-anchor="middle" letter-spacing="-0.7"')}</g></g></g></g>`;
  },

  play(tl, $) {
    const [cx, cy] = mid(BIG);
    const panels = $(".panel"), screens = $(".p-screen"), [big] = $(".big"), [bigscreen] = $(".bigscreen"), [fill] = $(".fill"), [load] = $(".load"), [none] = $(".none");
    // The dark wall drops into place, bottom row first.
    PANELS.forEach((p, i) => tl.from(panels[i], { y: -190, duration: 0.5, ease: "power3.out" }, (64 - p.y) / 100 * 0.16 + (i % 3) * 0.02));
    tl.from(big, { y: -190, duration: 0.5, ease: "power3.out" }, 0.08);

    // Power on, clockwise, faster and faster. A screen opens as a bright line, like a tube.
    let t = 0.5;
    PANELS.forEach((p, i) => {
      const [x, y] = mid(p);
      tl.fromTo(screens[i], { scaleX: 0, scaleY: 0.06, ...at(x, y) }, { scaleX: 1, duration: 0.09, ease: "power2.out" }, t);
      tl.to(screens[i], { scaleY: 1, duration: 0.18, ease: "back.out(1.5)" }, t + 0.08);
      t += 0.115 - i * 0.004;
    });

    // Everything is alive for the whole scene.
    PANELS.forEach((p, i) => {
      const inside = (selector) => [...panels[i].querySelectorAll(selector)], [x] = mid(p);
      if (inside(".slide").length) tl.fromTo(inside(".slide"), { x: 0 }, { x: -88, duration: 4.3, ease: "none" }, 0.5);
      if (p.swing) {
        const pivot = at(x, p.y + p.h - 7);
        tl.set(inside(".needle"), { rotation: -80, ...pivot }, 0);
        p.swing.forEach((rotation, k) => tl.to(inside(".needle"), { rotation, duration: 0.62, ease: "back.out(1.6)" }, 0.75 + k * 0.67));
      }
      inside(".bar").forEach((bar, k) => [0.6, 1, 0.45, 0.9, 0.7, 1].forEach((_, s, list) =>
        tl.to(bar, { scaleY: Math.min(1.1 / BARS[k], list[(s + k * 2 + i) % 6] * (BARS[k] < 0.5 ? 1.7 : 1)), duration: 0.5, ease: "power2.inOut", ...at(0, p.y + p.h - 4) }, 0.7 + s * 0.66)));
      inside(".row").forEach((row, k) => [0.5, 1.1, 0.75, 1.2, 0.9].forEach((_, s, list) =>
        tl.to(row, { scaleX: list[(s + k * 2) % 5], duration: 0.55, ease: "power2.inOut", ...at(p.x + 5, 0) }, 0.8 + s * 0.78)));
      inside(".cell").forEach((cell, k) => [0, 1, 2, 3, 4, 5].forEach((s) => tl.set(cell, { opacity: [1, 0.25, 0.6, 0.25][(k * 3 + s * 5 + Math.floor(k / 5)) % 4] }, 1 + s * 0.62 + (k % 6) * 0.05)));
      inside(".tick").forEach((tick, k) => [0, 1, 2].forEach((s) => tl.to(tick, { scaleY: 0.6, duration: 0.14, yoyo: true, repeat: 1, ease: "sine.inOut", ...at(0, p.y + p.h / 2) }, 1.5 + s * 1.1 + k * 0.06)));
      if (p.kind === "donut") tl.to(inside(".donut"), { rotation: 540, duration: 3.6, ease: "power1.inOut", ...at(x, p.y + p.h / 2) }, 1.1);
    });

    // The big one: a loading bar while the whole wall holds a drum roll around it.
    tl.fromTo(fill, { x: -57 }, { x: -30, duration: 0.45, ease: "power2.out" }, 0.9);
    tl.to(fill, { x: -7, duration: 0.5, ease: "power2.inOut" }, 1.5);
    tl.to(fill, { x: 0, duration: 0.2, ease: "power3.in" }, 2.2);
    PANELS.forEach((p, i) => [0, 1].forEach((lap) => tl.to(panels[i], { scale: 0.9, duration: 0.09, yoyo: true, repeat: 1, ease: "sine.inOut", ...at(...mid(p)) }, 1.72 + lap * 0.36 + i * 0.026)));
    tl.to(big, { scale: 0.94, duration: 0.2, ease: "power2.in", ...at(cx, cy) }, 2.32);
    tl.to(load, { scale: 0, duration: 0.1, ease: "power2.in", ...at(cx, cy) }, 2.44);
    tl.fromTo(bigscreen, { scaleX: 0, scaleY: 0.03, ...at(cx, cy) }, { scaleX: 1, duration: 0.12, ease: "power3.out" }, 2.56);
    tl.to(bigscreen, { scaleY: 1, duration: 0.22, ease: "power3.out" }, 2.69);
    tl.to(big, { scale: 1.12, duration: 0.18, ease: "power3.out", ...at(cx, cy) }, 2.69);
    tl.to(big, { scale: 1, duration: 0.45, ease: "back.out(2)", ...at(cx, cy) }, 2.92);
    // The neighbours get shoved, and carry on.
    PANELS.forEach((p, i) => {
      const [x, y] = mid(p), far = Math.hypot(x - cx, y - cy);
      tl.to(panels[i], { x: (x - cx) / far * 3.4, y: (y - cy) / far * 3.4, duration: 0.14, ease: "power3.out" }, 2.72);
      tl.to(panels[i], { x: 0, y: 0, duration: 0.45, ease: "back.out(2)" }, 2.92);
    });
    // A shrug.
    tl.to(none, { y: -3, duration: 0.16, yoyo: true, repeat: 1, ease: "sine.inOut" }, 3.75);
    tl.to(none, { rotation: -3, duration: 0.16, yoyo: true, repeat: 1, ease: "sine.inOut", ...at(cx, cy + 4) }, 3.75);
    tl.to({}, { duration: 0.1 }, 4.7);
  },
};
