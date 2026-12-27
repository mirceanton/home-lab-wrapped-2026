import { C, box, mono } from "./kit.js";

// smoothOrigin off: the pivot is the pivot, whatever order the frames are drawn in.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });

// Two seconds of holiday, then the laptop arrives.
const SKIN = "#ffb98f", SAND = "#ffd27a", WOOD = "#c05a12", FOAM = "#7fe0cf";
const SPEC = ["kind: Weekend", "spec:", "  rest: false"];

// Canopy of the parasol: a half disc cut into panels, drawn around its hub.
const HUB = { x: 26, y: -12, r: 50 };
const canopy = () => {
  const cuts = [-50, -31, -10.5, 10.5, 31, 50], n = cuts.length - 1;
  const top = HUB.y - 42;
  return cuts.slice(0, n).map((a, i) => {
    const b = cuts[i + 1], m = (a + b) / 2;
    return `<path d="M${HUB.x} ${top} Q${HUB.x + a * 1.02} ${top + 9} ${HUB.x + a} ${HUB.y} Q${HUB.x + m} ${HUB.y - 7} ${HUB.x + b} ${HUB.y} Q${HUB.x + b * 1.02} ${top + 9} ${HUB.x} ${top} Z" fill="${i % 2 ? C.paper : C.pink}"/>`;
  }).join("") + `<circle cx="${HUB.x}" cy="${top}" r="3" fill="${C.pink}"/>`;
};

const head = `<g class="head">
    <path d="M33 34 L45 36 L43 48 L33 46 Z" fill="${SKIN}"/>
    <circle cx="38" cy="22" r="14" fill="${SKIN}"/>
    <path d="M50 20 C55 22 56 26 51 27 Z" fill="${SKIN}"/>
    <path d="M24 26 C19 12 27 4 38 5 C46 4 52 8 52.4 14.6 C52 13 50 11.6 47 11.4 C42 11.6 38 10.6 35.4 8.6 C35.6 13 33 16.4 30 17 L29.6 26 Z" fill="${C.ink}"/>
    <circle cx="29" cy="25" r="3.2" fill="${SKIN}"/>
    <g class="eyes"><ellipse cx="42.4" cy="18" rx="3" ry="3.5" fill="${C.paper}"/><ellipse cx="49" cy="18" rx="2.4" ry="3.4" fill="${C.paper}"/><circle cx="43.8" cy="18.9" r="1.6" fill="${C.ink}"/><circle cx="50" cy="18.9" r="1.5" fill="${C.ink}"/></g>
    <g class="brows"><path d="M39.4 13.2 L44.4 12.4 M47.4 12.4 L50.8 13.2" stroke="${C.ink}" stroke-width="1.5" stroke-linecap="round"/></g>
    <g class="smile"><path d="M41 28.6 Q45 32.6 49 28.4" stroke="${C.ink}" stroke-width="1.7" stroke-linecap="round" fill="none"/></g>
    <g class="oh"><ellipse cx="45.6" cy="31.8" rx="1.7" ry="1.9" fill="${C.ink}"/></g>
    <g class="shades"><path d="M28.4 17.4 L38 14.4 V16.8 L29 19.8 Z" fill="${C.ink}"/>
      <path d="M36.8 13.6 H46.8 V17.4 C46.6 23 37.4 23 36.8 17.4 Z" fill="${C.ink}"/><path d="M46 13.6 H53.6 V17.2 C53.2 22.4 47.4 22.4 47.2 17.4 Z" fill="${C.ink}"/>
      <path d="M38.6 15.2 H42 L39.8 18.6 C39 17.8 38.6 16.6 38.6 15.2 Z" fill="${C.lime}"/><path d="M48.6 15.2 H51 L49.4 17.8 C48.8 17 48.6 16.2 48.6 15.2 Z" fill="${C.lime}"/></g>
  </g>`;

const laptop = `<g class="laptop">
    <path d="M84 57 L142 50 L121 65 L62 72 Z" fill="${C.grey}"/><path d="M62 72 L121 65 V67.4 L62 74.6 Z" fill="${C.deep}"/>
    <path d="M85 59.6 L133 53.8 L120 62.6 L71 68.6 Z" fill="${C.deep}"/>
    <g transform="matrix(1 -0.12 0 1 84 16)">${box(-1, 0, 60, 41, C.grey, 3)}${box(1.5, 2.5, 55, 36, C.ink, 1.5)}
      ${SPEC.map((l, i) => { const [k, v = ""] = l.split(/(?<=:)/); return `<text class="yaml" x="5" y="${12.6 + i * 10}" font-family="JetBrains Mono, monospace" font-weight="700" font-size="5.9" xml:space="preserve"><tspan fill="${C.lime}">${k}</tspan><tspan fill="${i === 2 ? C.pink : C.paper}">${v}</tspan></text>`; }).join("")}
      <g class="p-caret">${box(0, 0, 3.2, 7, C.paper, 0)}</g></g>
  </g>`;

export default {
  draw: () => `
    <g class="sun"><g class="rays">${Array.from({ length: 12 }, (_, i) => `<path d="M126.5 -52 L130 -61 L133.5 -52 Z" fill="${C.orange}" transform="rotate(${i * 30} 130 -24)"/>`).join("")}</g><circle cx="130" cy="-24" r="23" fill="${C.yellow}"/></g>
    <g class="sea">${box(-24, 44, 210, 40, C.teal, 0)}
      <g class="waves">${[[-6, 52, 22], [96, 50, 16], [140, 56, 26], [36, 58, 18], [118, 64, 20]].map(([x, y, w]) => box(x, y, w, 2.2, FOAM, 1.1)).join("")}</g></g>
    <g class="sand"><path d="M-24 76 Q20 69 70 73 T186 70 V100 H-24 Z" fill="${SAND}"/></g>
    <g class="parasol"><path d="M${HUB.x} ${HUB.y - 38} L${HUB.x - 12} 92" stroke="${C.paper}" stroke-width="3.4" stroke-linecap="round"/>${canopy()}</g>
    <g class="drink"><path d="M150 68 L155 56 L160 54" stroke="${C.pink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M141 68 H161 L158 94 H144 Z" fill="${C.paper}"/><path d="M142.2 74 H159.8 L157.6 92 H144.4 Z" fill="${C.orange}"/><circle cx="142" cy="68" r="5" fill="${C.lime}"/></g>
    <g class="lounge">
      <path d="M116 58 L30 94" stroke="${WOOD}" stroke-width="4.4" stroke-linecap="round"/><path d="M14 22 L92 94" stroke="${WOOD}" stroke-width="4.4" stroke-linecap="round"/>
      <path class="sling" d="M15 24 C26 56 44 80 66 81 C84 81 100 70 114 60" stroke="${C.paper}" stroke-width="7" stroke-linecap="round" fill="none"/>
      <path class="sling" d="M15 24 C26 56 44 80 66 81 C84 81 100 70 114 60" stroke="${C.pink}" stroke-width="7" stroke-dasharray="7 7" fill="none"/>
      <path d="M97 58 L120 78" stroke="${SKIN}" stroke-width="8" stroke-linecap="round"/><path d="M117 82 L128 75" stroke="${C.ink}" stroke-width="4" stroke-linecap="round"/>
      <path d="M62 70 L95 58" stroke="${C.orange}" stroke-width="15" stroke-linecap="round"/><path d="M90 60 L98 57.4" stroke="${SKIN}" stroke-width="10" stroke-linecap="round"/>
      <path class="far" stroke="#e89a6c" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <path d="M40 50 L58 68" stroke="${C.lime}" stroke-width="22" stroke-linecap="round"/>
      ${laptop}
      <path class="near" stroke="${SKIN}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path class="sleeve" stroke="${C.lime}" stroke-width="10" stroke-linecap="round" fill="none"/>
      ${head}
    </g>`,

  play(tl, $) {
    const one = (s) => $(s)[0];
    const start = (els, vars) => tl.fromTo(els, vars, { ...vars, duration: 0.01 }, 0);
    const LAND = 2.08, neck = at(39, 42);

    tl.from(one(".sea"), { x: 210, duration: 0.5, ease: "power3.out" }, 0);
    tl.from(one(".sand"), { x: -210, duration: 0.5, ease: "power3.out" }, 0);
    tl.fromTo(one(".sun"), { y: -90 }, { y: 0, duration: 0.7, ease: "back.out(1.3)" }, 0.1);
    tl.fromTo(one(".rays"), { rotation: 0, ...at(130, -24) }, { rotation: 40, duration: 4.7, ease: "none" }, 0);
    tl.from(one(".parasol"), { x: -110, rotation: -14, duration: 0.6, ease: "back.out(1.1)", ...at(14, 92) }, 0.05);
    tl.from(one(".lounge"), { x: -160, duration: 0.6, ease: "power3.out" }, 0.08);
    tl.from(one(".drink"), { x: 60, duration: 0.5, ease: "back.out(1.3)" }, 0.3);
    tl.fromTo(one(".waves"), { x: -4 }, { x: 5, duration: 1.6, yoyo: true, repeat: 2, ease: "sine.inOut" }, 0);

    // Arms: two bones, the elbow follows from where the hand is. side -1 bends the elbow outwards behind the head.
    const hand = { x: 20, y: 22, bend: 1, tap: 0 };
    const limb = (sx, sy, hx, hy, len, bend) => {
      const dx = hx - sx, dy = hy - sy, d = Math.min(Math.hypot(dx, dy), len * 1.98), k = Math.sqrt(len * len - (d / 2) ** 2) * bend, full = Math.hypot(dx, dy) || 1;
      return { ex: sx + dx / 2 + (dy / full) * k, ey: sy + dy / 2 - (dx / full) * k };
    };
    const arms = () => {
      const a = limb(41, 48, hand.x, hand.y + Math.max(0, hand.tap), 21, hand.bend), b = limb(46, 48, hand.x + 14, hand.y - 1 + Math.max(0, -hand.tap), 23, hand.bend);
      one(".near").setAttribute("d", `M41 48 L${a.ex} ${a.ey} L${hand.x} ${hand.y + Math.max(0, hand.tap)}`);
      one(".sleeve").setAttribute("d", `M41 48 L${41 + (a.ex - 41) * 0.5} ${48 + (a.ey - 48) * 0.5}`);
      one(".far").setAttribute("d", `M46 48 L${b.ex} ${b.ey} L${hand.x + 14} ${hand.y - 1 + Math.max(0, -hand.tap)}`);
    };
    arms();

    start(one(".oh"), { scale: 0, ...at(45.6, 31.8) });
    start(one(".brows"), { opacity: 0 });
    tl.fromTo(one(".head"), { rotation: -20, ...neck }, { rotation: -16, duration: 0.75, yoyo: true, repeat: 1, ease: "sine.inOut" }, 0.4);

    // In comes the laptop.
    start(one(".laptop"), { x: 330, y: -34, rotation: 10, ...at(100, 62) });
    tl.fromTo(one(".laptop"), { x: 130 }, { x: 0, duration: 0.5, ease: "power2.out", immediateRender: false }, LAND - 0.5);
    tl.to(one(".laptop"), { y: 0, rotation: 0, duration: 0.5, ease: "power2.in", ...at(100, 62) }, LAND - 0.5);
    tl.to(one(".lounge"), { scaleY: 0.95, duration: 0.09, ease: "power2.out", ...at(60, 94) }, LAND).to(one(".lounge"), { scaleY: 1, duration: 0.45, ease: "back.out(3.5)", ...at(60, 94) }, LAND + 0.09);
    tl.to(one(".laptop"), { y: -4, duration: 0.11, yoyo: true, repeat: 1, ease: "sine.out" }, LAND + 0.04);
    tl.to(one(".smile"), { scale: 0, duration: 0.1, ...at(45, 30.5) }, LAND + 0.04).to(one(".oh"), { scale: 1, duration: 0.2, ease: "back.out(3)", ...at(45.6, 31.8) }, LAND + 0.12);
    tl.to(one(".head"), { rotation: 0, duration: 0.42, ease: "back.out(2)", ...neck }, LAND + 0.06);

    // The sunglasses slide down to get a proper look.
    tl.to(one(".shades"), { x: 1.2, y: 5.6, rotation: 6, duration: 0.2, ease: "power2.in", ...at(29, 18) }, 2.5);
    tl.to(one(".shades"), { y: 4.7, duration: 0.1, yoyo: true, repeat: 1, ease: "sine.inOut" }, 2.7);
    tl.set(one(".brows"), { opacity: 1 }, 2.52);
    tl.fromTo(one(".brows"), { y: 3 }, { y: 0, duration: 0.25, ease: "back.out(3)" }, 2.52);
    tl.fromTo(one(".eyes"), { scaleY: 0.5, ...at(45, 18) }, { scaleY: 1, duration: 0.2, ease: "back.out(3)" }, 2.52);

    // Hands on the keyboard, naturally.
    tl.to(hand, { x: 81, y: 64, bend: -1, duration: 0.5, ease: "power2.inOut", onUpdate: arms }, 2.72);
    const caret = one(".p-caret"), last = $(".yaml")[2], key = last.children[0], val = last.children[1], full = SPEC[2];
    const typed = { n: 2 }, CH = 5.9 * 0.6;
    const type = () => { const n = Math.floor(typed.n + 1e-6), k = key.dataset.t ??= key.textContent, v = val.dataset.t ??= val.textContent; key.textContent = k.slice(0, n); val.textContent = v.slice(0, Math.max(0, n - k.length)); caret.setAttribute("transform", `translate(${5 + n * CH + 0.6} 27)`); };
    type();
    tl.to(typed, { n: full.length, duration: 0.95, ease: "none", onUpdate: type }, 3.2);
    tl.to(hand, { tap: 2.6, duration: 0.06, ease: "sine.inOut", onUpdate: arms }, 3.22);
    tl.to(hand, { tap: -2.6, duration: 0.1, yoyo: true, repeat: 7, ease: "sine.inOut", onUpdate: arms }, 3.28);
    tl.to(hand, { tap: 0, duration: 0.08, onUpdate: arms }, 4.09);
    tl.set(caret, { opacity: 0 }, 4.4).set(caret, { opacity: 1 }, 4.62);
    tl.to(one(".eyes"), { scaleY: 0.1, duration: 0.05, yoyo: true, repeat: 1, ...at(45, 18) }, 4.3);
  },
};
