import { C, box, display, mono } from "./kit.js";

// The whole street pays for one small answer: the fans wind up, the windows go dark, the meter runs, and the model says hi.
const FLOOR = 36, FANS = [26, 80, 134], FY = 67; // the neighbourhood stands on the graphics card
const KWH = [8, 4, 7, 2];
const OFF = "#2b1650", DIGIT = 13, LAP = 18.5, LAPS = 20;
const pivot = (x, y) => `data-svg-origin="${x} ${y}"`; // GSAP reads the origin to scale and turn around from here

const blade = (k) => `<path d="M-2 -5C-7 -10 -10 -15 -7.5 -19.6A21 21 0 0 1 6 -20.1C6.5 -14 5 -9 3 -4.500Z" fill="${k ? "#b7a3e0" : C.lime}" transform="rotate(${k * 72})"/>`;
// Speed lines that grow behind the lime blade the faster it goes.
const arc = (r, from, to) => { const p = (a) => `${(-r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`; return `M${p(from)}A${r} ${r} 0 0 0 ${p(to)}`; };
const fan = (x) => `<g transform="translate(${x} ${FY})"><circle r="24.5" fill="#6a48a8"/><circle r="22.5" fill="${OFF}"/>
  <g class="fan" ${pivot(0, 0)}>${[0, 1, 2, 3, 4].map(blade).join("")}
    ${[[19, 0.66, 1.9], [15, 0.75, 1.5], [11, 0.9, 1.35]].map(([r, a, b]) => `<path class="streak" pathLength="100" d="${arc(r, a, b)}" fill="none" stroke="${C.lime}" stroke-width="1.9" stroke-linecap="round" stroke-dasharray="100 200"/>`).join("")}</g>
  <circle r="6" fill="${C.pink}"/><circle r="2.2" fill="${C.ink}"/></g>`;
const panes = (x, y, cols, rows, w = 5.5, h = 7, dx = 9, dy = 11) => Array.from({ length: cols * rows }, (_, i) => {
  const px = x + (i % cols) * dx, py = y + Math.floor(i / cols) * dy;
  return `${box(px, py, w, h, OFF, 0.8)}<rect class="pane" x="${px}" y="${py}" width="${w}" height="${h}" rx="0.8" fill="${C.yellow}"/>`;
}).join("");
const meterDigit = (d, i) => `<g class="roll">${Array.from({ length: d + 10 * i + 3 }, (_, k) => mono(128.6 + i * 8.9, -9.6 + (k - 1) * DIGIT, 10.5, (k + 9) % 10, i === 3 ? C.pink : C.ink, 'text-anchor="middle"')).join("")}</g>`;

export default {
  draw: () => `
    <clipPath id="c08b"><rect x="123.5" y="-19.5" width="37" height="${DIGIT}" rx="1.5"/></clipPath><clipPath id="c08b-d"><rect x="123.5" y="0.5" width="37" height="4" rx="1"/></clipPath>
    <g class="all">
      <g class="town">
        ${box(-11, -20, 23, 57, C.teal, 2)}${box(-7, -25, 7, 6, C.teal, 1)}${panes(-7.3, -14, 2, 4)}
        <path d="M12 12L25 -1L38 12Z" fill="${C.ink}"/>${box(14, 11, 22, 26, C.orange, 0)}${panes(17, 15.5, 2, 1, 6, 7, 10)}${box(22, 27, 6, 10, C.ink, 1)}
        ${box(38, -8, 23, 45, "#c9b8e6", 2)}${box(50, -14, 6, 7, "#c9b8e6", 1)}${panes(41.7, -2, 2, 3)}
      </g>
      <g class="meter">${box(139, 18, 6, 19, C.ink, 0)}
        <path d="M118 -10A24 24 0 0 1 166 -10V14A6 6 0 0 1 160 20H124A6 6 0 0 1 118 14Z" fill="${C.paper}"/>
        ${box(121.5, -21.5, 41, DIGIT + 4, C.ink, 3)}<g clip-path="url(#c08b)">${box(123.5, -19.5, 37, DIGIT, C.yellow, 0)}${KWH.map(meterDigit).join("")}${[132.6, 141.5, 150.4].map((x) => box(x, -20, 1, 14, C.ink, 0)).join("")}</g>
        ${box(123.5, 0.5, 37, 4, OFF, 1)}<g clip-path="url(#c08b-d)"><g class="disc">${Array.from({ length: LAPS + 3 }, (_, i) => box(124 + (i - LAPS) * LAP, 0.5, 5, 4, C.pink, 0)).join("")}</g></g>
        ${mono(142, 14, 7, "kWh", C.ink, 'text-anchor="middle"')}</g>
      <g class="gpu">${box(-13.5, FLOOR, 7, 62, "#d8cce9", 1.5)}${[48, 60, 72].map((y) => box(-12, y, 4, 8, OFF, 1)).join("")}
        ${box(18, 90, 76, 7.5, C.yellow, 0)}${Array.from({ length: 15 }, (_, i) => box(21 + i * 5, 90, 1.2, 7.5, "#b98a12", 0)).join("")}
        ${box(-7, FLOOR, 175, 57, C.ink, 5)}<rect class="led" ${pivot(-3, 0)} x="-3" y="${FLOOR + 2.2}" width="167" height="2.3" rx="1.15" fill="${C.pink}"/>
        ${FANS.map(fan).join("")}</g>
      <g class="say" ${pivot(84, 36)}><path d="M78 22L83 35L93 22Z" fill="${C.paper}"/>${box(67, -10, 45, 34, C.paper, 9)}
        ${[79, 89.5, 100].map((x) => `<circle class="dot" ${pivot(x, 7)} cx="${x}" cy="7" r="3.4" fill="${C.ink}"/>`).join("")}
        <g class="hi" ${pivot(89.5, 7)}>${display(89.5, 14.5, 21, "Hi!", C.ink, 'text-anchor="middle"')}</g></g>
    </g>`,

  play(tl, $) {
    const start = (targets, vars) => tl.set(targets, { ...vars, immediateRender: true }, 0);
    const fans = $(".fan"), [all] = $(".all"), dots = $(".dot"), streaks = $(".streak");
    tl.from($(".gpu"), { x: -200, duration: 0.5, ease: "power3.out" }, 0);
    tl.from($(".town"), { x: -120, duration: 0.5, ease: "back.out(1.1)" }, 0.12);
    tl.from($(".meter"), { x: 80, duration: 0.5, ease: "back.out(1.2)" }, 0.12);

    // One long spin: wind up, scream, coast. Position is the integral of the speed, so it never jerks.
    const up = 2.55, hold = 0.65, down = 1.3, TOP = 800, total = up + hold + down;
    const angle = (t) => {
      if (t < up) return (TOP * up * (t / up) ** 2.8) / 2.8;
      if (t < up + hold) return (TOP * up) / 2.8 + TOP * (t - up);
      return (TOP * up) / 2.8 + TOP * hold + ((TOP * down) / 3) * (1 - (1 - Math.min(1, (t - up - hold) / down)) ** 3);
    };
    const spin = (p) => angle(p * total) / angle(total);
    const T0 = 0.35;
    // Finish on a whole number of blades so the lime one parks at the top.
    fans.forEach((f, i) => tl.fromTo(f, { rotation: -20 * i }, { rotation: Math.round(angle(total) / 360) * 360 + 18 * (i - 1), duration: total, ease: spin }, T0));
    tl.fromTo(streaks, { strokeDashoffset: 100.5 }, { strokeDashoffset: 0, duration: 0.9, ease: "power1.inOut" }, 1.95);
    tl.to(streaks, { strokeDashoffset: 100.5, duration: 0.7, ease: "power1.out" }, T0 + up + hold);
    tl.fromTo($(".led"), { scaleX: 0 }, { scaleX: 1, duration: up, ease: "power2.in" }, T0);
    tl.to($(".led"), { scaleX: 0.04, duration: 0.8, ease: "power2.inOut" }, T0 + up + hold);

    // Everything standing on the card rattles along.
    for (let k = 0; k < 40; k++) {
      const t = 1.7 + k * 0.05, q = Math.min(1, (t - 1.6) / 1.2) * Math.min(1, Math.max(0, (3.75 - t) / 0.4));
      tl.to(all, { y: (k % 2 ? 0.8 : -0.8) * q, x: [0.4, -0.3, -0.5, 0.3][k % 4] * q, duration: 0.05, ease: "sine.inOut" }, t);
    }
    tl.to(all, { x: 0, y: 0, duration: 0.05 }, 3.7);

    // Lights out, window by window, each with one last flicker.
    const panes = $(".pane"), order = [3, 11, 8, 14, 0, 6, 13, 9, 5, 10, 2, 15, 7, 1, 12, 4];
    order.slice(0, panes.length).forEach((p, k) => {
      const t = 1.15 + 1.95 * (k / (panes.length - 1)) ** 0.75;
      tl.set(panes[p], { opacity: 0 }, t);
      tl.set(panes[p], { opacity: 1 }, t + 0.06);
      tl.set(panes[p], { opacity: 0 }, t + 0.12);
    });

    // The meter runs with the fans.
    $(".roll").forEach((r, i) => tl.fromTo(r, { y: 0 }, { y: -(KWH[i] + 10 * i) * DIGIT, duration: 2.6 + i * 0.12, ease: "sine.inOut" }, 0.7));

    tl.fromTo($(".disc"), { x: 0 }, { x: LAPS * LAP, duration: 3.1, ease: "sine.inOut" }, 0.7);

    // Thinking... thinking...
    tl.fromTo($(".say"), { scale: 0 }, { scale: 1, duration: 0.3, ease: "back.out(1.7)" }, 0.55);
    dots.forEach((d, i) => [0, 1, 2, 3, 4, 5, 6].forEach((k) => tl.to(d, { y: -5, duration: 0.14, yoyo: true, repeat: 1, ease: "sine.inOut" }, 0.85 + i * 0.09 + k * 0.36)));
    tl.to(dots, { scale: 0, duration: 0.1, stagger: 0.02, ease: "power2.in" }, 3.42);
    tl.fromTo($(".hi"), { scale: 0 }, { scale: 1, duration: 0.32, ease: "back.out(2.2)" }, 3.54);
    tl.to($(".say"), { scaleX: 1.07, scaleY: 1.07, duration: 0.12, yoyo: true, repeat: 1, ease: "sine.inOut" }, 3.54);
    tl.to($(".say"), { rotation: -4, duration: 0.18, yoyo: true, repeat: 3, ease: "sine.inOut" }, 4.05);
  },
};
