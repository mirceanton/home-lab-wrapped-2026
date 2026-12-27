import { C, box, cut, display, mono } from "./kit.js";

// Night shift at the graveyard: one stone per app that got deleted, and one that is still blank.
const DIRT = "#6d2a45", DIRT_DARK = "#4a1735", BACK = "#0f7a72", SHADE = "#d9c8ee";
// x, ground line, width, height, shape, and whether it stands on the hill in front
const SPOTS = [[26, 78, 40, 42, 0, 1], [52, 37, 38, 38, 1, 0], [73, 78, 40, 40, 2, 1], [96, 37, 38, 36, 0, 0], [6, 37, 38, 35, 2, 0]];
const [GX, GY] = [136, 78]; // the fresh grave

// The point an element turns and grows around. GSAP reads it from this attribute; passing svgOrigin again in every tween drifts.
const pivot = (x, y) => `data-svg-origin="${x} ${y}"`;

const shape = (w, h, kind) => {
  const l = -w / 2, r = w / 2, t = -h, b = 14;
  if (kind === 1) return `M${l} ${b}V${t + 7}H${l + 6}V${t}H${r - 6}V${t + 7}H${r}V${b}Z`;
  if (kind === 2) return `M${l} ${b}V${t + 6}Q${l} ${t} ${l + 6} ${t}H${r - 12}L${r - 9} ${t + 5}L${r - 4} ${t + 6}L${r} ${t + 13}V${b}Z`;
  return `M${l} ${b}V${t + w / 2}A${w / 2} ${w / 2} 0 0 1 ${r} ${t + w / 2}V${b}Z`;
};
const stone = (name, i) => {
  const [x, y, w, h, kind, front] = SPOTS[i];
  return `<g transform="translate(${x} ${y})"><g class="stone s${i}">
    <path d="${shape(w, h, kind)}" fill="${front ? SHADE : "#8d76bd"}" transform="translate(3 0)"/><path d="${shape(w, h, kind)}" fill="${front ? C.paper : "#c6b3e6"}"/>
    ${display(0, -h + 20, 10, "RIP", C.ink, 'text-anchor="middle"')}${mono(0, -h + 29, 6, cut(name, 9), C.ink, 'text-anchor="middle"')}</g></g>`;
};
const clods = (i) => { const [x, y] = SPOTS[i] || [GX, GY]; return `<g class="clods c${i}">${[-1, 1, -1, 1].map((s, k) => `<circle cx="${x + s * (13 + k * 2)}" cy="${y + 1}" r="${2.6 - k * 0.35}" fill="${DIRT}"/>`).join("")}</g>`; };
const tuft = (x, y, fill) => `<path d="M${x - 4} ${y}L${x - 3} ${y - 5}L${x - 1} ${y - 1}L${x + 0.5} ${y - 7}L${x + 2} ${y - 1}L${x + 4} ${y - 4}L${x + 4.5} ${y}Z" fill="${fill}"/>`;
const wing = (s) => `<path d="M0 -2C${s * 5} -10 ${s * 14} -11 ${s * 20} -6C${s * 16} -5 ${s * 15.5} -2 ${s * 15.5} 1C${s * 12.5} -1.5 ${s * 10} -1 ${s * 9} 3C${s * 7} 0 ${s * 3} 0 0 4Z" fill="${C.ink}"/>`;

export default {
  draw: ({ removed }) => {
    const names = removed.slice(0, SPOTS.length);
    const row = (front) => names.map((n, i) => (SPOTS[i][5] === front ? stone(n, i) : "")).join("");
    const burst = (front) => names.map((n, i) => (SPOTS[i][5] === front ? clods(i) : "")).join("");
    return `
    <clipPath id="c06b"><rect x="-14" y="-60" width="188" height="160"/></clipPath>
    <clipPath id="c06b-back"><rect x="-30" y="-60" width="220" height="${60 + 56}"/></clipPath>
    <clipPath id="c06b-front"><rect x="-30" y="-60" width="220" height="${60 + 92}"/></clipPath>
    <g clip-path="url(#c06b)">
      <g class="stars">${[[18, -34, 1.5], [52, -18, 1.1], [84, -40, 1.5], [70, -30, 0.9], [-4, -12, 1.1], [160, -46, 1.2], [102, -14, 1]].map(([x, y, r]) => `<circle class="star" cx="${x}" cy="${y}" r="${r}" fill="${C.paper}"/>`).join("")}</g>
      <g class="moon"><circle cx="138" cy="4" r="31" fill="${C.yellow}"/><circle cx="150" cy="-10" r="4.5" fill="#f2c935"/><circle cx="126" cy="-14" r="3" fill="#f2c935"/><circle cx="159" cy="5" r="2.6" fill="#f2c935"/></g>
      <g class="hill"><g clip-path="url(#c06b-back)">${row(0)}</g>${burst(0)}
        <path d="M-20 39C20 33 70 36 110 36S170 41 180 43V104H-20Z" fill="${BACK}"/></g>
      <g class="hill"><g clip-path="url(#c06b-front)">${row(1)}
        <g transform="translate(${GX} ${GY})"><g class="stone blank"><path d="${shape(46, 49, 0)}" fill="${SHADE}" transform="translate(3 0)"/><path d="${shape(46, 49, 0)}" fill="${C.paper}"/>
          ${mono(-9.5, -21, 11, ">", C.ink)}<rect class="cursor" x="0" y="-29.5" width="6.5" height="10" fill="${C.pink}"/></g></g></g>
        ${burst(1)}${clods(9)}
        <path d="M-20 77C20 75 60 78 100 77S160 76 180 77V104H-20Z" fill="${C.teal}"/>
        ${tuft(46, 79, C.teal)}${tuft(-6, 78, C.teal)}${tuft(168, 78, C.teal)}
        <g class="pit" ${pivot(136, 90)}><path d="M112 82H160L167 98H105Z" fill="${DIRT}"/><path d="M114.5 84H157.500L163 96.500H109Z" fill="${C.ink}"/><path d="M114.5 84H157.500L159 87.400H113Z" fill="${DIRT_DARK}"/></g>
        <g class="flower" ${pivot(36, 93)}>${box(35.3, 80, 1.5, 13, "#0d6b5c", 0.7)}<g class="petals" ${pivot(36, 80)}>${[0, 72, 144, 216, 288].map((a) => `<circle cx="36" cy="76.6" r="2.6" fill="${C.pink}" transform="rotate(${a} 36 80)"/>`).join("")}<circle cx="36" cy="80" r="2.1" fill="${C.yellow}"/></g></g>
      </g>
      <g class="flying">${[0, 1, 2, 3].map((i) => `<circle class="fly" cx="${128 - i * 4}" cy="90" r="${2.8 - i * 0.3}" fill="${DIRT}"/>`).join("")}</g>
      <g class="shovel" ${pivot(100, 86)}>${box(98.4, 43, 3.6, 31, C.orange, 1)}<path d="M93 37H107.4V42.500L102 46H98.400L93 42.500ZM96.2 39.600V41.600L99 43.400H101.400L104.2 41.600V39.600Z" fill="${C.ink}" fill-rule="evenodd"/>
        <path d="M93 72H107.400V82C107.4 88 103 91 100.2 93C97.4 91 93 88 93 82Z" fill="#b9a6d8"/>${box(98.4, 66, 3.6, 12, C.ink, 1.6)}</g>
      <g class="mound" ${pivot(94, 97)}><path d="M80 97C82 90 87 88 90 86C93 83 97 83 99 87C103 89 106 92 107 97Z" fill="${DIRT}"/><circle cx="90" cy="92" r="1.6" fill="${DIRT_DARK}"/><circle cx="98" cy="94" r="1.3" fill="${DIRT_DARK}"/></g>
      <g class="bat"><g class="wing" ${pivot(0, 0)}>${wing(-1)}</g><g class="wing" ${pivot(0, 0)}>${wing(1)}</g><ellipse cx="0" cy="0" rx="5" ry="6" fill="${C.ink}"/><path d="M-4.6 -3L-4.4 -9L-1 -5.500H1L4.4 -9L4.6 -3Z" fill="${C.ink}"/>
        <g class="eyes" ${pivot(0, -2)}><circle cx="-1.9" cy="-2" r="1.3" fill="${C.lime}"/><circle cx="1.9" cy="-2" r="1.3" fill="${C.lime}"/></g></g>
    </g>`;
  },

  play(tl, $, { removed }) {
    const n = Math.min(removed.length, SPOTS.length);
    const start = (targets, vars) => tl.set(targets, { ...vars, immediateRender: true }, 0);
    const [shovel] = $(".shovel"), [bat] = $(".bat"), wings = $(".wing");
    tl.from($(".moon"), { y: 130, duration: 0.7, ease: "back.out(1.1)" }, 0.05);
    tl.from($(".star"), { scale: 0, duration: 0.3, stagger: 0.05, ease: "back.out(3)", transformOrigin: "50% 50%" }, 0.2);
    tl.from($(".hill"), { y: 75, duration: 0.45, stagger: 0.08, ease: "power3.out" }, 0);

    const rise = (el, dirt, t, depth) => {
      tl.fromTo(el, { y: depth }, { y: 0, duration: 0.34, ease: "back.out(2.2)" }, t);
      tl.fromTo(el, { rotation: -5 }, { rotation: 0, duration: 0.6, ease: "elastic.out(1,0.45)", transformOrigin: "50% 100%" }, t + 0.04);
      [...dirt.children].forEach((c, k) => {
        const side = k % 2 ? 1 : -1;
        tl.fromTo(c, { scale: 0 }, { scale: 1, duration: 0.08, transformOrigin: "50% 50%" }, t);
        tl.to(c, { x: side * (7 + k * 2.5), duration: 0.44, ease: "none" }, t + 0.04);
        tl.to(c, { y: -13 - k * 3, duration: 0.2, ease: "power2.out" }, t + 0.04);
        tl.to(c, { y: 5, duration: 0.24, ease: "power2.in" }, t + 0.24);
        tl.to(c, { scale: 0, duration: 0.1, transformOrigin: "50% 50%" }, t + 0.42);
      });
    };
    for (let i = 0; i < n; i++) rise($(`.s${i}`)[0], $(`.c${i}`)[0], 0.5 + i * 0.25, SPOTS[i][3] + 8);
    tl.fromTo($(".petals"), { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(3)" }, 1.35);
    tl.fromTo($(".flower"), { scaleY: 0 }, { scaleY: 1, duration: 0.3, ease: "back.out(2)" }, 1.2);

    // Dig, dig, and leave the shovel standing in the heap.
    start($(".fly"), { scale: 0, transformOrigin: "50% 50%" });
    tl.fromTo(shovel, { x: 34, y: -170, rotation: 0 }, { x: 34, y: -14, duration: 0.3, ease: "power2.out" }, 1.6);
    [1.92, 2.34].forEach((t, k) => {
      tl.to(shovel, { y: 3, duration: 0.12, ease: "power3.in" }, t);
      tl.to(shovel, { rotation: -34, x: 30, y: -8, duration: 0.18, ease: "power2.out" }, t + 0.14);
      $(".fly").forEach((c, j) => {
        const at0 = t + 0.18 + j * 0.02;
        tl.set(c, { x: 0, y: -4, scale: 1 }, at0);
        tl.to(c, { x: -26 + j * 2, duration: 0.3, ease: "none" }, at0);
        tl.to(c, { y: -26 - j * 3, duration: 0.14, ease: "power2.out" }, at0);
        tl.to(c, { y: 2, duration: 0.16, ease: "power2.in" }, at0 + 0.14);
        tl.set(c, { scale: 0 }, at0 + 0.3);
      });
      if (!k) tl.to(shovel, { rotation: 0, x: 38, y: -14, duration: 0.12, ease: "power1.inOut" }, t + 0.3);
    });
    tl.fromTo($(".pit"), { scale: 0 }, { scale: 0.55, duration: 0.2, ease: "back.out(2)" }, 2.03);
    tl.to($(".pit"), { scale: 1, duration: 0.24, ease: "back.out(1.8)" }, 2.45);
    tl.fromTo($(".mound"), { scale: 0 }, { scale: 0.6, duration: 0.2, ease: "back.out(2)" }, 2.34);
    tl.to($(".mound"), { scale: 1, duration: 0.24, ease: "back.out(2)" }, 2.78);
    tl.to(shovel, { x: -4, y: -24, rotation: 7, duration: 0.26, ease: "power2.inOut" }, 2.68);
    tl.to(shovel, { y: 0, duration: 0.12, ease: "power3.in" }, 2.94);
    tl.to(shovel, { rotation: 10, duration: 0.5, ease: "elastic.out(1.4,0.3)" }, 3.06);

    // The blank one, cursor blinking.
    const cursor = $(".cursor");
    rise($(".blank")[0], $(".c9")[0], 2.86, 60);
    [3.45, 3.95, 4.45].forEach((t) => { tl.set(cursor, { opacity: 0 }, t); tl.set(cursor, { opacity: 1 }, t + 0.25); });

    // A bat crosses the moon and settles on the new stone to wait.
    tl.fromTo(bat, { x: -34, y: -6 }, { x: 70, duration: 1.3, ease: "sine.inOut" }, 0.6);
    tl.to(bat, { x: 146, duration: 1.1, ease: "sine.inOut" }, 1.9);
    tl.to(bat, { x: GX, duration: 0.5, ease: "sine.inOut" }, 3.0);
    tl.to(bat, { keyframes: [{ y: -30, duration: 0.5 }, { y: -16, duration: 0.5 }, { y: -36, duration: 0.6 }, { y: -20, duration: 0.6 }, { y: -26, duration: 0.3 }, { y: 24, duration: 0.42, ease: "power1.in" }], ease: "sine.inOut" }, 0.6);
    tl.to(wings, { scaleY: -0.55, duration: 0.11, yoyo: true, repeat: 25, ease: "sine.inOut" }, 0.6);
    [-1, 1].forEach((s, k) => tl.to(wings[k], { rotation: s * 62, scaleX: 0.72, scaleY: 1, duration: 0.2, ease: "back.out(1.6)" }, 3.5));
    tl.to(bat, { scaleY: 0.82, duration: 0.07, yoyo: true, repeat: 1, transformOrigin: "50% 100%" }, 3.52);
    tl.to($(".eyes"), { scaleY: 0.1, duration: 0.07, yoyo: true, repeat: 1 }, 4.1);
    tl.to($(".flower"), { rotation: 11, duration: 0.85, ease: "sine.inOut", yoyo: true, repeat: 1 }, 3.0);
  },
};
