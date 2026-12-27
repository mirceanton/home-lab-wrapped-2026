import { C, at, box, display } from "./kit.js";

// Twelve months of commits. The busy one takes off through the top of the card; the others go to sleep.
const LETTERS = "JFMAMJJASOND";
const PITCH = 14.4, W = 12.4, FLOOR = 90;
const x0 = (i) => -5.4 + i * PITCH;
const mid = (i) => x0(i) + W / 2;
const SMOKE = "#cbbfe0";

const heights = ({ months, month }) => { // the peak always towers, the quiet months always have room for a face
  const max = Math.max(1, ...months);
  return months.map((n, i) => (i === month - 1 ? 94 : 17 + 62 * Math.sqrt(Math.min(1, n / max))));
};

// Which bars get Zs: three or four of them, never the ones under the smoke.
const snorers = (p) => (p > 5 ? [0, 3, 6, 9] : [11, 8, 5, 2]).filter((i) => Math.abs(i - p) > 1);

const sleeper = (i, h) => { const x = mid(i), y = FLOOR - h + 8.4; return `<g class="rise"><g class="bar" data-i="${i}">
  ${box(x0(i), FLOOR - h, W, h + 14, C.pink, 2.6)}
  <g class="open" fill="${C.ink}"><circle cx="${x - 2.5}" cy="${y}" r="2"/><circle cx="${x + 2.5}" cy="${y}" r="2"/></g>
  <path class="shut" d="M${x - 4.6} ${y - 0.6}q1.6 2.6 3.2 0M${x + 1.4} ${y - 0.6}q1.6 2.6 3.2 0" fill="none" stroke="${C.ink}" stroke-width="1.6" stroke-linecap="round"/></g></g>`; };

const rocket = (i, h) => { const x = mid(i), top = FLOOR - h, l = x0(i), r = l + W; return `<g class="rise"><g class="rocket">
  <g class="flame"><path d="M${l + 0.6} ${FLOOR - 1}H${r - 0.6}C${r + 2} ${FLOOR + 12} ${x + 2} ${FLOOR + 16} ${x} ${FLOOR + 27}C${x - 2} ${FLOOR + 16} ${l - 2} ${FLOOR + 12} ${l + 0.6} ${FLOOR - 1}Z" fill="${C.orange}"/><path d="M${x - 3} ${FLOOR - 1}h6q0 8 -3 14q-3 -6 -3 -14Z" fill="${C.yellow}"/></g>
  <g class="fins" fill="${C.orange}"><path d="M${l + 1} ${FLOOR - 22}V${FLOOR - 1}L${l - 7} ${FLOOR + 3}V${FLOOR - 9}Z"/><path d="M${r - 1} ${FLOOR - 22}V${FLOOR - 1}L${r + 7} ${FLOOR + 3}V${FLOOR - 9}Z"/></g>
  <path class="nose" d="M${l} ${top + 3}C${l + 0.5} ${top - 6} ${x - 2} ${top - 11} ${x} ${top - 13}C${x + 2} ${top - 11} ${r - 0.5} ${top - 6} ${r} ${top + 3}Z" fill="${C.orange}"/>
  ${box(l, top, W, h, C.lime, 2.6)}${box(l, FLOOR - 20, W, 20, C.lime, 0)}
  <g class="face"><circle cx="${x - 2.6}" cy="${top + 10}" r="1.9" fill="${C.ink}"/><circle cx="${x + 2.6}" cy="${top + 10}" r="1.9" fill="${C.ink}"/>
    <path class="brows" d="M${x - 5} ${top + 5.6}l3.8 1.8M${x + 5} ${top + 5.6}l-3.8 1.8" stroke="${C.ink}" stroke-width="1.5" stroke-linecap="round"/></g></g></g>`; };

// The trail, from the pad to the top of the card: [dx, y, radius, still there on the last frame at this scale]
const PUFFS = [[-6, 87, 8.5, 1], [6, 85, 8.5, 1], [-1, 77, 8, 0.95], [4, 67, 7.5, 0.9], [-4, 58, 7.5, 0.9], [3, 48, 7.5, 0.95], [-3, 38, 8, 0.95], [4, 27, 8, 1], [-3, 16, 8.5, 1], [4, 4, 9, 1], [-4, -8, 9.5, 1], [4, -21, 10, 1], [-4, -35, 10.5, 1], [4, -50, 11, 1], [-4, -65, 11.5, 1], [4, -81, 12, 1], [-4, -97, 12, 1]];
const BILLOWS = [[-20, 9], [21, 9.5], [-10, 11], [11, 12], [0, 10]]; // [dx, radius], rolls over the neighbours at lift-off
const zed = (x, y, s) => `<path d="M${x} ${y}h${s}l${-s} ${s * 1.15}h${s}" fill="none" stroke="${C.paper}" stroke-width="${s * 0.3}" stroke-linecap="round" stroke-linejoin="round"/>`;

export default {
  draw: (data) => {
    const h = heights(data), p = data.month - 1;
    return `
      <clipPath id="c14a"><rect x="-40" y="-120" width="240" height="${FLOOR + 121}"/></clipPath>
      <g clip-path="url(#c14a)">
        ${PUFFS.map(([dx, y, r]) => `<circle class="puff" cx="${mid(p) + dx}" cy="${y}" r="${r}" fill="${dx > 0 ? SMOKE : C.paper}"/>`).join("")}
        ${h.map((v, i) => (i === p ? "" : sleeper(i, v))).join("")}
        ${rocket(p, h[p])}
        ${BILLOWS.map(([dx, r], i) => `<circle class="billow" cx="${mid(p) + dx}" cy="${FLOOR - 1}" r="${r}" fill="${i % 2 ? SMOKE : C.paper}"/>`).join("")}
      </g>
      ${snorers(p).map((i) => `<g class="zs">${[[3, 11, 5], [9, 22, 6.6], [3, 37, 8.6]].map(([dx, dy, z]) => `<g class="z">${zed(mid(i) + dx - z / 2, FLOOR - h[i] - dy, z)}</g>`).join("")}</g>`).join("")}
      <g class="axis">${box(-20, FLOOR, 200, 10, C.ink, 0)}
      ${LETTERS.split("").map((l, i) => display(mid(i), 97.7, 7, l, i === p ? C.lime : C.paper, 'text-anchor="middle"')).join("")}</g>`;
  },

  play(tl, $, data) {
    const h = heights(data), p = data.month - 1, px = mid(p), top = FLOOR - h[p];
    const bars = [...$(".bar")], [rocket] = $(".rocket"), [nose] = $(".nose"), fins = $(".fins path"), [flame] = $(".flame"), [brows] = $(".brows");
    const puffs = $(".puff"), billows = $(".billow"), opens = $(".open"), shuts = $(".shut"), zs = $(".z");
    const index = (bar) => +bar.dataset.i;
    const start = (el, vars) => tl.set(el, { ...vars, immediateRender: true }, 0); // pivots are set once, before anything is scaled

    bars.forEach((bar, k) => { const i = index(bar), y = FLOOR - h[i] + 8.4;
      start(bar, at(mid(i), FLOOR)); start(opens[k], at(mid(i), y)); start(shuts[k], at(mid(i), y)); });
    start(rocket, at(px, FLOOR)); start(nose, at(px, top + 3)); start(flame, at(px, FLOOR - 1)); start(brows, at(px, top + 7));
    start(fins[0], at(px - W / 2 + 2, FLOOR - 4)); start(fins[1], at(px + W / 2 - 2, FLOOR - 4));
    PUFFS.forEach(([dx, y], i) => start(puffs[i], at(px + dx, y)));
    BILLOWS.forEach(([dx], i) => start(billows[i], at(px + dx, FLOOR)));
    snorers(p).forEach((i, k) => [11, 22, 37].forEach((dy, n) => start(zs[k * 3 + n], at(mid(i) + 4, FLOOR - h[i] - dy + 6))));
    start([nose, flame, brows, ...fins, ...puffs, ...billows, ...shuts, ...zs], { scale: 0 });

    tl.from($(".axis"), { x: -200, duration: 0.4, ease: "power3.out" }, 0);
    // The year fills up from January.
    [...bars, rocket].forEach((bar) => {
      const i = bar === rocket ? p : index(bar), rise = bar.parentNode;
      start(rise, { y: h[i] + 4 });
      tl.to(rise, { y: 0, duration: i === p ? 0.6 : 0.42, ease: i === p ? "power3.out" : "back.out(1.4)" }, 0.08 + i * 0.035);
    });

    // Everybody looks at the big one. It has plans.
    opens.forEach((o, k) => { const i = index(bars[k]); tl.to(o, { x: Math.sign(p - i) * 1.4, y: -0.8, duration: 0.16, ease: "power2.out" }, 0.98 + Math.abs(p - i) * 0.015); });
    tl.to(brows, { scale: 1, duration: 0.2, ease: "back.out(2)" }, 1.02);
    tl.to(nose, { scale: 1, duration: 0.24, ease: "back.out(2.2)" }, 1.14);
    tl.to(fins, { scale: 1, duration: 0.24, ease: "back.out(2.2)", stagger: 0.06 }, 1.2);
    tl.to(rocket, { scaleY: 0.8, scaleX: 1.16, duration: 0.3, ease: "power2.inOut" }, 1.44);
    BILLOWS.forEach((_, i) => {
      tl.to(billows[i], { scale: 1, duration: 0.3, ease: "power2.out" }, 1.52 + (i % 3) * 0.05);
      tl.to(billows[i], { scale: 0, x: BILLOWS[i][0] * 0.7, duration: 0.6, ease: "power1.in" }, 2.1 + (i % 3) * 0.08);
    });

    // Lift-off. The smoke is dropped where the tail passes, at the moment it passes.
    const FAR = 270, off = 1.76, climb = 0.78;
    tl.to(rocket, { scaleY: 1.1, scaleX: 0.94, duration: 0.18, ease: "power2.out" }, off);
    tl.to(rocket, { y: -FAR, duration: climb, ease: "power2.in" }, off);
    tl.to(flame, { scale: 1, duration: 0.2, ease: "power2.out" }, off + 0.08);
    tl.to(flame, { scaleY: 1.3, duration: 0.06, yoyo: true, repeat: 7, ease: "sine.inOut" }, off + 0.3);
    PUFFS.forEach(([dx, y, , rest], i) => {
      const t = off + climb * Math.cbrt(Math.max(0, FLOOR + 6 - y) / FAR);
      tl.to(puffs[i], { scale: 1.12, duration: 0.26, ease: "back.out(1.8)" }, t);
      tl.to(puffs[i], { scale: rest, x: -dx * 0.2, duration: 4.1 - t, ease: "sine.inOut" }, t + 0.3);
    });
    bars.forEach((bar) => { // the neighbours get the blast
      const i = index(bar), far = Math.abs(p - i), push = Math.sign(i - p) * (far < 5 ? 11 / far : 1.2);
      tl.to(bar, { rotation: push, duration: 0.16, ease: "power2.out" }, off + far * 0.02);
      tl.to(bar, { rotation: 0, duration: 0.7, ease: "elastic.out(1, 0.45)" }, off + 0.24 + far * 0.02);
    });
    tl.to(opens, { y: -2.4, duration: 0.2, ease: "power2.in" }, 1.94);

    // Nothing else happens this year.
    bars.forEach((bar, k) => {
      const i = index(bar), t = 2.72 + Math.abs(p - i) * 0.05;
      tl.to(opens[k], { x: 0, y: 0, duration: 0.18, ease: "power1.inOut" }, t - 0.2);
      tl.to(opens[k], { scaleY: 0, duration: 0.14, ease: "power1.in" }, t);
      tl.to(shuts[k], { scale: 1, duration: 0.14, ease: "power2.out" }, t + 0.1);
      tl.to(bar, { scaleY: 0.93, rotation: i % 2 ? 1.6 : -1.6, duration: 0.4, ease: "sine.inOut" }, t + 0.04);
      tl.to(bar, { scaleY: 0.97, duration: 0.42, yoyo: true, repeat: 1, ease: "sine.inOut" }, t + 0.56);
    });
    snorers(p).forEach((_, k) => [0, 1, 2].forEach((n) => {
      const z = zs[k * 3 + n], t = 3.2 + k * 0.1 + n * 0.17;
      tl.to(z, { scale: 1, duration: 0.3, ease: "back.out(2)" }, t);
      tl.to(z, { x: n % 2 ? 2 : -2, y: -2.5, duration: 0.45, yoyo: true, repeat: 1, ease: "sine.inOut" }, t + 0.3);
    }));
  },
};
