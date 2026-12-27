import { C, box, mono } from "./kit.js";

// smoothOrigin off: the pivot is the pivot, whatever order the frames are drawn in.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });

// A rooster on a server rack crows "git push" before sunrise, and the whole street wakes up furious.
const RUST = "#d94f0b";
const NIGHT = "#43239a"; // window with the light off
const SLOTS = [48, 60, 72, 84];

// x, roof top, wall top, wall colour, roof, sleeper { skin, hair, cap }
const HOUSES = [
  { x: 68, top: 24, wall: 41, fill: C.ink, roof: C.pink, skin: "#ffb98f", cap: C.teal, wakes: 1.5 },
  { x: 95, top: 8, wall: 26, fill: C.deep, roof: C.teal, skin: "#a8643c", cap: null, wakes: 2.26 },
  { x: 122, top: 28, wall: 44, fill: C.ink, roof: C.lime, skin: "#ffb98f", cap: null, wakes: 2.5 },
  { x: 149, top: 14, wall: 31, fill: C.deep, roof: C.pink, skin: "#e39a6a", cap: C.orange, wakes: 2.74 },
];
const W = 27;

const sleeper = (cx, y, h, i) => `
  <g class="who">
    ${box(cx - 6.6, y + 12.6, 13.2, 9, i % 2 ? C.pink : C.paper, 4)}
    <circle cx="${cx}" cy="${y + 9}" r="5.4" fill="${h.skin}"/>
    ${h.cap
    ? `<path d="M${cx - 5.9} ${y + 6.6} C${cx - 4} ${y - 1} ${cx + 5} ${y - 1} ${cx + 8} ${y + 7} L${cx + 5.4} ${y + 6.8} Z" fill="${h.cap}"/><circle cx="${cx + 7.6}" cy="${y + 7.6}" r="1.6" fill="${C.paper}"/>`
    : `<path d="M${cx - 5.8} ${y + 8} L${cx - 6.6} ${y + 2.6} L${cx - 3.6} ${y + 4} L${cx - 2.6} ${y + 0.8} L${cx + 0.2} ${y + 3} L${cx + 2.6} ${y + 0.8} L${cx + 3.8} ${y + 4} L${cx + 6.6} ${y + 3} L${cx + 5.8} ${y + 8} C${cx + 3} ${y + 5.6} ${cx - 3} ${y + 5.6} ${cx - 5.8} ${y + 8} Z" fill="${C.ink}"/>`}
    <g class="scowl"><circle cx="${cx - 2.5}" cy="${y + 9.8}" r="0.95" fill="${C.ink}"/><circle cx="${cx + 1.9}" cy="${y + 9.8}" r="0.95" fill="${C.ink}"/>
      <path d="M${cx - 4.6} ${y + 7.2} L${cx - 1.1} ${y + 8.9} M${cx + 4} ${y + 7.2} L${cx + 0.5} ${y + 8.9} M${cx - 2} ${y + 12.9} Q${cx - 0.3} ${y + 11.3} ${cx + 1.4} ${y + 12.9}" stroke="${C.ink}" stroke-width="1.1" stroke-linecap="round" fill="none"/></g>
  </g>`;

const house = (h, i) => {
  const cx = h.x + W / 2, y = h.wall + 5;
  return `<g class="house">
    ${i % 2 ? box(h.x + 18, h.top + 1, 5, 14, h.fill, 0) : ""}
    ${box(h.x, h.wall, W, 97 - h.wall, h.fill, 0)}
    <path d="M${h.x - 2.5} ${h.wall + 1} L${cx} ${h.top} L${h.x + W + 2.5} ${h.wall + 1} Z" fill="${h.roof}"/>
    ${box(cx - 11, y - 1.5, 22, 24, C.paper, 2)}
    <clipPath id="w${i}-02a"><rect x="${cx - 9.4}" y="${y}" width="18.8" height="20" rx="1"/></clipPath>
    <g clip-path="url(#w${i}-02a)">${box(cx - 10, y, 20, 20, NIGHT, 0)}<g class="light">${box(cx - 10, y, 20, 20, C.yellow, 0)}</g><g transform="translate(${cx} ${y}) scale(1.18)">${sleeper(0, 0, h, i)}</g></g>
    ${box(cx - 12.5, y + 20, 25, 2.8, C.paper, 1)}
    ${box(cx - 4.5, 81, 9, 16, h.roof, 1.5)}<circle cx="${cx + 2.4}" cy="89.5" r="0.9" fill="${C.ink}"/>
  </g>`;
};

const rack = `${box(8, 42, 56, 55, C.ink, 3)}
  ${SLOTS.map((y, i) => `${box(12, y, 48, 9, "#3a2465", 1.5)}<circle class="led" cx="17" cy="${y + 4.5}" r="1.7" fill="${i === 2 ? C.orange : C.lime}"/><circle class="led" cx="22.5" cy="${y + 4.5}" r="1.7" fill="${C.lime}"/>
    ${[0, 1, 2, 3, 4].map((n) => box(33 + n * 5, y + 2.4, 2.6, 4.2, C.ink, 0.8)).join("")}`).join("")}`;

// Sole on y = 0, a little pom-pom slipper about 26 wide.
const slipper = `<path d="M-12 -2.6 C-14 -8.6 -10.6 -12 -6 -10.8 L4.6 -8 C11.6 -7.4 13.6 -3.6 12.4 -1.8 Z" fill="${C.teal}"/><path d="M-11 -9 C-9.6 -11.4 -6 -11.4 -3.6 -10 L-4.8 -5.8 C-7 -6.4 -9.6 -6.8 -11 -9 Z" fill="${C.ink}"/>${box(-13, -3.2, 26, 3.2, C.paper, 1.6)}<circle cx="6" cy="-8.4" r="2.9" fill="${C.yellow}"/>`;

// Drawn with the feet at y = 42.
const rooster = `
  <g class="legs"><path d="M31 30 V40 M40 30 V40" stroke="${C.yellow}" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M27 41 H36.5 M36 41 H45.5" stroke="${C.yellow}" stroke-width="2.6" stroke-linecap="round"/></g>
  <g class="bird">
    <g class="tail">
      <path d="M26 6 C20 -22 2 -34 -9 -17 C2 -20 9 -8 13 14 Z" fill="${C.teal}"/>
      <path d="M24 8 C13 -13 -4 -15 -11 2 C-2 -3 6 3 13 18 Z" fill="${C.lime}"/>
      <path d="M22 10 C10 0 -3 2 -7 16 C0 11 7 13 14 22 Z" fill="${C.teal}"/>
    </g>
    <path d="M16 8 C24 9 34 4 40 -4 L56 2 C59 19 50 34 35 34 C21 34 11 23 16 8 Z" fill="${C.orange}"/>
    <path d="M26 28 L30 37 L34.5 30 L39.5 37 L44 28 Z" fill="${C.orange}"/>
    <g class="wing"><path d="M42 12 C44 23 37 28 29 26.5 C24 25.6 20 22 17 23 C18 15 27 9 42 12 Z" fill="${RUST}"/></g>
    <g class="head">
      <g class="hat"><g transform="translate(47 -30) rotate(-9)">${slipper}</g></g>
      <path d="M41 -20 C35 -22 36 -30 41 -28 C41 -35 49 -35 49 -29 C53 -33 58 -28 54 -21 Z" fill="${C.pink}"/>
      <path d="M39 -14 A8.6 8.6 0 0 1 56.2 -14 C56.2 -7 56 -2 57 3.6 L53.8 3.4 L52.8 9.6 L48.6 5.4 L45.6 11 L41.6 5.6 L37 9.6 L35.6 3.4 L30.6 5 C36.6 0 39 -7 39 -14 Z" fill="${C.yellow}"/>
      <g class="wattle"><path d="M52.4 -6.4 C57.6 -5.4 58.6 4.6 54.4 5.2 C49.6 5.6 49.4 -2 52.4 -6.4 Z" fill="${C.pink}"/></g>
      <g class="throat"><path d="M52.6 -9.6 L63.4 -13.6 C66.6 -7 64.6 -1.6 60.4 1.4 Z" fill="${C.ink}"/><path d="M53 -8 L61.8 -6.4 C62 -4 61 -2.2 59.6 -0.6 Z" fill="${C.pink}"/></g>
      <g class="lower"><path d="M52 -10.6 L65 -8 C63 -3.4 57.6 -2 52.6 -4.4 Z" fill="${RUST}"/></g>
      <g class="upper"><path d="M52 -15.8 C60 -16.6 66 -12.6 68.5 -7 L53 -7.6 C50.6 -9.8 50.4 -13.4 52 -15.8 Z" fill="${RUST}"/></g>
      <g class="open"><circle cx="47.4" cy="-14" r="2.6" fill="${C.ink}"/><circle cx="48.4" cy="-15" r="0.85" fill="${C.paper}"/><g class="lid"><path d="M44.2 -14.2 C44.2 -18 50.6 -18 50.6 -14.2 Z" fill="${C.yellow}"/>${box(43.9, -14.9, 7, 1.4, C.ink, 0.6)}</g></g>
      <g class="shut"><path d="M44.2 -13 Q47 -16.6 49.8 -13" stroke="${C.ink}" stroke-width="1.6" stroke-linecap="round" fill="none"/></g>
    </g>
  </g>`;

export default {
  draw: () => `
    <clipPath id="g02a"><rect x="-20" y="-80" width="200" height="177"/></clipPath>
    <g clip-path="url(#g02a)"><circle class="sun" cx="121" cy="54" r="46" fill="${C.orange}"/></g>
    <g class="street">${HOUSES.map(house).join("")}</g>
    <g class="ground">${box(-20, 96, 200, 4, C.ink, 0)}</g>
    <g class="perch">${rack}${rooster}</g>
    <g class="shoeX"><g class="shoeY"><g class="shoe">${slipper}</g></g></g>
    <g class="bubble"><path d="M84 -46 H157 A8 8 0 0 1 165 -38 V-21 A8 8 0 0 1 157 -13 H89 L72 -7 L76 -20 V-38 A8 8 0 0 1 84 -46 Z" fill="${C.paper}"/>
      ${mono(120.5, -24, 16, "git push", C.ink, 'text-anchor="middle"')}</g>`,

  play(tl, $) {
    const one = (s) => $(s)[0];
    const neck = at(46, 4), hinge = at(53, -8.6), feet = at(36, 41);
    const start = (els, vars) => tl.fromTo(els, vars, { ...vars, duration: 0.01 }, 0); // also holds on the very first frame
    start(one(".bubble"), { scale: 0, ...at(72, -7) });
    start([one(".lid"), $(".light"), one(".shut"), one(".shoe"), one(".hat"), one(".throat")], { opacity: 0 });
    start($(".who"), { y: 21 });

    tl.from(one(".ground"), { x: -200, duration: 0.45, ease: "power3.out" }, 0);
    tl.from(one(".perch"), { x: -95, duration: 0.6, ease: "power3.out" }, 0);
    tl.fromTo(one(".bird"), { rotation: -9, ...feet }, { rotation: 0, duration: 0.7, ease: "back.out(3)" }, 0.3);
    tl.from($(".house"), { x: 130, duration: 0.6, stagger: 0.06, ease: "power3.out" }, 0.05);
    tl.fromTo(one(".sun"), { y: 95 }, { y: 0, duration: 3.8, ease: "sine.out" }, 0.7);

    const crow = (t, hold, big) => {
      tl.to(one(".bird"), { scaleY: 0.93, scaleX: 1.05, duration: 0.24, ease: "sine.inOut", ...feet }, t - 0.3);
      tl.to(one(".head"), { rotation: 13, duration: 0.24, ease: "sine.inOut", ...neck }, t - 0.3);
      tl.set(one(".open"), { opacity: 0 }, t - 0.02).set(one(".shut"), { opacity: 1 }, t - 0.02);
      tl.to(one(".bird"), { scaleY: 1.07, scaleX: 0.97, duration: 0.16, ease: "back.out(2)", ...feet }, t);
      tl.to(one(".head"), { rotation: -24 * big, duration: 0.18, ease: "back.out(2.2)", ...neck }, t);
      tl.set(one(".throat"), { opacity: 1 }, t + 0.03).set(one(".throat"), { opacity: 0 }, t + hold + 0.08);
      tl.to(one(".upper"), { rotation: -15, duration: 0.1, ease: "power2.out", ...hinge }, t);
      tl.to(one(".lower"), { rotation: 27, duration: 0.1, ease: "power2.out", ...hinge }, t);
      tl.to(one(".tail"), { rotation: 12, duration: 0.16, ease: "back.out(2)", ...at(18, 14) }, t);
      tl.to(one(".wing"), { rotation: 16, duration: 0.14, ease: "back.out(2)", ...at(40, 14) }, t);
      tl.to(one(".wattle"), { rotation: 22, duration: 0.08, yoyo: true, repeat: 5, ease: "sine.inOut", ...at(53, -6) }, t + 0.05);
      const end = t + hold;
      tl.to([one(".upper"), one(".lower")], { rotation: 0, duration: 0.12, ease: "power2.in", ...hinge }, end);
      tl.to(one(".head"), { rotation: 0, duration: 0.24, ease: "back.out(1.6)", ...neck }, end + 0.02);
      tl.to(one(".bird"), { scaleY: 1, scaleX: 1, duration: 0.24, ease: "back.out(2)", ...feet }, end + 0.02);
      tl.to(one(".tail"), { rotation: 0, duration: 0.3, ease: "back.out(2)", ...at(18, 14) }, end + 0.02);
      tl.to(one(".wing"), { rotation: 0, duration: 0.2, ease: "power2.out", ...at(40, 14) }, end + 0.02);
      tl.set(one(".shut"), { opacity: 0 }, end + 0.12).set(one(".open"), { opacity: 1 }, end + 0.12);
    };
    crow(1.2, 0.42, 0.8);
    tl.to(one(".bubble"), { scale: 1, duration: 0.42, ease: "back.out(1.2)", ...at(72, -7) }, 1.24);
    crow(2.2, 0.78, 1);
    tl.to(one(".bubble"), { scale: 1.05, rotation: -2, duration: 0.09, yoyo: true, repeat: 7, ease: "sine.inOut", ...at(72, -7) }, 2.22);

    HOUSES.forEach((h, i) => {
      const light = $(".light")[i], who = $(".who")[i], cx = h.x + W / 2;
      tl.set(light, { opacity: 1 }, h.wakes).set(light, { opacity: 0 }, h.wakes + 0.06).set(light, { opacity: 1 }, h.wakes + 0.12);
      tl.fromTo($(".house")[i], { scaleY: 1 }, { scaleY: 1.035, duration: 0.09, yoyo: true, repeat: 1, immediateRender: false, ease: "sine.inOut", ...at(cx, 97) }, h.wakes);
      tl.to(who, { y: 0, duration: 0.34, ease: "back.out(1.7)" }, h.wakes + 0.14);
      tl.to(who, { x: 0.9, duration: 0.07, yoyo: true, repeat: 5, ease: "sine.inOut" }, 3.5 + i * 0.22);
    });

    // Somebody throws a slipper. It lands on the rooster's head, who could not care less.
    const T = 3.12, FLY = 0.62;
    tl.set(one(".shoe"), { opacity: 1 }, T);
    tl.fromTo(one(".shoeX"), { x: 160 }, { x: 47, duration: FLY, ease: "none" }, T);
    tl.fromTo(one(".shoeY"), { y: 47 }, { y: -52, duration: FLY * 0.62, ease: "power2.out" }, T);
    tl.to(one(".shoeY"), { y: -30, duration: FLY * 0.38, ease: "power2.in" }, T + FLY * 0.62);
    tl.fromTo(one(".shoe"), { rotation: 60, scale: 0.4, ...at(0, 0) }, { rotation: -369, scale: 1, duration: FLY, ease: "none" }, T);
    tl.set(one(".shoe"), { opacity: 0 }, T + FLY).set(one(".hat"), { opacity: 1 }, T + FLY);
    tl.to(one(".bird"), { scaleY: 0.84, scaleX: 1.08, duration: 0.09, ease: "power2.out", ...feet }, T + FLY);
    tl.to(one(".bird"), { scaleY: 1, scaleX: 1, duration: 0.5, ease: "back.out(3)", ...feet }, T + FLY + 0.09);
    tl.fromTo(one(".hat"), { rotation: 0 }, { rotation: -12, duration: 0.12, yoyo: true, repeat: 3, ease: "sine.inOut", immediateRender: false, ...at(47, -30) }, T + FLY + 0.05);
    tl.set(one(".lid"), { opacity: 1 }, 4.02);
    tl.set(one(".open"), { scaleY: 0.12, ...at(47.4, -14) }, 4.2).set(one(".open"), { scaleY: 1 }, 4.3);
    tl.set(one(".open"), { scaleY: 0.12 }, 4.42).set(one(".open"), { scaleY: 1 }, 4.52);
    tl.to(one(".tail"), { rotation: 7, duration: 0.2, yoyo: true, repeat: 1, ease: "sine.inOut", ...at(18, 14) }, 4.35);
    $(".led").forEach((led, i) => tl.to(led, { opacity: 0.25, duration: 0.04, repeat: 5, yoyo: true, repeatDelay: 0.3 + (i % 3) * 0.12 }, 0.8 + i * 0.09));
  },
};
