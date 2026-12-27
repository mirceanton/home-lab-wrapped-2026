import { C, box, mono } from "./kit.js";

// Two eyes follow a graph like it is a tennis match. Then the line leaves the chart, right between them.
const EYES = [[34, -6], [126, -6]], R = 30, LID = "#f59a4a";
const pivot = (x, y) => `data-svg-origin="${x} ${y}"`; // GSAP reads the origin to scale and turn around from here
const BASE = 76, BREAK = 73, PEAK = [81, -47];
// The calm part: small, believable noise. Then the spike.
const CALM = Array.from({ length: 44 }, (_, i) => { const x = -6 + (i / 43) * (BREAK + 6); return [x, BASE + 2.2 * Math.sin(x / 5.5) + 1.5 * Math.sin(x / 2.3 + 1) - 0.03 * x]; });
const LAST = CALM[CALM.length - 1];
const SPIKE = [LAST, [77.5, 82], PEAK];

// The part of a polyline up to fraction f, and where it ends.
const upTo = (pts, f) => {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  let left = Math.max(0, Math.min(1, f)) * seg.reduce((a, b) => a + b, 0);
  const out = [pts[0]];
  for (let i = 0; i < seg.length; i++) {
    if (left >= seg[i] - 1e-9) { out.push(pts[i + 1]); left -= seg[i]; continue; }
    const k = left / seg[i], a = pts[i], b = pts[i + 1];
    out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
    break;
  }
  return out;
};
const path = (pts) => `M${pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join("L")}`;

const vein = (x, y, a) => `<path class="vein" pathLength="10" transform="translate(${x} ${y}) rotate(${a})" d="M29 0L23.5 1.500L21 -1L16 0.500M23.5 1.500L20 4.5" fill="none" stroke="${C.pink}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="10 20"/>`;
const eye = ([x, y], i) => `<clipPath id="c09a-${i}"><circle cx="${x}" cy="${y}" r="${R}"/></clipPath>
  <g class="eye" ${pivot(x, y)}><circle cx="${x}" cy="${y}" r="${R + 2.5}" fill="${C.ink}"/><circle cx="${x}" cy="${y}" r="${R}" fill="${C.paper}"/>
    <g clip-path="url(#c09a-${i})">${(i ? [-60, 20, 75] : [240, 160, 105]).map((a) => vein(x, y, a)).join("")}
      <g class="gaze"><circle class="iris" ${pivot(x, y)} cx="${x}" cy="${y}" r="14" fill="${C.teal}"/><circle class="pupil" ${pivot(x, y)} cx="${x}" cy="${y}" r="8" fill="${C.ink}"/><circle cx="${x + 4.5}" cy="${y - 5}" r="2.8" fill="${C.paper}"/></g>
      <g class="lid">${box(x - 34, y - 76, 68, 64, LID, 0)}${box(x - 34, y - 14, 68, 3, C.ink, 0)}</g>
      <g class="under">${box(x - 34, y + 20, 68, 30, LID, 0)}${box(x - 34, y + 18, 68, 2.5, C.ink, 0)}</g></g></g>
  <g class="brow" ${pivot(x, y - 39)}>${box(x - 19, y - 42.5, 38, 7, C.ink, 3.5)}</g>`;

export default {
  draw: () => `
    <clipPath id="c09a"><rect x="-6" y="37" width="172" height="60" rx="6"/></clipPath>
    <g class="p-chart">${box(-6, 37, 172, 60, C.ink, 6)}
      <g clip-path="url(#c09a)">${[52, 67, 82].map((y) => box(-6, y, 172, 0.8, "#3a2160", 0)).join("")}${[20, 50, 80, 110, 140].map((x) => box(x - 0.4, 37, 0.8, 60, "#3a2160", 0)).join("")}</g>
      ${mono(1, 47, 7, "errors/s", "#c9b8e6")}
      <g class="note" ${pivot(79.5, 87)}><path d="M79.5 87L88 81.5V92.5Z" fill="${C.orange}"/>${box(87, 78.5, 73, 17, C.orange, 4)}${mono(123.5, 90, 8.6, "you: git push", C.ink, 'text-anchor="middle"')}</g>
    </g>
    <g class="face">${EYES.map(eye).join("")}</g>
    <g class="line"><path class="calm" clip-path="url(#c09a)" d="" fill="none" stroke="${C.lime}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path class="spike" d="" fill="none" stroke="${C.pink}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
      <g class="head"><circle class="ring" ${pivot(0, 0)} r="9" fill="none" stroke="${C.pink}" stroke-width="2"/><circle class="dot" ${pivot(0, 0)} r="4.6" fill="${C.lime}"/><circle r="1.9" fill="${C.ink}"/></g></g>`,

  play(tl, $) {
    const start = (targets, vars) => tl.set(targets, { ...vars, immediateRender: true }, 0);
    const [calm] = $(".calm"), [spike] = $(".spike"), [head] = $(".head"), [dot] = $(".dot"), [ring] = $(".ring"), gazes = $(".gaze");

    // Everything that depends on where the line has got to is worked out from two numbers, so any seek gives the same picture.
    const state = { a: 0, b: 0, bob: 0 };
    const redraw = () => {
      const one = upTo(CALM, state.a), two = upTo(SPIKE, state.b);
      if (state.b > 0) two[two.length - 1] = [two[two.length - 1][0], two[two.length - 1][1] + state.bob];
      const [hx, hy] = state.b > 0 ? two[two.length - 1] : one[one.length - 1];
      calm.setAttribute("d", path(one));
      spike.setAttribute("d", state.b > 0 ? path(two) : "");
      head.setAttribute("transform", `translate(${hx.toFixed(2)} ${hy.toFixed(2)})`);
      gazes.forEach((g, i) => {
        const dx = hx - EYES[i][0], dy = hy - EYES[i][1], far = Math.hypot(dx, dy), k = (Math.min(1, far / 50) * 13.5) / (far || 1);
        g.setAttribute("transform", `translate(${(dx * k).toFixed(2)} ${(dy * k).toFixed(2)})`);
      });
    };
    const drive = {};
    for (const key of Object.keys(state)) Object.defineProperty(drive, key, { get: () => state[key], set: (v) => { state[key] = v; redraw(); } });
    redraw();

    tl.from($(".p-chart"), { y: 230, duration: 0.45, ease: "power3.out" }, 0);
    tl.from($(".face"), { y: -150, duration: 0.55, ease: "back.out(1.1)" }, 0.05);
    tl.fromTo($(".line"), { y: 230 }, { y: 0, duration: 0.45, ease: "power3.out" }, 0);
    tl.to(drive, { a: 1, duration: 1.75, ease: "none" }, 0.45);
    // Heavy lids, watching a flat line.
    const lids = $(".lid"), under = $(".under"), brows = $(".brow"), eyes = $(".eye");
    tl.to(lids, { y: 5, duration: 0.9, ease: "sine.inOut" }, 0.6);
    tl.to(lids, { y: 32, duration: 0.09, yoyo: true, repeat: 1, ease: "sine.inOut" }, 1.62);

    // It breaks.
    const hit = 2.2;
    tl.to(drive, { b: 1, duration: 0.24, ease: "power2.in" }, hit);
    tl.set(dot, { attr: { fill: C.pink } }, hit);
    tl.to($(".p-chart"), { x: 1.6, duration: 0.04, yoyo: true, repeat: 7, ease: "sine.inOut" }, hit + 0.04);
    tl.to(lids, { y: -30, duration: 0.14, ease: "power3.out" }, hit + 0.1);
    tl.to(under, { y: 16, duration: 0.14, ease: "power3.out" }, hit + 0.1);
    tl.to(brows, { y: -8, duration: 0.3, ease: "back.out(3)" }, hit + 0.08);
    [-1, 1].forEach((s, i) => tl.to(brows[i], { rotation: s * 14, duration: 0.3, ease: "back.out(2)" }, hit + 0.08));
    tl.to(eyes, { scale: 1.1, duration: 0.5, ease: "elastic.out(1.2,0.4)" }, hit + 0.1);
    tl.to($(".pupil"), { scale: 0.36, duration: 0.3, ease: "back.out(2)" }, hit + 0.12);
    tl.to($(".iris"), { scale: 0.82, duration: 0.3, ease: "back.out(2)" }, hit + 0.12);
    tl.fromTo($(".vein"), { strokeDashoffset: 10.5 }, { strokeDashoffset: 0, duration: 0.5, stagger: 0.04, ease: "power2.out" }, hit + 0.55);

    // And the annotation tells who did it.
    tl.fromTo($(".note"), { scale: 0 }, { scale: 1, duration: 0.34, ease: "back.out(1.8)" }, 2.95);
    // The head keeps thrashing at the top; the eyes can't leave it.
    tl.to(drive, { bob: 3, duration: 0.12, yoyo: true, repeat: 19, ease: "sine.inOut" }, hit + 0.3);
    start(ring, { scale: 0.4 });
    [2.5, 3.2, 3.9].forEach((t) => { tl.set(ring, { scale: 0.4, strokeWidth: 2.4 }, t); tl.to(ring, { scale: 1.5, strokeWidth: 0, duration: 0.6, ease: "power2.out" }, t + 0.01); });
    tl.to(lids, { y: 32, duration: 0.07, yoyo: true, repeat: 1, ease: "sine.inOut" }, 3.75);
    tl.to(under, { y: 10, duration: 0.09, yoyo: true, repeat: 5, ease: "sine.inOut" }, 4.0);
  },
};
