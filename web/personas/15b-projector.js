import { C, at, box, display, mono } from "./kit.js";

// Home cinema night: the projector warms up, 3, 2, 1... buffering, 99%, for ever. Somebody in the audience takes out a phone.
const LAMP = "#fff3c4", GLOW = "#c9b9f2";
const S = { x: 62, y: -22, w: 106, h: 70 }; // the screen
const cx = S.x + S.w / 2, cy = S.y + S.h / 2;
const LENS = [41, 40];
const RING = 21;
const STEPS = ["3", "2", "1"];
const PERCENT = [[4, 2.32], [38, 2.44], [71, 2.56], [92, 2.68], [98, 2.84], [99, 3.08]];

const reel = (x, y, r) => `<g class="reel"><circle cx="${x}" cy="${y}" r="${r}" fill="${C.pink}"/>${[0, 72, 144, 216, 288].map((a) => { const q = (a * Math.PI) / 180; return `<circle cx="${(x + Math.cos(q) * r * 0.58).toFixed(2)}" cy="${(y + Math.sin(q) * r * 0.58).toFixed(2)}" r="${r * 0.21}" fill="${C.ink}"/>`; }).join("")}<circle cx="${x}" cy="${y}" r="${r * 0.18}" fill="${C.paper}"/></g>`;

const projector = `<g class="projector">
  <path d="M10 58L-2 97M20 58L32 97" stroke="${C.ink}" stroke-width="5" stroke-linecap="round"/>
  <g class="machine">
    ${reel(2, 8, 14)}${reel(27, 12, 11)}
    ${box(-8, 24, 40, 36, C.yellow, 4)}<path d="M-8 50H32V56a4 4 0 0 1 -4 4H-4a4 4 0 0 1 -4 -4Z" fill="${C.orange}"/>
    ${box(31, 33, 6, 14, C.ink, 1)}<path d="M37 34.5L42.5 31.5V48.5L37 45.5Z" fill="${C.ink}"/>
    <circle cx="4" cy="37" r="7" fill="${C.ink}"/><circle class="lamp" cx="4" cy="37" r="4.6" fill="${LAMP}"/>
    ${[30, 34.5, 39].map((y) => box(17, y, 9, 2.2, C.orange, 1)).join("")}
    <circle class="dot" cx="-1" cy="55" r="1.7" fill="${C.lime}"/>
  </g></g>`;

const SKIN = "#d9926a", BUN = [84, 68], CUT = [127, 69], PHONE = [156, 62]; // three middles
const audience = `
  <g class="bun"><circle cx="${BUN[0]}" cy="${BUN[1] - 17}" r="7.4" fill="${C.orange}"/><circle cx="${BUN[0]}" cy="${BUN[1]}" r="15" fill="${C.orange}"/><path d="M${BUN[0] - 7.5} ${BUN[1] - 12.4}q7.5 4 15 0" fill="none" stroke="${C.lime}" stroke-width="3" stroke-linecap="round"/></g>
  <g class="cut">${box(CUT[0] - 6, CUT[1] + 6, 12, 16, SKIN, 0)}<circle cx="${CUT[0] - 15}" cy="${CUT[1] + 1.5}" r="3.8" fill="${SKIN}"/><circle cx="${CUT[0] + 15}" cy="${CUT[1] + 1.5}" r="3.8" fill="${SKIN}"/>
    <path d="M${CUT[0] - 15} ${CUT[1] - 1}a15 15 0 0 1 30 0v2a15 11 0 0 1 -30 0Z" fill="${C.ink}"/></g>
  <g clip-path="url(#g15b)"><g class="phone"><path d="M${PHONE[0] + 4} ${PHONE[1] + 40}V${PHONE[1] + 11}" stroke="${SKIN}" stroke-width="10" stroke-linecap="round"/>
    ${box(PHONE[0] - 9, PHONE[1] - 16, 18, 31, C.paper, 3.2)}${box(PHONE[0] - 6.8, PHONE[1] - 12.6, 13.6, 24.6, C.pink, 1.2)}<path d="M${PHONE[0] - 3.2} ${PHONE[1] - 5.4}v10.4l8.4 -5.2Z" fill="${C.paper}"/>
    <path d="M${PHONE[0] + 10} ${PHONE[1] + 4}h-4.4M${PHONE[0] + 10} ${PHONE[1] + 8.6}h-4.4M${PHONE[0] + 10} ${PHONE[1] + 13.2}h-4.4" stroke="${SKIN}" stroke-width="3.8" stroke-linecap="round"/></g></g>`;
const sofa = `${box(64, 92, 7, 8, C.ink, 1)}${box(152, 92, 7, 8, C.ink, 1)}${box(56, 80, 111, 17, C.teal, 6)}${box(49, 84, 17, 13.5, "#0f8a75", 5.5)}${box(155, 84, 17, 13.5, "#0f8a75", 5.5)}`;

export default {
  draw: () => `
    <clipPath id="c15b"><rect x="${S.x}" y="${S.y}" width="${S.w}" height="${S.h}"/></clipPath>
    <clipPath id="g15b"><rect x="100" y="-20" width="100" height="114"/></clipPath>
    <g class="p-screen">
      ${box(S.x - 3, S.y - 6, S.w + 6, 6, C.ink, 2)}${box(S.x, S.y, S.w, S.h, C.grey, 0)}${box(S.x - 3, S.y + S.h, S.w + 6, 4, C.ink, 2)}
      <path d="M${cx - 6} ${S.y - 6}L${cx - 20} -90M${cx + 6} ${S.y - 6}L${cx + 20} -90" stroke="${C.ink}" stroke-width="1.6"/>
    </g>
    <path class="beam" d="M${LENS[0]} ${LENS[1] - 5}L${S.x} ${S.y}V${S.y + S.h}L${LENS[0]} ${LENS[1] + 5}Z" fill="${LAMP}" opacity="0.34"/>
    <g class="picture" clip-path="url(#c15b)"><g class="light">
      ${box(S.x, S.y, S.w, S.h, LAMP, 0)}
      <g class="leader"><circle class="sweep" cx="${cx}" cy="${cy}" r="14.5" fill="none" stroke="${C.orange}" stroke-width="29" pathLength="100" stroke-dasharray="0 101" transform="rotate(-90 ${cx} ${cy})"/>
        <path d="M${cx} ${S.y}V${S.y + S.h}M${S.x} ${cy}H${S.x + S.w}" stroke="${C.ink}" stroke-width="1.4"/>
        <circle cx="${cx}" cy="${cy}" r="29" fill="none" stroke="${C.ink}" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="24" fill="none" stroke="${C.ink}" stroke-width="2"/>
        ${STEPS.map((n) => display(cx, cy + 14, 39, n, C.ink, 'text-anchor="middle" class="count"')).join("")}</g>
      <g class="buffer">${box(S.x, S.y, S.w, S.h, C.deep, 0)}
        <circle cx="${cx}" cy="${cy - 5}" r="${RING}" fill="none" stroke="${C.violet}" stroke-width="6"/>
        <g class="spin"><circle class="ring" cx="${cx}" cy="${cy - 5}" r="${RING}" fill="none" stroke="${C.pink}" stroke-width="6" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100"/></g>
        ${PERCENT.map(([n]) => display(cx, cy - 0.5, 13, `${n}%`, C.paper, 'text-anchor="middle" class="percent"')).join("")}
        ${mono(cx, cy + 29, 8, "buffering", C.paper, 'text-anchor="middle"')}</g>
    </g></g>
    ${projector}
    <g class="audience">${audience}${sofa}</g>`,
  play(tl, $) {
    const [screen] = $(".p-screen"), [projector] = $(".projector"), [machine] = $(".machine"), [audience] = $(".audience"), [beam] = $(".beam"), [light] = $(".light"), [lamp] = $(".lamp"), [dot] = $(".dot");
    const reels = $(".reel"), [sweep] = $(".sweep"), counts = $(".count"), [buffer] = $(".buffer"), [ring] = $(".ring"), [spin] = $(".spin"), percents = $(".percent"), [bun] = $(".bun"), [cut] = $(".cut"), [phone] = $(".phone");
    const start = (el, vars) => tl.set(el, { ...vars, immediateRender: true }, 0); // pivots are set once, before anything is scaled
    start(machine, at(15, 60)); start(reels[0], at(2, 8)); start(reels[1], at(27, 12)); start(beam, at(...LENS)); start(light, at(cx, cy)); start(buffer, at(cx, cy));
    start(lamp, at(4, 37)); start(spin, at(cx, cy - 5)); start(bun, at(BUN[0], 90)); start(cut, at(CUT[0], 90)); start(phone, at(PHONE[0], 96));
    start([beam, lamp], { scale: 0 });
    start([light, buffer], { scaleY: 0 });
    start([...[...counts].slice(1), ...[...percents].slice(1)], { opacity: 0 });
    start(phone, { y: 52, rotation: 14 });

    tl.from(projector, { x: -75, duration: 0.5, ease: "power3.out" }, 0);
    tl.from(screen, { y: -150, duration: 0.6, ease: "back.out(1.1)" }, 0.05);
    tl.from(audience, { x: 135, duration: 0.55, ease: "power3.out" }, 0.12);

    // Warming up: it rattles, the reels start, the lamp catches, the beam opens.
    tl.to(machine, { rotation: 1.6, duration: 0.05, yoyo: true, repeat: 9, ease: "sine.inOut" }, 0.62);
    tl.to(reels, { rotation: 200, duration: 0.5, ease: "power2.in" }, 0.62);
    tl.to(reels, { rotation: 1000, duration: 1.1, ease: "none" }, 1.12);
    tl.to(lamp, { scale: 0.5, duration: 0.08, ease: "power2.out" }, 0.78);
    tl.to(lamp, { scale: 0.2, duration: 0.08, ease: "power2.in" }, 0.88);
    tl.to(lamp, { scale: 1, duration: 0.14, ease: "back.out(2.5)" }, 0.98);
    tl.to(beam, { scale: 1, duration: 0.18, ease: "power2.in" }, 1.02);
    tl.to(light, { scaleY: 1, duration: 0.18, ease: "power3.out" }, 1.19);

    // 3, 2, 1
    const TICK = 0.32, GO = 1.32;
    STEPS.forEach((_, i) => {
      const t = GO + i * TICK;
      tl.fromTo(sweep, { attr: { "stroke-dasharray": "0 101" } }, { attr: { "stroke-dasharray": "100 101" }, duration: TICK - 0.02, ease: "none", immediateRender: false }, t);
      if (i) { tl.set(counts[i - 1], { opacity: 0 }, t); tl.set(counts[i], { opacity: 1 }, t); }
    });

    // ...and buffering. The film stops with it.
    const STOP = GO + 3 * TICK;
    tl.to(buffer, { scaleY: 1, duration: 0.14, ease: "power3.out" }, STOP);
    tl.to(reels, { rotation: 1080, duration: 0.5, ease: "power3.out" }, STOP - 0.06);
    PERCENT.forEach(([n, t], i) => {
      tl.to(ring, { attr: { "stroke-dasharray": `${n * 0.88} 100` }, duration: 0.1, ease: "power1.out" }, t);
      if (i) { tl.set(percents[i - 1], { opacity: 0 }, t); tl.set(percents[i], { opacity: 1 }, t); }
    });
    tl.to(spin, { rotation: 900, duration: 4.8 - STOP, ease: "none" }, STOP);
    [3.3, 3.75, 4.2, 4.6].forEach((t) => tl.to(reels, { rotation: 1092, duration: 0.06, yoyo: true, repeat: 1, ease: "power1.inOut" }, t)); // it does try
    tl.to(dot, { opacity: 0.2, duration: 0.08, yoyo: true, repeat: 11, repeatDelay: 0.12, ease: "none" }, 2.4);

    // One of them has seen this before.
    tl.to(phone, { y: 0, rotation: 0, duration: 0.42, ease: "back.out(1.4)" }, 3.36);
    tl.to(cut, { rotation: 7, x: 0.5, y: 1.5, duration: 0.3, ease: "power2.inOut" }, 3.55);
    tl.to(bun, { rotation: 7, x: 2, duration: 0.34, ease: "back.out(1.6)" }, 4.05);
    tl.to(phone, { y: 1.4, duration: 0.2, yoyo: true, repeat: 3, ease: "sine.inOut" }, 3.95);
  },
};
