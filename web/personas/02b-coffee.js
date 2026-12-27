import { C, box, display } from "./kit.js";

// smoothOrigin off: the pivot is the pivot, whatever order the frames are drawn in.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });

// The mug is the progress bar. It does not stop at 100%.
const BREW = "#7a3410", FOAM = "#f0a35e", GLASS = "#dccff0";
const WIN = { l: 29, r: 109, t: 15, b: 80 }; // the gauge in the front of the mug
const FULL = 2.55; // the moment it goes over the edge
const POUR = 0.74; // the first drop leaves the pot
const SPOUT = { x: 76, y: -42 };

// Runs down the outside of the mug: x, width, delay, how far down it gets, seconds to get there.
const RUNS = [
  { x: 23, w: 9, at: 0, to: 93, dur: 0.7 }, { x: 37, w: 6, at: 0.42, to: 27, dur: 1.2 }, { x: 54, w: 5, at: 0.7, to: 13, dur: 0.9 },
  { x: 92, w: 6, at: 0.3, to: 34, dur: 1.3 }, { x: 114, w: 10, at: 0.12, to: 93, dur: 0.75 },
];
const PUDDLES = [{ x: 23, at: 0.62 }, { x: 114, at: 0.8 }];

// Local coordinates: the lip of the spout is at 0, 0.
const body = "M-45 0 H3 C0 4 -5 6 -5 11 L4 37 A9 9 0 0 1 -5 49 H-46 A9 9 0 0 1 -55 37 L-46 11 Z";
const pot = `<g transform="translate(${SPOUT.x} ${SPOUT.y})"><g class="pot">
    <path d="M-44 6 H-60 A8 8 0 0 0 -68 14 V31" stroke="${C.ink}" stroke-width="7" stroke-linecap="round" fill="none"/>
    <path d="${body}" fill="${GLASS}"/>
    <clipPath id="pot02b"><path d="M-43 1 H1 C-2 5 -8 7 -8 12 L1 37 A7 7 0 0 1 -6 46 H-45 A7 7 0 0 1 -52 37 L-43 12 Z"/></clipPath>
    <g clip-path="url(#pot02b)"><g class="level">${box(-120, 2, 200, 120, BREW, 0)}</g></g>
    ${box(-47, -7, 42, 7.5, C.ink, 2)}${box(-32, -12, 12, 6, C.ink, 2)}
  </g></g>`;

export default {
  draw: () => `
    <clipPath id="in02b"><rect x="${WIN.l}" y="${WIN.t}" width="${WIN.r - WIN.l}" height="${WIN.b - WIN.t}" rx="9"/></clipPath>
    <g class="table">${box(-20, 92, 200, 8, C.deep, 0)}${box(-20, 92, 200, 2, C.ink, 0)}</g>
    <path class="jet" fill="${BREW}"/>
    <path class="dome" fill="${BREW}"/>
    <g class="mug">
      <path d="M118 16 H132 A19 19 0 0 1 151 35 V47 A19 19 0 0 1 132 66 H118 V54 H131 A8 8 0 0 0 139 46 V36 A8 8 0 0 0 131 28 H118 Z" fill="${C.paper}"/>
      <path d="M16 0 H122 V74 A18 18 0 0 1 104 92 H34 A18 18 0 0 1 16 74 Z" fill="${C.paper}"/>
      <g clip-path="url(#in02b)">${box(WIN.l, WIN.t, WIN.r - WIN.l, WIN.b - WIN.t, C.ink, 0)}<path class="jet" fill="${BREW}"/><path class="foam" fill="${FOAM}"/><path class="brew" fill="${BREW}"/>
        ${[20, 40, 60, 80].map((n) => box(WIN.r - 5, WIN.b - (WIN.b - WIN.t) * n / 100 - 0.8, 5, 1.6, C.paper, 0)).join("")}</g>
      ${display(66.5, 56, 23.5, "0%", C.paper, 'text-anchor="middle" class="num"')}
    </g>
    ${PUDDLES.map(() => `<path class="puddle" fill="${BREW}"/>`).join("")}${RUNS.map(() => `<path class="run" fill="${BREW}"/>`).join("")}
    <g class="potIn">${pot}</g>`,

  play(tl, $) {
    const one = (s) => $(s)[0];
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const out = (v) => 1 - (1 - clamp(v)) ** 3;
    const mix = (a, b, v) => (a + (b - a) * v).toFixed(2);

    tl.from(one(".table"), { x: -200, duration: 0.45, ease: "power3.out" }, 0);
    tl.fromTo(one(".mug"), { x: 170, scaleY: 1, ...at(69, 92) }, { x: 0, duration: 0.6, ease: "power3.out" }, 0);

    // Everything wet is a function of the time on the timeline.
    const clock = { t: 0 };
    const paint = () => {
      const t = clock.t, over = Math.max(0, t - FULL);
      const f = clamp((t - POUR - 0.2) / 1.35), level = f * f * (3 - 2 * f); // 100% at 2.29, then a beat at the brim
      const pct = Math.round(level * 100 + over * 16 + 8 * over * over);
      one(".num").textContent = `${pct}%`;

      const y = WIN.b + 5 - (WIN.b + 5 - WIN.t + 4) * level;
      const wave = (dy, phase) => {
        let d = "";
        for (let x = WIN.l - 2; x <= WIN.r + 2; x += 4) d += `${d ? "L" : "M"}${x} ${(y + dy + Math.sin(x / 9 + t * 7 + phase) * 1.5).toFixed(2)}`;
        return `${d} V${WIN.b + 2} H${WIN.l - 2} Z`;
      };
      one(".foam").setAttribute("d", wave(-3.2, 0));
      one(".brew").setAttribute("d", wave(0, 0.7));

      const fall = clamp((t - POUR) / 0.2) ** 2, w = 3.6 + Math.sin(t * 19) * 0.4;
      const cx = SPOUT.x + 1, top = SPOUT.y - 1, land = Number(mix(top, Math.min(y, WIN.b) + 3, fall));
      const jet = fall ? `M${cx - 2} ${top} C${cx + 1} ${top + 6} ${cx + 3 - w} ${top + 10} ${cx + 3 - w} ${Math.min(land, top + 20)} V${land} H${cx + 3 + w} V${Math.min(land, top + 20)} C${cx + 3 + w} ${top + 8} ${cx + 4} ${top} ${cx + 1} ${top - 2} Z` : "M0 0";
      $(".jet").forEach((el) => el.setAttribute("d", jet));

      const bulge = out(over / 0.22), up = 1 - 6.5 * bulge + Math.sin(t * 8) * 0.4 * bulge;
      one(".dome").setAttribute("d", bulge ? `M16 2 C16 ${up} 26 ${up} 40 ${up} H98 C112 ${up} 122 ${up} 122 2 Z` : "M0 0");
      RUNS.forEach((r, i) => {
        const v = clamp((over - 0.1 - r.at) / r.dur), go = r.to > 90 ? v * v : out(v), half = (r.w / 2) * out(v * 5), end = -2 + (r.to + 2) * go;
        // Hangs from the rim with a wide foot, ends in a fat drop.
        $(".run")[i].setAttribute("d", v ? `M${r.x - half * 1.9} -0.4 C${r.x - half} -0.4 ${r.x - half * 0.8} ${mix(0, 5, go)} ${r.x - half * 0.8} ${mix(0, 7, go)} L${r.x - half} ${Math.max(end - half, 0.2)} A${half} ${half} 0 0 0 ${r.x + half} ${Math.max(end - half, 0.2)} L${r.x + half * 0.8} ${mix(0, 7, go)} C${r.x + half * 0.8} ${mix(0, 5, go)} ${r.x + half} -0.4 ${r.x + half * 1.9} -0.4 Z` : "M0 0");
      });
      PUDDLES.forEach((p, i) => {
        const v = out((over - 0.1 - p.at) / 1.4), half = 5 + 50 * v, h = 5.5 * clamp(v * 5);
        const inner = half * 0.9, l = p.x - (i ? inner : half * 0.72), r = p.x + (i ? half * 0.95 : inner);
        $(".puddle")[i].setAttribute("d", v ? `M${l} 94 A${h} ${h} 0 0 1 ${l + h} ${94 - h} H${r - h} A${h} ${h} 0 0 1 ${r} 94 Z` : "M0 0");
      });
    };
    paint();
    tl.to(clock, { t: 4.8, duration: 4.8, ease: "none", onUpdate: paint }, 0);

    tl.fromTo(one(".potIn"), { x: -120, y: -20 }, { x: 0, y: 0, duration: 0.62, ease: "power3.out" }, 0.05);
    const tip = (el, k) => tl.fromTo(el, { rotation: -8 * k, ...at(0, 0) }, { rotation: 34 * k, duration: 0.42, ease: "back.out(1.3)" }, 0.42)
      .to(el, { rotation: 38 * k, duration: 0.5, ease: "sine.inOut" }, FULL - 0.1)
      .to(el, { rotation: 35 * k, duration: 0.45, yoyo: true, repeat: 3, ease: "sine.inOut" }, FULL + 0.4);
    tip(one(".pot"), 1);
    tip(one(".level"), -1); // the coffee in the pot stays level
    // The mug flinches when it goes over.
    tl.fromTo([one(".mug")], { scaleY: 1, ...at(69, 92) }, { scaleY: 0.975, duration: 0.09, yoyo: true, repeat: 1, ease: "sine.inOut", immediateRender: false }, FULL + 0.05);
  },
};
