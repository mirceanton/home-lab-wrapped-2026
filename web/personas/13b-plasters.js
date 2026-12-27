import { C, box, mono } from "./kit.js";

// A poorly server. Something breaks, a plaster goes on; faster and faster, until the plasters are what is holding it up.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });
const PLASTER = "#ffbf8c", PAD = "#ffe7d2", DIM = "#e2935c", UNIT = "#4a3190", SICK = "#c6e8b2", SICK2 = "#9fce8c", ICE = "#5fd9ff", STEEL = "#cbbbe6";

const line = (d, w, colour = C.ink) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

// Middle on 0, 0.
const plaster = (long, label, wide = 15) => { const l = long / 2, h = wide / 2, holes = [];
  for (let x = 13.4; x < l - 4; x += 4.6) [-3.6, 0, 3.6].forEach((y) => holes.push(`<circle cx="${x}" cy="${y}" r=".85"/><circle cx="${-x}" cy="${y}" r=".85"/>`));
  return `${box(-l, -h + 1.7, long, wide, DIM, h)}${box(-l, -h, long, wide, PLASTER, h)}${box(-9.6, -h + 1.4, 19.2, wide - 2.8, PAD, 2)}<g fill="${DIM}">${holes.join("")}</g>${label ? mono(0, 3, 8.6, label, C.ink, 'text-anchor="middle" letter-spacing="-0.2"') : ""}`; };

// x, y, angle, length, label, when it lands, the side it comes from. The first three each mend something.
const FIXES = [
  [72, 14, -13, 46, "fix", 1.12, 1], [27, 33, 9, 46, "fix", 1.88, -1], [108, 1, -24, 44, "fix", 2.46, 1],
  [66, 53, 17, 44, "fix", 2.66, -1], [42, 73, 38, 40, "", 2.79, -1], [42, 73, -38, 40, "", 2.89, 1], [88, 74, -14, 46, "fix", 2.98, 1],
  [38, -33, -30, 30, "", 3.06, -1], [62, 35, -24, 40, "", 3.13, 1], [36, 11, 24, 40, "", 3.19, -1], [101, 41, 12, 40, "", 3.25, 1],
];
const SLOTS = [5, 25, 45, 65];
const LEAN = 8, PIVOT = [106, 95]; // it tips over its right foot

const unit = (y, i) => `<g class="unit u${i}">${box(25, y, 74, 17, UNIT, 2, `stroke="${C.ink}" stroke-width="1.8"`)}<circle class="led" cx="32" cy="${y + 8.5}" r="2.3" fill="${C.lime}"/><circle cx="39.4" cy="${y + 8.5}" r="2.3" fill="${i === 2 ? C.orange : C.lime}"/>
  ${[0, 1, 2, 3, 4, 5, 6].map((k) => box(56 + k * 5.6, y + 4, 3, 9, C.ink, 1.2)).join("")}</g>`;

// from the back of the rack to the unit that jumped out, stretched and squeezed
const coilPath = (to) => `M99 34${[0, 1, 2, 3, 4, 5, 6].map((k) => `L${(99 + ((to - 99) * (k + 0.7)) / 7.4).toFixed(1)} ${k % 2 ? 39.4 : 27.6}`).join("")}L${to} 33`;

const face = `
  ${box(25, -39, 74, 39, SICK, 5)}<ellipse cx="36" cy="-12" rx="5.4" ry="3.6" fill="#ff8fb0"/><ellipse cx="88" cy="-12" rx="5.4" ry="3.6" fill="#ff8fb0"/>
  <g class="eyes"><circle cx="47" cy="-22" r="7.6" fill="${C.paper}"/><circle cx="77" cy="-22" r="7.6" fill="${C.paper}"/><g class="pupils"><circle cx="47" cy="-20.6" r="3.6" fill="${C.ink}"/><circle cx="77" cy="-20.6" r="3.6" fill="${C.ink}"/><circle cx="48.3" cy="-22" r="1.1" fill="${C.paper}"/><circle cx="78.3" cy="-22" r="1.1" fill="${C.paper}"/></g>
    <g class="lids"><path d="M38.6 -21.6A8.4 8.4 0 0 1 55.4 -21.6ZM68.6 -21.6A8.4 8.4 0 0 1 85.4 -21.6Z" fill="${SICK2}"/>${line("M39.4 -21.6H54.6M69.4 -21.6H84.6", 1.7)}</g></g>
  <g class="wince" opacity="0">${line("M41 -26L51 -21.6L41 -17.2M83 -26L73 -21.6L83 -17.2", 2.6)}</g>
  <g class="mouth poorly">${line("M53 -7.4Q56 -11 59 -7.8T65 -7.8T71 -8.4", 2.4)}</g>
  <g class="mouth brave" opacity="0"><path d="M49 -12.4Q62 -8.6 75 -12.4Q72.6 -1.8 62 -1.8Q51.4 -1.8 49 -12.4Z" fill="${C.ink}"/><path d="M52 -11.5Q62 -9 72 -11.5L71 -7.9Q62 -5.9 53 -7.9Z" fill="${C.paper}"/></g>`;

// The thermometer, bulb in the mouth.
const thermometer = `<g transform="translate(70 -8) rotate(-24)">${box(-1, -2.6, 27, 5.2, C.paper, 2.6)}${box(1.6, -1, 15, 2, C.pink, 1)}<circle cx="1.2" r="2.6" fill="${C.pink}"/></g>`;
const icebag = `<g class="ice"><path d="M36 -43.6C32 -54 44 -60 55 -59.4L58 -64H66L69 -59.4C80 -60 92 -54 88 -43.6Q62 -39.6 36 -43.6Z" fill="${ICE}"/>${box(55, -68, 14, 7, C.pink, 3)}${line("M43 -50Q45 -54.4 50 -55.4", 2.4, "#d8f6ff")}</g>`;

const bolt = (x, y, turn, s) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${s})"><g class="bolt"><path d="M-2 0L3.4 -8.6H.6L3.6 -16L-4.6 -6.4H-1.2L-5.4 0Z" fill="${C.yellow}" stroke="${C.yellow}" stroke-width="1" stroke-linejoin="round"/></g></g>`;

const glove = `<path d="M-7.6 -4C-6.4 -9 -7 -13 -6.8 -18.4A4.3 4.3 0 0 1 1.8 -19.2C2.8 -14 2.6 -11 5.6 -8.4L8 -7.8V9H-4Z" fill="${C.paper}"/>
  ${[0, 1, 2, 3].map((k) => box(-10.6 + (k === 3 ? 1.2 : 0), -8 + k * 4.6, 15.4, 5, C.paper, 2.5)).join("")}${line("M-7 -3.2H2M-7.4 1.4H2.4M-7 6H2", 0.9, STEEL)}${box(6.4, -9, 5, 19, C.pink, 2.4)}`;

export default {
  draw: () => `
    <g class="floor">${box(-20, 95, 200, 5, C.ink, 0)}</g>
    <g class="stage"><g class="lean">
      <g class="arm">${line("M30 24C16 34 2 32 .6 17", 5.4)}<g class="glove"><g transform="translate(-1.6 5) rotate(-6) scale(1.12)">${glove}</g></g></g>
      <g class="panel">${box(103, -42, 11, 134, C.grey, 2.5)}${[-24, -16, -8, 64, 72, 80].map((y) => box(106.4, y, 4.4, 3.4, "#6b579a", 1.4)).join("")}</g>
      ${box(26, 90, 14, 6, C.grey, 2)}${box(86, 90, 14, 6, C.grey, 2)}
      ${icebag}
      ${box(18, -45, 88, 137, C.ink, 5)}
      <path class="coil" d="${coilPath(69)}" fill="none" stroke="${STEEL}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" opacity="0"/>
      ${SLOTS.map(unit).join("")}
      ${face}${thermometer}
      <g class="smoke">${[[74, 6, 5], [81, 3, 6], [88, 7, 4.6]].map(([x, y, r]) => `<circle class="puff" cx="${x}" cy="${y}" r="${r}" fill="${STEEL}"/>`).join("")}</g>
      ${bolt(63, 17, -48, 1)}${bolt(75, 15, -8, 1.15)}${bolt(89, 16, 40, 1.05)}
      ${FIXES.map(([x, y, turn, long, label]) => `<g class="fix"><g class="slap"><g transform="translate(${x} ${y}) rotate(${turn})">${plaster(long, label)}</g></g></g>`).join("")}
    </g></g>
    <g class="prop"><g transform="translate(141.6 59.4) rotate(61.4)">${plaster(80, "fix", 16)}</g></g>
    <g class="fall"><g class="screw"><circle r="6" fill="${C.ink}"/><circle r="4.9" fill="${C.yellow}"/>${line("M-2.5 0H2.5M0 -2.5V2.5", 1.7)}</g></g>
    <g class="sweat"><path d="M112 -46C115 -41.6 115.6 -39.6 115.6 -38.4A3.6 3.6 0 0 1 108.4 -38.4C108.4 -39.6 109 -41.6 112 -46Z" fill="${ICE}"/></g>`,

  play(tl, $) {
    const [floor] = $(".floor"), [stage] = $(".stage"), [lean] = $(".lean"), [arm] = $(".arm"), [glove] = $(".glove"), [panel] = $(".panel"), [ice] = $(".ice"), [coil] = $(".coil"), [u1] = $(".u1");
    const [prop] = $(".prop"), [fall] = $(".fall"), [screw] = $(".screw"), [sweat] = $(".sweat"), [lids] = $(".lids"), [pupils] = $(".pupils"), [eyes] = $(".eyes"), [wince] = $(".wince"), [poorly] = $(".poorly"), [brave] = $(".brave"), [led] = $(".led");
    const fixes = $(".fix"), slaps = $(".slap"), bolts = $(".bolt"), puffs = $(".puff");
    const start = (el, vars) => tl.set(el, { ...vars, immediateRender: true }, 0);
    start(lean, at(...PIVOT)); start(panel, at(108, 92)); start(u1, at(32, 34)); start(ice, at(62, -44)); start(glove, at(0, 14)); start(arm, { x: 62 });
    start(bolts, { ...at(0, 0), scale: 0 }); [[74, 6], [81, 3], [88, 7]].forEach(([x, y], i) => start(puffs[i], { ...at(x, y), scale: 0 }));
    FIXES.forEach(([x, y, , , , , side], i) => { start(slaps[i], at(x, y)); start(fixes[i], { x: side * 215, y: -70, opacity: 0 }); });
    start(prop, { ...at(158, 92), x: 130, y: -20 }); start(fall, { x: 30, y: 74 }); start(screw, { ...at(0, 0), scale: 0 }); start(sweat, { ...at(112, -46), scale: 0 });

    tl.fromTo(floor, { x: 200 }, { x: 0, duration: 0.4, ease: "power3.out" }, 0);
    tl.fromTo(stage, { x: 205 }, { x: 0, duration: 0.46, ease: "power3.out" }, 0);
    tl.fromTo(lean, { rotation: 5 }, { rotation: 0, duration: 0.5, ease: "back.out(3)" }, 0.16);
    tl.fromTo(ice, { rotation: 8 }, { rotation: -3, duration: 0.6, ease: "back.out(4)" }, 0.24);

    const flinch = (t, side, long) => { // the plaster lands, the patient feels it
      tl.set(eyes, { opacity: 0 }, t); tl.set(wince, { opacity: 1 }, t); if (long) { tl.set(eyes, { opacity: 1 }, t + long); tl.set(wince, { opacity: 0 }, t + long); }
    };
    const nudge = (t, side, d) => tl.to(lean, { rotation: -side * 1.7, duration: d * 0.35, ease: "power2.out" }, t).to(lean, { rotation: 0, duration: d * 0.65, ease: "power2.inOut" }, t + d * 0.35);
    FIXES.forEach(([, , , , , t, side], i) => {
      const fly = i < 3 ? 0.2 : 0.14;
      tl.set(fixes[i], { opacity: 1 }, t - fly); // still off the card
      tl.to(fixes[i], { x: 0, y: 0, duration: fly, ease: "power1.in" }, t - fly);
      tl.fromTo(slaps[i], { rotation: side * 40 }, { rotation: 0, duration: fly, ease: "power1.in", immediateRender: false }, t - fly);
      tl.fromTo(slaps[i], { scale: 1.22 }, { scale: 1, duration: 0.16, ease: "back.out(2.5)", immediateRender: false }, t);
      if (i < 3) { flinch(t, side, 0.2); nudge(t, side, 0.2); }
    });
    flinch(FIXES[3][5], 0, 0); // and it does not get to open its eyes again until the last one is on
    FIXES.slice(3).forEach(([, , , , , t, side], i, all) => nudge(t, side, all[i + 1] ? all[i + 1][5] - t : 0.06));

    // 1: sparks
    [0.6, 0.74, 0.88].forEach((t, n) => bolts.forEach((b, i) => { tl.fromTo(b, { scale: 0 }, { scale: 1 + ((i + n) % 3) * 0.12, duration: 0.05, ease: "power2.out", immediateRender: false }, t + i * 0.02); tl.to(b, { scale: 0, duration: 0.06, ease: "power2.in" }, t + 0.08 + i * 0.02); }));
    tl.set(led, { attr: { fill: C.pink } }, 0.6); tl.set(led, { attr: { fill: C.lime } }, 1.12);
    tl.to(pupils, { y: 2.4, x: 1, duration: 0.12 }, 0.68);
    puffs.forEach((p, i) => { tl.to(p, { scale: 1, duration: 0.2, ease: "power2.out" }, 0.8 + i * 0.06); tl.to(p, { x: 20 + i * 5, y: -26 - i * 4, duration: 0.6, ease: "power1.out" }, 0.8 + i * 0.06); tl.to(p, { scale: 0, duration: 0.3, ease: "power2.in" }, 1.12 + i * 0.06); });

    // 2: a unit on a spring
    const OUT = -28;
    tl.set(coil, { opacity: 1 }, 1.44); tl.fromTo(coil, { attr: { d: coilPath(94) } }, { attr: { d: coilPath(69) }, duration: 0.34, ease: "back.out(2.6)", immediateRender: false }, 1.44);
    tl.to(u1, { x: OUT, rotation: -7, duration: 0.34, ease: "back.out(2.6)" }, 1.44);
    tl.to(pupils, { x: -2, y: 2.4, duration: 0.12 }, 1.5);
    tl.to(u1, { x: 0, rotation: 0, duration: 0.07, ease: "power2.in" }, 1.81); tl.to(coil, { attr: { d: coilPath(94) }, duration: 0.07, ease: "power2.in" }, 1.81); tl.set(coil, { opacity: 0 }, 1.88);

    // 3: the side panel lets go
    tl.to(panel, { rotation: 17, duration: 0.32, ease: "bounce.out" }, 2.06);
    tl.to(pupils, { x: 2.4, y: 1, duration: 0.12 }, 2.12);
    tl.to(panel, { rotation: 2.4, duration: 0.07, ease: "power2.in" }, 2.39);

    // Over it goes... no, wait.
    tl.to(lean, { rotation: LEAN + 4, duration: 0.26, ease: "power2.in" }, 3.32);
    tl.to(prop, { x: 0, y: 0, duration: 0.2, ease: "power2.in" }, 3.4);
    tl.to(lean, { rotation: LEAN, duration: 0.34, ease: "back.out(3)" }, 3.6);
    tl.to(prop, { scaleY: 0.96, duration: 0.07, yoyo: true, repeat: 1, ease: "power2.out" }, 3.6);
    tl.to(ice, { rotation: 7, duration: 0.3, ease: "back.out(2)" }, 3.5);

    // I'm fine.
    tl.set([wince, poorly, lids], { opacity: 0 }, 3.82); tl.set([eyes, brave], { opacity: 1 }, 3.82); tl.set(pupils, { x: 0, y: -0.6 }, 3.8);
    tl.fromTo(brave, { scaleY: 0.4, transformOrigin: "50% 0%" }, { scaleY: 1, duration: 0.18, ease: "back.out(2)", immediateRender: false }, 3.82);
    tl.to(arm, { x: 0, duration: 0.3, ease: "back.out(1.6)" }, 3.76);
    tl.to(glove, { rotation: -10, duration: 0.12, yoyo: true, repeat: 1, ease: "sine.inOut" }, 4.04);
    tl.to(sweat, { scale: 1, duration: 0.2, ease: "back.out(2)" }, 4.0).to(sweat, { y: 9, duration: 0.7, ease: "sine.in" }, 4.1);

    // One last screw.
    const DROP = 4.12, GROUND = 89;
    tl.to(screw, { scale: 1, duration: 0.06, ease: "power2.out" }, DROP);
    tl.to(fall, { y: GROUND, duration: 0.13, ease: "power2.in" }, DROP + 0.04).to(fall, { y: GROUND - 7, duration: 0.1, ease: "power2.out" }).to(fall, { y: GROUND, duration: 0.1, ease: "power2.in" });
    tl.to(fall, { x: -4, duration: 0.6, ease: "power1.out" }, DROP + 0.1);
    tl.to(screw, { rotation: -430, duration: 0.6, ease: "power1.out" }, DROP + 0.1);
    tl.to(pupils, { x: -3, y: 2, duration: 0.14, ease: "power2.out" }, DROP + 0.26);
    [LEAN + 0.7, LEAN - 0.3, LEAN + 0.4, LEAN].forEach((r, i) => tl.to(lean, { rotation: r, duration: 0.16, ease: "sine.inOut" }, 4.2 + i * 0.16));
  },
};
