import { C, box, display } from "./kit.js";

// One error. Press "Fix". Two errors. Press "Fix"... and off goes the classic trail of windows that nobody can close.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });
const EDGE = "#cbbbe6", DARK_LIME = "#8fb800";

const line = (d, w, colour = C.ink) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const FACES = [
  `<circle cx="-4" cy="-2" r="1.7" fill="${C.paper}"/><circle cx="4" cy="-2" r="1.7" fill="${C.paper}"/>${line("M-4.4 5.6Q0 1.4 4.4 5.6", 2, C.paper)}`, // sad
  `${line("M-6.4 -4.6L-2 -2.6M6.4 -4.6L2 -2.6", 1.8, C.paper)}<circle cx="-3.8" cy="-.6" r="1.6" fill="${C.paper}"/><circle cx="3.8" cy="-.6" r="1.6" fill="${C.paper}"/>${line("M-4 5.4H4", 2, C.paper)}`, // annoyed
  `${line("M-6 -4L-2.4 -.6M-2.4 -4L-6 -.6M6 -4L2.4 -.6M2.4 -4L6 -.6", 1.7, C.paper)}<ellipse cy="5" rx="2.6" ry="2.2" fill="${C.paper}"/>`, // done for
];
const HEADS = [C.pink, C.orange, C.yellow];

// 72 x 50, middle on 0, 0.
const frame = (head, title, body) => `${box(-34.6, -22.6, 72, 50, C.ink, 5)}${box(-36, -25, 72, 50, C.ink, 5)}${box(-34.6, -23.6, 69.2, 47.2, C.paper, 3.8)}
  <path d="M-34.6 -11.6V-19.8A3.8 3.8 0 0 1 -30.8 -23.6H30.8A3.8 3.8 0 0 1 34.6 -19.8V-11.6Z" fill="${head}"/>
  ${title ? display(-30.6, -14.9, 7.6, title, head === C.pink ? C.paper : C.ink) : ""}${line("M25.4 -20.2L30.2 -15.4M30.2 -20.2L25.4 -15.4", 1.8, head === C.pink ? C.paper : C.ink)}${body}`;
const errorWindow = (n, i) => frame(HEADS[i % 3], "Error", `<g transform="translate(-21.6 5.4)"><circle r="10.4" fill="${C.pink}"/>${FACES[i % 3]}</g>
  ${display(-6.4, 2.4, n > 9 ? 8.4 : 9.6, `${n} error${n > 1 ? "s" : ""}`, C.ink, 'letter-spacing="-0.3"')}
  <g class="button">${box(-6, 8.4, 34, 12.4, DARK_LIME, 3)}<g class="cap">${box(-6, 7, 34, 12, C.lime, 3)}${display(11, 15.7, 8, "Fix", C.ink, 'text-anchor="middle"')}</g></g>`);

// In the trail only a slice of each window shows, so no words there: the face is on the side that stays in sight.
const link = (i, side) => frame(HEADS[i % 3], "", `<g transform="translate(${side * 22} 6)"><circle r="11" fill="${C.pink}"/>${FACES[i % 3]}</g>
  ${box(side > 0 ? -28 : -4, -3.4, 32, 5, EDGE, 2.5)}${box(side > 0 ? -28 : -4, 6.4, 24, 5, EDGE, 2.5)}`);

// x, y, scale: first one, then two, then two more
const OPENERS = [[80, 10, 1.42], [46, -14, 1.02], [116, 36, 1.02], [122, -20, 0.9], [38, 40, 0.9]];
// The trail: a big S from the top left to the bottom right, one window every so many units.
const S = "M14 -42C60 -52 145 -54 145 -14C145 28 14 0 14 38C14 76 84 70 139 70";
const TRAIL = 40;
const trail = (() => { // points at equal distances along the curve, worked out here so nothing depends on the browser
  const n = S.match(/-?\d+/g).map(Number), pts = [];
  for (let c = 0; c < 3; c++) { const p = n.slice(c * 6, c * 6 + 8);
    for (let k = c ? 1 : 0; k <= 200; k++) { const t = k / 200, u = 1 - t, b = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; pts.push([0, 1].map((a) => b.reduce((sum, w, j) => sum + w * p[j * 2 + a], 0))); } }
  const far = [0]; pts.slice(1).forEach((p, i) => far.push(far[i] + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])));
  return Array.from({ length: TRAIL }, (_, i) => pts[far.findIndex((d) => d >= (far.at(-1) * i) / (TRAIL - 1) - 1e-6)]);
})();

const cursor = `<path d="M0 0V21.4L5.2 16.8L8.8 25.2L13.2 23.3L9.7 15.2H16.4Z" fill="${C.paper}" stroke="${C.ink}" stroke-width="2.2" stroke-linejoin="round"/>`;

export default {
  draw: () => `
    <g class="monitor">
      <path d="M58 84H102L107 97H53Z" fill="${C.grey}"/>${box(40, 95, 80, 4.6, C.ink, 2.3)}
      ${box(-7, -58, 174, 144, C.ink, 8)}<rect x="0" y="-51" width="160" height="123" rx="3" fill="${C.teal}"/>
      <path d="M0 61H160V69A3 3 0 0 1 157 72H3A3 3 0 0 1 0 69Z" fill="${C.deep}"/>${box(4, 63.2, 20, 6.6, C.lime, 2)}${box(28, 63.2, 30, 6.6, "#5a36a8", 2)}${box(61, 63.2, 30, 6.6, "#5a36a8", 2)}
      <circle cx="80" cy="79" r="1.8" fill="${C.lime}"/>
    </g>
    ${OPENERS.map(([x, y, s], i) => `<g transform="translate(${x} ${y}) scale(${s})"><g class="opener">${errorWindow(i + 1, i)}</g></g>`).join("")}
    ${trail.map(([x, y], i) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(0.72)"><g class="link">${i === TRAIL - 1 ? errorWindow(99, i + 2) : link(i + 2, i && x < trail[i - 1][0] - 1 ? 1 : -1)}</g></g>`).join("")}
    <g transform="translate(80 22) scale(1.06)"><g class="fixed">${frame(C.lime, "Done", `<g transform="translate(-19.6 5.6)"><circle r="11.4" fill="${C.teal}"/><path class="tick" d="M-5.4 .4L-1.4 4.6L5.8 -4.2" pathLength="10" stroke-dasharray="10 20" fill="none" stroke="${C.paper}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></g>${display(-4, 9.4, 12.6, "Fixed!", C.ink, 'letter-spacing="-0.4"')}`)}</g></g>
    <g class="move"><g class="cursor">${cursor}</g></g>`,

  play(tl, $) {
    const openers = $(".opener"), links = $(".link"), caps = $(".opener .cap"), [monitor] = $(".monitor"), [fixed] = $(".fixed"), [move] = $(".move"), [arrow] = $(".cursor"), [tick] = $(".tick");
    const start = (el, vars) => tl.set(el, { ...vars, immediateRender: true }, 0);
    start([...openers, ...links, fixed], { ...at(0, 0), scale: 0 }); start(arrow, at(0, 0)); start(move, { x: 215, y: 80 });
    tl.fromTo(monitor, { x: 205 }, { x: 0, duration: 0.5, ease: "power3.out" }, 0);

    const open = (i, t) => tl.to(openers[i], { scale: 1, duration: 0.34, ease: "back.out(1.9)" }, t);
    const tip = (i) => { const [x, y, s] = OPENERS[i]; return { x: x + 22 * s, y: y + 13 * s }; }; // the button, as the cursor sees it
    const click = (i, t) => {
      tl.to(arrow, { scale: 0.8, duration: 0.07, yoyo: true, repeat: 1, ease: "power2.out" }, t);
      tl.to(caps[i], { y: 1.4, duration: 0.06, yoyo: true, repeat: 1, ease: "power2.out" }, t);
      tl.to(openers[i], { scaleY: 0.05, scaleX: 1.08, duration: 0.11, ease: "power2.in" }, t + 0.15).to(openers[i], { scaleX: 0, scaleY: 0, duration: 0.08, ease: "power2.in" }, t + 0.26);
    };
    open(0, 0.42);
    tl.to(move, { ...tip(0), duration: 0.5, ease: "power3.out" }, 0.62);
    click(0, 1.18);
    open(1, 1.48); open(2, 1.58);
    tl.to(move, { ...tip(1), duration: 0.32, ease: "power2.inOut" }, 1.6);
    click(1, 1.96);
    open(3, 2.2); open(4, 2.27);
    tl.to(move, { ...tip(3), duration: 0.24, ease: "power2.inOut" }, 2.28);
    tl.to(arrow, { rotation: -14, duration: 0.07, yoyo: true, repeat: 5, ease: "sine.inOut" }, 2.56); // hang on

    // It no longer needs anyone to click.
    const FROM = 2.52, LASTS = 1.0;
    links.forEach((l, i) => tl.to(l, { scale: 1, duration: 0.16, ease: "back.out(2)" }, FROM + LASTS * Math.pow(i / (TRAIL - 1), 0.72)));
    [3, 2, 4].forEach((i, k) => tl.to(openers[i], { scale: 0, duration: 0.14, ease: "power2.in" }, 2.96 + k * 0.12)); // swept up by the trail
    tl.to(move, { x: 146, y: -2, duration: 0.8, ease: "sine.inOut" }, 2.72);
    tl.to(fixed, { scale: 1, duration: 0.4, ease: "back.out(2)" }, 3.68);
    tl.fromTo(tick, { attr: { "stroke-dashoffset": 10.5 } }, { attr: { "stroke-dashoffset": 0 }, duration: 0.22, ease: "power2.out" }, 3.86);
    // The cursor faints on top of it.
    tl.to(move, { x: 84, y: -30, duration: 0.36, ease: "power2.inOut" }, 3.66);
    tl.to(arrow, { rotation: 10, duration: 0.14, ease: "sine.out" }, 4.0).to(arrow, { rotation: -90, duration: 0.42, ease: "bounce.out" }, 4.14);
    tl.to(move, { x: 66, y: -5.9, duration: 0.24, ease: "power2.in" }, 4.14);
    tl.to(fixed, { y: 1, duration: 0.07, yoyo: true, repeat: 1, ease: "sine.inOut" }, 4.37);
    tl.to({}, { duration: 0.01 }, 4.84);
  },
};
