import { C, box, display, mono } from "./kit.js";

// The self-hosted model is asked about the outage. It caused the outage.
const LINES = ["You’re", "absolutely", "right!"], BLUE = "#35b4f5", BUBBLE = "#e6d8f7";
const pivot = (x, y) => `data-svg-origin="${x} ${y}"`; // GSAP reads the origin to scale and turn around from here
const drop = (x, y, k) => `<path class="drop" ${pivot(x, y - 5 * k)} d="M${x} ${y - 5 * k}C${x + 1.4 * k} ${y - 2.4 * k} ${x + 3 * k} ${y - k} ${x + 3 * k} ${y + k}A${3 * k} ${3 * k} 0 0 1 ${x - 3 * k} ${y + k}C${x - 3 * k} ${y - k} ${x - 1.4 * k} ${y - 2.4 * k} ${x} ${y - 5 * k}Z" fill="${BLUE}"/>`;
const typed = (text) => [...text].map((c) => `<tspan class="ch">${c}</tspan>`).join("");

export default {
  draw: () => `
    <clipPath id="c08a"><rect x="-6" y="-42" width="172" height="140" rx="9"/></clipPath>
    <clipPath id="c08a-e"><circle cx="15.5" cy="47" r="7"/><circle cx="32.5" cy="47" r="7"/></clipPath>
    <g class="window"><g clip-path="url(#c08a)">
      ${box(-6, -42, 172, 140, C.paper, 0)}${box(-6, -42, 172, 17, C.ink, 0)}
      <circle cx="4" cy="-33.5" r="2.6" fill="${C.pink}"/><circle cx="12" cy="-33.5" r="2.6" fill="${C.yellow}"/><circle cx="20" cy="-33.5" r="2.6" fill="${C.lime}"/>
      ${mono(80, -31, 7, "localhost:11434", C.paper, 'text-anchor="middle"')}
      ${box(4, 82, 134, 11, "#efe6f8", 5.5)}<rect class="p-caret" x="10" y="84.5" width="1.4" height="6" fill="${C.ink}"/>
      <circle cx="150" cy="87.5" r="6.5" fill="${C.pink}"/><path d="M150 91V84.500M147 87.300L150 84.300L153 87.3" stroke="${C.paper}" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
      <g class="ask" ${pivot(158, -2)}>${box(48, -19, 110, 20, C.pink, 8)}${box(146, -11, 12, 12, C.pink, 1.5)}${display(103, -5.3, 11, "why is prod down?", C.paper, 'text-anchor="middle"')}</g>
      <g class="p-bot" ${pivot(24, 76)}>
        ${box(22.5, 14, 3, 10, C.ink, 0)}<circle class="ping" ${pivot(24, 12)} cx="24" cy="12" r="4" fill="${C.pink}"/>
        ${box(-2, 40, 6, 16, "#0d6b5c", 3)}${box(44, 40, 6, 16, "#0d6b5c", 3)}
        ${box(1, 22, 46, 54, C.teal, 15)}
        <g class="eyes" ${pivot(24, 47)}><circle cx="15.5" cy="47" r="7" fill="${C.paper}"/><circle cx="32.5" cy="47" r="7" fill="${C.paper}"/>
          <g clip-path="url(#c08a-e)"><g class="pupils"><circle class="pupil" ${pivot(15.5, 47)} cx="15.5" cy="47" r="3.5" fill="${C.ink}"/><circle class="pupil" ${pivot(32.5, 47)} cx="32.5" cy="47" r="3.5" fill="${C.ink}"/></g></g></g>
        <g class="brows"><path class="brow" ${pivot(15.5, 36)} d="M10.5 36H20.5" stroke="${C.ink}" stroke-width="2.4" stroke-linecap="round"/><path class="brow" ${pivot(32.5, 36)} d="M27.5 36H37.5" stroke="${C.ink}" stroke-width="2.4" stroke-linecap="round"/></g>
        <path class="grin" ${pivot(24, 60)} d="M15 59H33A9 9 0 0 1 15 59Z" fill="${C.ink}"/><path class="grin" ${pivot(24, 60)} d="M15 59H33V61H15Z" fill="${C.paper}"/>
        <g class="grit" ${pivot(24, 63)}>${box(13, 58.5, 22, 9, C.ink, 4)}${box(14.5, 60, 19, 6, C.paper, 2.5)}<path d="M19.25 60V66M24 60V66M28.75 60V66M14.5 63H33.5" stroke="${C.ink}" stroke-width="1"/></g>
        ${drop(43, 31, 1.5)}${drop(4, 41, 1.15)}${drop(-1.5, 28, 0.9)}${drop(52.5, 26, 1)}</g>
      <g class="say" ${pivot(56, 72)}><path d="M60 66L52 75L68 75Z" fill="${BUBBLE}"/><rect class="bubble" x="56" y="54" width="44" height="21" rx="8" fill="${BUBBLE}"/>
        <g class="dots">${[68, 78, 88].map((x) => `<circle class="dot" ${pivot(x, 64.5)} cx="${x}" cy="64.5" r="3" fill="${C.ink}"/>`).join("")}</g>
        ${LINES.map((l, i) => display(63, 27.5 + i * 18.5, 17.5, "\u0000", C.ink).replace(/&#0;|\u0000/, typed(l))).join("")}</g>
    </g>`,

  play(tl, $) {
    const start = (targets, vars) => tl.set(targets, { ...vars, immediateRender: true }, 0);
    const dots = $(".dot"), drops = $(".drop"), chars = $(".ch"), [bubble] = $(".bubble"), [say] = $(".say"), pupils = $(".pupils"), brows = $(".brow");
    start(chars, { visibility: "hidden" });
    start(drops, { scale: 0 });
    start($(".grit"), { scaleX: 0 });
    tl.from($(".window"), { y: 325, duration: 0.55, ease: "back.out(0.8)" }, 0);
    tl.fromTo($(".ask"), { scale: 0 }, { scale: 1, duration: 0.32, ease: "back.out(1.5)" }, 0.4);
    // Reads the question, then thinks very hard about it.
    tl.to(pupils, { x: 2.6, y: -3, duration: 0.2, ease: "power2.out" }, 0.5);
    tl.fromTo(say, { scale: 0 }, { scale: 1, duration: 0.28, ease: "back.out(1.7)" }, 0.95);
    tl.to(pupils, { x: -1.5, y: -3.2, duration: 0.25, ease: "power2.inOut" }, 1.05);
    tl.to($(".p-bot"), { rotation: -4, duration: 0.3, ease: "power2.inOut" }, 1.0);
    dots.forEach((d, i) => [0, 1, 2].forEach((k) => tl.to(d, { y: -4, duration: 0.13, yoyo: true, repeat: 1, ease: "sine.inOut" }, 1.12 + i * 0.09 + k * 0.32)));
    tl.to($(".ping"), { scale: 1.35, duration: 0.14, yoyo: true, repeat: 5, ease: "sine.inOut" }, 1.05);
    // Absolute confidence.
    const say0 = 1.96;
    tl.to(dots, { scale: 0, duration: 0.1, stagger: 0.02, ease: "power2.in" }, say0);
    tl.to(bubble, { attr: { y: 8, width: 102, height: 67 }, duration: 0.28, ease: "back.out(1.2)" }, say0 + 0.08);
    chars.forEach((c, i) => tl.set(c, { visibility: "visible" }, say0 + 0.24 + i * 0.034));
    const done = say0 + 0.24 + chars.length * 0.034;
    tl.to($(".p-bot"), { rotation: 0, duration: 0.25, ease: "back.out(2)" }, say0 + 0.05);
    tl.to(pupils, { x: 1, y: 0, duration: 0.18, ease: "power2.out" }, say0 + 0.05);
    tl.to(brows, { y: -3, duration: 0.2, ease: "back.out(2)" }, say0 + 0.1);
    // Then it hears itself.
    const oh = done + 0.22;
    tl.to($(".grin"), { scaleX: 0, duration: 0.09, ease: "power2.in" }, oh);
    tl.to($(".grit"), { scaleX: 1, duration: 0.18, ease: "back.out(2)" }, oh + 0.08);
    tl.to($(".pupil"), { scale: 0.68, duration: 0.14, ease: "power2.out" }, oh);
    tl.to(brows[0], { rotation: -16, y: -1.5, duration: 0.2, ease: "back.out(2)" }, oh);
    tl.to(brows[1], { rotation: 16, y: -1.5, duration: 0.2, ease: "back.out(2)" }, oh);
    drops.forEach((d, i) => {
      tl.to(d, { scale: 1, duration: 0.24, ease: "back.out(2.5)" }, oh + 0.12 + i * 0.16);
      tl.to(d, { y: 8, duration: 4.85 - (oh + 0.5 + i * 0.12), ease: "power1.in" }, oh + 0.5 + i * 0.12);
    });
    tl.to(pupils, { x: -4, duration: 0.16, ease: "power3.out" }, oh + 0.35);
    tl.to(pupils, { x: 4, duration: 0.16, ease: "power3.inOut" }, oh + 0.85);
    tl.to(pupils, { x: -4, duration: 0.16, ease: "power3.inOut" }, oh + 1.3);
    tl.to($(".eyes"), { scaleY: 0.08, duration: 0.06, yoyo: true, repeat: 1 }, oh + 0.68);
    tl.to($(".p-bot"), { x: 0.7, duration: 0.05, yoyo: true, repeat: 25, ease: "sine.inOut" }, oh + 0.4);
    [0.6, 1.4, 2.2, 3.0, 3.8].forEach((t) => { tl.set($(".p-caret"), { opacity: 0 }, t); tl.set($(".p-caret"), { opacity: 1 }, t + 0.4); });
  },
};
