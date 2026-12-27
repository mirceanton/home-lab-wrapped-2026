import { C, box, display, mono } from "./kit.js";

// The office punch clock stamps you in at nine sharp. Department: homelab.
// smoothOrigin off: the pivot is the pivot, whatever order the frames are drawn in.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });
const FACE = { x: 33, y: -2, r: 30 };
const PALE = "#cbbfe0", SHADE = "#0f7f6c";
const CARD = { x: 80, y: 27, w: 90, h: 62 };
const THUNK = [2.0, 2.3];

const face = `<circle cx="${FACE.x}" cy="${FACE.y}" r="${FACE.r + 4.5}" fill="${C.ink}"/><circle cx="${FACE.x}" cy="${FACE.y}" r="${FACE.r}" fill="${C.paper}"/>
  ${Array.from({ length: 12 }, (_, i) => `<g transform="rotate(${i * 30} ${FACE.x} ${FACE.y})">${i % 3 ? box(FACE.x - 0.8, FACE.y - FACE.r + 3, 1.6, 4, C.grey, 0.8) : box(FACE.x - 1.5, FACE.y - FACE.r + 3, 3, 7, C.ink, 1)}</g>`).join("")}
  <g class="hour">${box(FACE.x - 2, FACE.y - 16, 4, 19, C.ink, 2)}</g>
  <g class="minute">${box(FACE.x - 1.4, FACE.y - 23, 2.8, 27, C.ink, 1.4)}</g>
  <g class="second">${box(FACE.x - 0.7, FACE.y - 24, 1.4, 31, C.pink, 0.7)}</g><circle cx="${FACE.x}" cy="${FACE.y}" r="3" fill="${C.pink}"/>`;

const card = (cls) => `<g class="cardIn ${cls}"><g class="p-card">
    ${box(CARD.x, CARD.y, CARD.w, CARD.h, C.paper, 4)}
    <path d="M${CARD.x} ${CARD.y + 13} V${CARD.y + 4} A4 4 0 0 1 ${CARD.x + 4} ${CARD.y} H${CARD.x + CARD.w - 4} A4 4 0 0 1 ${CARD.x + CARD.w} ${CARD.y + 4} V${CARD.y + 13} Z" fill="${C.orange}"/>
    ${mono(CARD.x + 7, CARD.y + 9.2, 7.4, "TIME CARD", C.ink)}<circle cx="${CARD.x + CARD.w - 8}" cy="${CARD.y + 6.5}" r="2.6" fill="#7c2f9e"/>
    ${mono(CARD.x + 7, CARD.y + 21.4, 6, "DEPT", C.grey)}
    <g class="dept">${display(CARD.x + 6.4, CARD.y + 36, 17.5, "homelab", C.ink, 'letter-spacing="-0.5"')}</g>
    ${box(CARD.x + 7, CARD.y + 39.6, CARD.w - 14, 1.3, PALE, 0.6)}
    <g class="p-ghost">${mono(CARD.x + 7, CARD.y + 53, 6, "IN", C.grey)}${box(CARD.x + 18, CARD.y + 52, 28, 1.3, PALE, 0.6)}</g>
    <g class="in"><g transform="rotate(-5 ${CARD.x + 45} ${CARD.y + 50})">${box(CARD.x + 12, CARD.y + 42.8, 66, 15, C.paper, 3, `stroke="${C.pink}" stroke-width="2.4"`)}${mono(CARD.x + 45, CARD.y + 54.4, 11.4, "IN 09:00", C.pink, 'text-anchor="middle"')}</g></g>
  </g></g>`;

export default {
  draw: () => `
    <g class="desk">${box(-20, 92, 200, 8, C.deep, 0)}${box(-20, 92, 200, 2.4, C.ink, 0)}</g>
    ${card("slot")}
    <g class="clock">
      <g class="plunger">${box(27, -54, 12, 18, PALE, 2)}${box(16, -59, 34, 10, C.pink, 5)}</g>
      <path d="M-8 -2 A41 41 0 0 1 74 -2 V84 A8 8 0 0 1 66 92 H0 A8 8 0 0 1 -8 84 Z" fill="${C.teal}"/>
      ${box(-8, 84, 82, 8, SHADE, 4)}
      ${face}
      ${box(3, 43, 50, 37, SHADE, 5)}${mono(28, 55, 7, "PUNCH", C.paper, 'text-anchor="middle"')}${mono(28, 64, 7, "IN HERE", C.paper, 'text-anchor="middle"')}
      <path d="M14 69 H35 V66 L44 71.4 L35 76.8 V73.8 H14 Z" fill="${C.lime}"/>
      ${box(60, 22, 18, 68, C.ink, 4)}
      ${box(64, 42, 10, 28, "#3a2465", 3)}<g class="lampOff"><circle cx="69" cy="33" r="3.4" fill="#5b4a80"/></g><g class="lampOn"><circle cx="69" cy="33" r="3.4" fill="${C.lime}"/></g>
    </g>
    ${card("front")}`, // the same card again: it leaves the slot behind the clock and is then held up in front of it

  play(tl, $) {
    const one = (s) => $(s)[0];
    const start = (els, vars) => tl.fromTo(els, vars, { ...vars, duration: 0.01 }, 0);
    const slot = one(".slot"), front = one(".front"), both = [slot, front], sheets = $(".p-card");
    const pin = at(FACE.x, FACE.y), foot = at(33, 92), mid = at(CARD.x + CARD.w / 2, CARD.y + CARD.h / 2);

    tl.from(one(".desk"), { x: -210, duration: 0.45, ease: "power3.out" }, 0);
    tl.fromTo(one(".clock"), { x: -110, rotation: 0, ...foot }, { x: 0, duration: 0.55, ease: "power3.out" }, 0);
    tl.fromTo(one(".clock"), { rotation: -4 }, { rotation: 0, duration: 0.5, ease: "back.out(3)", immediateRender: false, ...foot }, 0.22);
    start([$(".dept"), $(".in"), one(".lampOn"), front], { opacity: 0 });

    // A quarter to nine, going on nine.
    tl.fromTo(one(".hour"), { rotation: 262, ...pin }, { rotation: 269.4, duration: 1.45, ease: "power1.inOut" }, 0.4);
    tl.fromTo(one(".minute"), { rotation: 264, ...pin }, { rotation: 353, duration: 1.45, ease: "power1.inOut" }, 0.4);
    tl.fromTo(one(".second"), { rotation: 0, ...pin }, { rotation: 720, duration: 1.45, ease: "power1.inOut" }, 0.4);

    // The card arrives, lines up, goes in.
    tl.fromTo(both, { x: 120 }, { x: 5, duration: 0.55, ease: "power3.out" }, 0.45);
    tl.fromTo(sheets, { rotation: 9, ...mid }, { rotation: 0, duration: 0.5, ease: "back.out(1.8)" }, 0.6);
    tl.to(both, { x: 9, duration: 0.16, ease: "sine.inOut" }, 1.24);
    tl.to(both, { x: -76, duration: 0.36, ease: "power2.in" }, 1.4);
    tl.to(one(".clock"), { x: -2, duration: 0.06, yoyo: true, repeat: 1, ease: "power2.out" }, 1.75);

    // Ka-thunk. The minute hand jumps to the hour.
    tl.to(one(".plunger"), { y: -7, duration: 0.14, ease: "power2.out" }, THUNK[0] - 0.2);
    THUNK.forEach((t, i) => {
      const hard = i ? 0.7 : 1;
      tl.to(one(".plunger"), { y: 7.5, duration: 0.06, ease: "power3.in" }, t - 0.06);
      tl.to(one(".clock"), { scaleY: 1 - 0.06 * hard, scaleX: 1 + 0.03 * hard, duration: 0.05, ease: "power2.out", ...foot }, t);
      tl.to(one(".clock"), { scaleY: 1, scaleX: 1, duration: 0.22, ease: "back.out(4)", ...foot }, t + 0.05);
      tl.to(both, { y: 2.4 * hard, duration: 0.05, yoyo: true, repeat: 1, ease: "sine.inOut" }, t);
      tl.to(one(".plunger"), { y: i ? 0 : -4, duration: 0.16, ease: "power2.out" }, t + 0.07);
    });
    tl.to(one(".minute"), { rotation: 360, duration: 0.18, ease: "back.out(4)", ...pin }, THUNK[0]);
    tl.to(one(".hour"), { rotation: 270, duration: 0.1, ...pin }, THUNK[0]);
    tl.set([$(".dept"), $(".in")], { opacity: 1 }, THUNK[1]).set($(".p-ghost"), { opacity: 0 }, THUNK[1]);
    tl.set(one(".lampOn"), { opacity: 1 }, THUNK[1]);

    // Out it comes, and up it goes for everyone to read.
    tl.to(both, { x: 5, duration: 0.36, ease: "power3.out" }, 2.62);
    tl.to(one(".clock"), { rotation: -1.4, duration: 0.1, yoyo: true, repeat: 1, ease: "sine.inOut", ...foot }, 2.64);
    tl.set(front, { opacity: 1 }, 2.96).set(slot, { opacity: 0 }, 2.96);
    tl.to(both, { x: -11, y: -13, duration: 0.5, ease: "back.out(1.6)" }, 2.98);
    tl.to(sheets, { scale: 1.21, rotation: 5, duration: 0.5, ease: "back.out(1.8)", ...mid }, 2.98);
    tl.to(sheets, { rotation: 2.5, duration: 0.55, yoyo: true, repeat: 1, ease: "sine.inOut", ...mid }, 3.6);
    [0, 1, 2, 3, 4].forEach((i) => tl.to(one(".second"), { rotation: 720 + (i + 1) * 6, duration: 0.12, ease: "back.out(4)", ...pin }, 2.4 + i * 0.5));
    [3.5, 4.2].forEach((t) => tl.set(one(".lampOn"), { opacity: 0 }, t).set(one(".lampOn"), { opacity: 1 }, t + 0.25));
  },
};
