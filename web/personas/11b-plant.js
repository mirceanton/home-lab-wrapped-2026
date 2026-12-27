import { C, at, box, mono, cut } from "./kit.js";

// Five potted plants, one watering can, one favourite. It grows off the top of the picture while the can floats over the ones it ignores.
const FLOOR = 95, SOIL = 71, HERO = 80;
const X = [5.5, 41, 119, 154.5];
const LEAN = [-1, 1, 1, 1]; // which way each neighbour collapses
const DROOP = [8.5, 11, 11, 8.5]; // how far its head ends up from the stem
const TALL = 112;
const DEAD = "#a07c4a";

const fit = (text, wide, max) => Math.min(max, wide / (text.length * 0.6));
const driven = (value, draw) => { draw(value); return { get v() { return value; }, set v(next) { value = next; draw(next); } }; };
const mix = (a, b, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("");
const clamp = (v) => Math.max(0, Math.min(1, v));
const pop = (v) => { const t = clamp(v) - 1; return clamp(v) === 0 ? 0 : 1 + 2.7 * t * t * t + 1.7 * t * t; }; // back.out
const f = (n) => n.toFixed(2);

const pot = (x, w, h, fill, ink, name, max) => { const top = FLOOR - h, size = fit(name, w - 7.5, max);
  return `<path d="M${x - w / 2 + 1.2} ${top + 5}H${x + w / 2 - 1.2}L${x + w / 2 - 3.4} ${FLOOR}H${x - w / 2 + 3.4}Z" fill="${fill}"/>${box(x - w / 2, top, w, 7, fill, 1.5)}${box(x - w / 2 + 1.2, top + 7, w - 2.4, 1.6, C.ink, 0, 'opacity="0.22"')}
    ${mono(x, top + 7 + (h - 7) / 2 + size * 0.4, size, name, ink, 'text-anchor="middle"')}`; };
const LEAF = "M0 0C5 -9 17 -9 24 0C17 6 6 7 0 0Z"; // points right, 24 long
const petals = (n, r, rx, ry, fill, cls = "") => Array.from({ length: n }, (_, i) => `<g transform="rotate(${i * 360 / n})"><ellipse class="${cls}" cx="0" cy="${-r}" rx="${rx}" ry="${ry}" fill="${fill}"/></g>`).join("");

const LEAVES = [[13, 1, 0.75], [15, -1, 0.75], [29, 1, 1], [41, -1, 1.1], [54, 1, 0.8], [66, -1, 0.95], [80, 1, 0.85], [90, -1, 0.7]]; // height, side, size

const small = (x, i, name) => `<g class="small s${i}"><path class="stem" fill="none" stroke-width="3.4" stroke-linecap="round"/><path class="leaf" d="${LEAF}"/><path class="leaf" d="${LEAF}"/>
  <g class="head">${petals(7, 6.2, 2.9, 4.2, C.paper, "petal")}<circle r="5.2" class="face"/><g class="awake"><circle cx="-1.8" cy="-0.6" r="0.95" fill="${C.ink}"/><circle cx="1.8" cy="-0.6" r="0.95" fill="${C.ink}"/><path d="M-1.5 1.6q1.5 1.4 3 0" fill="none" stroke="${C.ink}" stroke-width="0.9" stroke-linecap="round"/></g>
  <path class="gone" opacity="0" d="M-2.8 -1.6l1.8 1.8m0 -1.8l-1.8 1.8M1 -1.6l1.8 1.8m0 -1.8l-1.8 1.8" stroke="${C.ink}" stroke-width="0.9" stroke-linecap="round"/></g>
  ${pot(x, 33, 24, C.orange, C.ink, name, 6)}
  <g class="fallen" opacity="0"><ellipse cx="${x + LEAN[i] * DROOP[i]}" cy="66" rx="3.8" ry="2.4" fill="${mix(C.paper, DEAD, 0.55)}"/></g></g>`;

export default {
  draw: (data) => `
    <g class="shelf">${box(-20, FLOOR, 200, 4, C.ink, 0)}</g>
    <g class="fav"><path class="bigstem" fill="none" stroke="${C.lime}" stroke-linecap="round"/>
      ${LEAVES.map((_, i) => `<path class="bigleaf" d="${LEAF}" fill="${i % 3 === 2 ? C.teal : C.lime}"/>`).join("")}
      <g class="bloom">${petals(12, 13, 4.3, 7.4, C.yellow)}<circle r="10.6" fill="${C.orange}"/>
        <g class="wink"><circle cx="-3.8" cy="-1.6" r="1.8" fill="${C.ink}"/><circle cx="3.8" cy="-1.6" r="1.8" fill="${C.ink}"/></g><path d="M-4 3q4 4.4 8 0" fill="none" stroke="${C.ink}" stroke-width="1.7" stroke-linecap="round"/></g></g>
    <g class="water">${Array.from({ length: 15 }, () => `<path class="bead" d="M0 -3.4C1 -1.4 2 -0.4 2 1a2 2 0 0 1 -4 0C-2 -0.4 -1 -1.4 0 -3.4Z" fill="${C.paper}"/>`).join("")}</g>
    ${X.map((x, i) => small(x, i, cut(data.kept[i], 9))).join("")}
    <g class="favpot">${pot(HERO, 42, 27, C.pink, C.paper, cut(data.app, 12), 9.5)}</g>
    <g class="can"><g class="tilt">
      <path d="M128 24L108 -1l4 -4L134 10Z" fill="${C.teal}"/><path d="M101 0L113 -10L117 -4.5L106 5Z" fill="${C.yellow}"/>
      <path d="M155 4C175 0 175 27 155 24" fill="none" stroke="${C.ink}" stroke-width="4.6"/>
      <path d="M128 -3C130 -19 152 -19 154 -3" fill="none" stroke="${C.ink}" stroke-width="4.6"/>
      ${box(125, -4, 33, 33, C.teal, 4)}${box(125, 4, 33, 4, C.ink, 0, 'opacity="0.25"')}</g></g>`,

  play(tl, $) {
    tl.from($(".shelf"), { x: -200, duration: 0.35, ease: "power3.out" }, 0);
    const smalls = $(".small"), fav = [...$(".fav"), ...$(".favpot")];
    X.forEach((_, i) => tl.from(smalls[i], { x: i < 2 ? -90 : 90, duration: 0.5, ease: "back.out(1.1)" }, [0.1, 0, 0.02, 0.12][i]));
    tl.from(fav, { y: -230, duration: 0.42, ease: "power2.in" }, 0.02);
    tl.to($(".favpot"), { scaleY: 0.86, scaleX: 1.06, duration: 0.06, yoyo: true, repeat: 1, ...at(HERO, FLOOR) }, 0.44);
    X.forEach((x, i) => tl.to(smalls[i], { y: -3, duration: 0.07, yoyo: true, repeat: 1, ease: "power1.out" }, 0.46 + Math.abs(x - HERO) / 2000));

    // The favourite: everything follows from its height and a little sway.
    const [stem] = $(".bigstem"), leaves = $(".bigleaf"), [bloom] = $(".bloom");
    let high = 17, sway = 0;
    const spot = (h) => [HERO + 5 * Math.sin(h / 17) * clamp(h / 45) + sway * (h / 60) ** 2, SOIL - h + 4];
    const grow = () => {
      const points = Array.from({ length: 41 }, (_, i) => spot(high * i / 40).map(f).join(" "));
      stem.setAttribute("d", `M${points.join("L")}`);
      stem.setAttribute("stroke-width", f(3.4 + 3.2 * clamp((high - 17) / 80)));
      LEAVES.forEach(([h, side, size], i) => {
        const [x, y] = spot(Math.min(h, high)), s = size * (i < 2 ? 0.75 + 0.6 * clamp((high - 17) / 40) : pop((high - h) / 20));
        leaves[i].setAttribute("transform", `translate(${f(x)} ${f(y)}) scale(${f(side * s)} ${f(s)}) rotate(${f(-24 + sway * side * 3)})`);
      });
      const [x, y] = spot(high), s = 0.34 + 0.72 * clamp((high - 17) / 85);
      bloom.setAttribute("transform", `translate(${f(x)} ${f(y - 5 * s)}) rotate(${f(sway * 3)}) scale(${f(s)})`);
    };
    const height = driven(high, (v) => { high = v; grow(); }), wind = driven(0, (v) => { sway = v; grow(); });

    // The neighbours: w is 0 when well, 1 when it's over, below 0 when hopeful.
    const wilt = X.map((x, i) => {
      const part = (selector) => smalls[i].querySelectorAll(selector), side = LEAN[i];
      return driven(0, (w) => {
        const t = Math.max(0, w), up = Math.min(0, w) * 9, green = mix(C.lime, DEAD, t), blend = (a, b) => a + (b - a) * t;
        const p0 = [x, SOIL + 3], p1 = [x, blend(64, 54)], p2 = [blend(x, x + side * 3), blend(56, 41) + up], p3 = [blend(x, x + side * DROOP[i]), blend(50, 57) + up];
        const on = (q) => [0, 1].map((k) => (1 - q) ** 3 * p0[k] + 3 * (1 - q) ** 2 * q * p1[k] + 3 * (1 - q) * q * q * p2[k] + q ** 3 * p3[k]);
        part(".stem")[0].setAttribute("d", `M${p0.map(f).join(" ")}C${p1.map(f).join(" ")} ${p2.map(f).join(" ")} ${p3.map(f).join(" ")}`);
        part(".stem")[0].setAttribute("stroke", green);
        part(".leaf").forEach((leaf, k) => {
          const [lx, ly] = on(0.42), s = blend(0.46, 0.4);
          leaf.setAttribute("transform", `translate(${f(lx)} ${f(ly)}) scale(${k ? -s : s} ${s}) rotate(${f(blend(-28 + up * 3, 62))})`);
          leaf.setAttribute("fill", green);
        });
        part(".head")[0].setAttribute("transform", `translate(${f(p3[0])} ${f(p3[1] - blend(3, -2))}) rotate(${f(side * blend(0, 128))})`);
        part(".petal").forEach((petal) => petal.setAttribute("fill", mix(C.paper, DEAD, t * 0.55)));
        part(".face")[0].setAttribute("fill", mix(C.yellow, DEAD, t));
      });
    });

    // The can comes in over the neighbours. They get their hopes up. It tips towards the favourite.
    const can = $(".can"), tilt = $(".tilt"), pivot = at(142, 14);
    tl.from(can, { x: 90, y: -30, duration: 0.6, ease: "power3.out" }, 0.55);
    [3, 2].forEach((i, k) => { tl.to(wilt[i], { v: -0.8, duration: 0.2, ease: "back.out(2)" }, 0.72 + k * 0.1); tl.to(wilt[i], { v: 0, duration: 0.3, ease: "power2.inOut" }, 1.4 + k * 0.05); });
    tl.to(tilt, { rotation: 7, duration: 0.14, ease: "power2.out", ...pivot }, 1);
    tl.to(tilt, { rotation: -28, duration: 0.28, ease: "back.out(1.4)", ...pivot }, 1.14);

    // Water: beads on an arc from the rose to the favourite's pot, one after the other, for as long as the scene lasts.
    const beads = $(".bead");
    tl.fromTo(driven(0, (p) => beads.forEach((bead, i) => {
      const turn = p - i / 15, q = turn - Math.floor(turn), lane = (i * 2) % 5 - 2;
      bead.setAttribute("opacity", turn <= 0 || q > 0.97 ? 0 : 1);
      bead.setAttribute("transform", `translate(${f(102 + lane * 1.7 - (17 - lane * 0.8) * q)} ${f(20 + lane * 1.8 + (SOIL - 18 - lane * 1.8) * (0.35 * q + 0.65 * q * q))}) rotate(${f(24 - 14 * q)})`);
    })), { v: 0 }, { v: 7, duration: 3.5, ease: "none" }, 1.3);

    // It grows in three gulps.
    const favpot = $(".favpot");
    [[1.66, 0.3, 32], [2.02, 0.34, 56], [2.42, 0.62, TALL]].forEach(([t, duration, v], k) => {
      tl.to(favpot, { scaleY: 0.9, scaleX: 1.05, duration: 0.08, ease: "power2.out", ...at(HERO, FLOOR) }, t - 0.08);
      tl.to(favpot, { scaleY: 1, scaleX: 1, duration: 0.3, ease: "back.out(3)", ...at(HERO, FLOOR) }, t);
      tl.to(height, { v, duration, ease: k === 2 ? "back.out(1.25)" : "back.out(1.8)" }, t);
    });
    [[1.6, 0.4], [-1.3, 0.45], [1.2, 0.5], [0, 0.4]].reduce((t, [v, duration]) => { tl.to(wind, { v, duration, ease: "sine.inOut" }, t); return t + duration; }, 2.95);
    // And the rest give up.
    [[2, 2.16], [1, 2.4], [0, 2.66], [3, 2.88]].forEach(([i, t]) => {
      tl.to(wilt[i], { v: 1, duration: 0.55, ease: "bounce.out" }, t);
      tl.set(smalls[i].querySelector(".awake"), { opacity: 0 }, t + 0.2);
      tl.set(smalls[i].querySelector(".gone"), { opacity: 1 }, t + 0.2);
      const petal = smalls[i].querySelector(".fallen");
      tl.set(petal, { opacity: 1 }, t + 0.7);
      tl.fromTo(petal, { y: 0 }, { y: FLOOR - 68, duration: 0.5, ease: "power1.in" }, t + 0.7);
      tl.fromTo(petal, { x: 0 }, { x: LEAN[i] * 5, duration: 0.5, ease: "sine.inOut" }, t + 0.7);
    });
    [3.5, 4.35].forEach((t) => tl.to($(".wink"), { scaleY: 0.1, duration: 0.06, yoyo: true, repeat: 1, ...at(0, -1.6) }, t));
    tl.to(tilt, { rotation: -25, duration: 0.4, yoyo: true, repeat: 3, ease: "sine.inOut", ...pivot }, 3.1);
  },
};
