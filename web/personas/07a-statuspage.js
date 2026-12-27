import { C, box, cut, display, mono } from "./kit.js";

// A status page where the services have the odd bad day and only one row is in real trouble: you.
const BARS = 40, X = 4, W = 152; // service rows
const MINE = 30, MX = 38, MW = 118; // your row
const BAD = { 0: { 23: C.orange }, 1: { 9: C.pink, 10: C.orange, 31: C.orange }, 2: { 17: C.orange } }; // pods have off days
const UPTIME = ["99.8%", "98.1%", "99.9%"];
const pivot = (x, y) => `data-svg-origin="${x} ${y}"`; // GSAP reads the origin to scale and turn around from here

const row = (name, i) => {
  const y = i * 20 - 6, step = W / BARS;
  return `${mono(X, y, 7, cut(name, 16), C.ink)}${mono(X + W, y, 7, UPTIME[i], C.teal, 'text-anchor="end"')}
    <g class="bars">${Array.from({ length: BARS }, (_, k) => `<rect class="bar" ${pivot(0, y + 11.6)} x="${(X + k * step).toFixed(2)}" y="${y + 2.6}" width="2.7" height="9" rx="0.8" fill="${BAD[i][k] || C.teal}"/>`).join("")}</g>`;
};
const banner = (y, fill, ink, text, icon) => `<g>${box(X - 3, y, W + 6, 18, fill, 4)}<circle cx="13" cy="${y + 9}" r="5.4" fill="${ink}"/>${icon}${display(23, y + 12.6, 10, text, ink)}</g>`;

export default {
  draw: ({ kept = [], streak }) => {
    const names = [...kept, "traefik", "postgres", "grafana"].slice(0, 3);
    const step = MW / MINE, bars = (cls, fill) => Array.from({ length: MINE }, (_, k) => `<rect class="${cls}" ${pivot(0, 85)} x="${(MX + k * step).toFixed(2)}" y="69" width="2.8" height="16" rx="0.8" fill="${fill}"/>`).join("");
    return `
    <clipPath id="c07a"><rect x="${X - 3}" y="-35" width="${W + 6}" height="18" rx="4"/></clipPath>
    <clipPath id="c07a-s"><rect x="96" y="54" width="62" height="13"/></clipPath>
    <clipPath id="c07a-l"><circle cx="12" cy="70" r="3.5"/><circle cx="22" cy="70" r="3.5"/></clipPath>
    <g class="panel">${box(-6, -42, 172, 140, C.paper, 8)}
      <g clip-path="url(#c07a)"><g class="banner">
        ${banner(-35, C.teal, C.paper, "All systems operational", `<path d="M10.3 -26L12.3 -23.800L15.9 -28.2" fill="none" stroke="${C.teal}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`)}
        ${banner(-17, C.orange, C.ink, "Partial outage: you", `${box(12.1, -11.6, 1.8, 4.6, C.orange, 0.9)}<circle cx="13" cy="-5" r="1.1" fill="${C.orange}"/>`)}
      </g></g>
      ${names.map(row).join("")}
      ${box(-2, 50, 164, 44, "#efe4fa", 5)}<g class="alarm">${box(-2, 50, 164, 44, "#ffe3bf", 5)}</g>
      <clipPath id="c07a-f"><rect x="2" y="55" width="30" height="34" rx="5"/></clipPath>
      <g clip-path="url(#c07a-f)">${box(2, 55, 30, 34, C.pink, 5)}<g class="face">
        <path d="M2 94C2 84 9 82.5 17 82.5S32 84 32 94Z" fill="${C.ink}"/>${box(13, 78, 8, 8, "#e9a27c", 3)}
        ${box(4.6, 68, 5, 7, "#e9a27c", 2.5)}${box(24.4, 68, 5, 7, "#e9a27c", 2.5)}${box(6.5, 58, 21, 25, "#ffc6a1", 9)}
        <path d="M5.8 69C4.5 60 8 57 11 58.500C11 55 17 55.5 18 57.500C22 55 29.5 58 28.2 69L26.5 69C26.5 66 25.5 64.5 24.5 63.500C21 65.5 17 63 15.5 63.500C12 65.5 9 63.5 8.5 65.500C7.8 67 7.6 68 7.5 69Z" fill="${C.ink}"/>
        <path class="bag" d="M8.6 73.600Q12 77.2 15.4 73.6" fill="none" stroke="#c9748a" stroke-width="1.3" stroke-linecap="round"/><path class="bag" d="M18.6 73.600Q22 77.2 25.4 73.6" fill="none" stroke="#c9748a" stroke-width="1.3" stroke-linecap="round"/>
        <circle cx="12" cy="70" r="3.4" fill="${C.paper}"/><circle cx="22" cy="70" r="3.4" fill="${C.paper}"/>
        <g class="pupils"><circle cx="12" cy="70" r="1.6" fill="${C.ink}"/><circle cx="22" cy="70" r="1.6" fill="${C.ink}"/></g>
        <g clip-path="url(#c07a-l)"><rect class="lid" x="8" y="60" width="8" height="6.5" fill="#e9a27c"/><rect class="lid" x="18" y="60" width="8" height="6.5" fill="#e9a27c"/></g>
        <path class="smile" ${pivot(17, 78)} d="M13.5 77.200Q17 80.8 20.5 77.2" fill="none" stroke="${C.ink}" stroke-width="1.5" stroke-linecap="round"/>
        <path class="meh" ${pivot(17, 78.5)} d="M13 79Q14.4 77.2 15.8 78.600T18.6 78.600T21.2 78.2" fill="none" stroke="${C.ink}" stroke-width="1.5" stroke-linecap="round"/></g></g>
      ${display(MX, 64, 11, "you", C.ink)}
      <g clip-path="url(#c07a-s)"><g class="status">${mono(156, 63, 7, "100%", C.teal, 'text-anchor="end"')}
        <g class="deg">${box(109, 69.5, 47, 11.5, C.orange, 3)}${mono(132.5, 77.6, 7, "degraded", C.ink, 'text-anchor="middle"')}</g></g></g>
      <g class="mine">${bars("ok", C.teal)}</g><g class="amber">${bars("am", C.orange)}</g>
      ${mono(MX, 92, 6, `${streak} days ago`, "#7c68a6")}${mono(MX + MW, 92, 6, "today", "#7c68a6", 'text-anchor="end"')}
    </g>`;
  },

  play(tl, $) {
    const start = (targets, vars) => tl.set(targets, { ...vars, immediateRender: true }, 0);
    tl.from($(".panel"), { x: 190, duration: 0.55, ease: "back.out(0.9)" }, 0);
    start($(".alarm"), { opacity: 0 });
    // Uptime rolls in from the left, row after row.
    [...$(".bars")].forEach((row, i) => tl.fromTo(row.children, { scaleY: 0 }, { scaleY: 1, duration: 0.22, stagger: 0.018, ease: "back.out(2)" }, 0.35 + i * 0.16));
    const ok = $(".ok"), am = [...$(".am")];
    const calm = MINE - 6;
    tl.fromTo([...ok], { scaleY: 0 }, { scaleY: 1, duration: 0.22, stagger: 0.034, ease: "back.out(2)" }, 0.85);
    tl.to($(".pupils"), { x: 1.5, duration: 0.25, ease: "power2.out" }, 0.95); // watching its own row
    // Then it catches up with you: the newest days go amber and the rot runs back to the left.
    tl.fromTo(am, { scaleY: 0 }, { scaleY: 1, duration: 0.2, stagger: { each: 0.022, from: "end" }, ease: "back.out(1.4)" }, 2.02);
    tl.to(am, { scaleY: 1, duration: 0.15, stagger: { each: 0.022, from: "end" } }, 2.24);
    // The sign turns over.
    tl.to($(".banner"), { y: -18, duration: 0.36, ease: "back.out(1.5)" }, 2.3);
    tl.to($(".status"), { y: -14, duration: 0.36, ease: "back.out(1.5)" }, 2.42);
    tl.set($(".alarm"), { opacity: 1 }, 2.42);
    // You, noticing.
    start($(".meh"), { scaleX: 0 });
    start($(".bag"), { opacity: 0 });
    tl.to($(".pupils"), { x: 0, y: 0.8, duration: 0.3, ease: "power2.inOut" }, 2.3);
    tl.to($(".smile"), { scaleX: 0, duration: 0.1, ease: "power2.in" }, 2.36);
    tl.to($(".meh"), { scaleX: 1, duration: 0.2, ease: "back.out(2)" }, 2.46);
    tl.set($(".bag"), { opacity: 1 }, 2.42);
    tl.to($(".lid"), { y: 3.4, duration: 0.5, ease: "power2.inOut" }, 2.36);
    // Blinking amber, and one eye fighting to stay open.
    tl.set(ok, { opacity: 0 }, 2.86);
    [2.9, 3.4, 3.9, 4.4].forEach((t) => { tl.set(am, { opacity: 0.35 }, t); tl.set(am, { opacity: 1 }, t + 0.22); });
    const [left, right] = $(".lid");
    tl.to([left, right], { y: 6.6, duration: 0.55, ease: "sine.in" }, 3.1);
    tl.to([left, right], { y: 1.2, duration: 0.12, ease: "power3.out" }, 3.72);
    tl.to($(".face"), { y: -1.8, duration: 0.1, yoyo: true, repeat: 1, ease: "power2.out" }, 3.72);
    tl.to(right, { y: 3.6, duration: 0.4, ease: "sine.inOut" }, 4.0);
    tl.to(left, { y: 3, duration: 0.07, yoyo: true, repeat: 5, ease: "sine.inOut" }, 4.0);
    tl.to(left, { y: 3.6, duration: 0.2, ease: "sine.inOut" }, 4.45);
  },
};
