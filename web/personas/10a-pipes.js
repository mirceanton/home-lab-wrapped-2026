import { C, at, box, mono } from "./kit.js";

// Pipes snap together, a valve opens, packets rush through, and one joint starts dripping. The bucket is for packet loss.
const TOP = -38, LOW = 16, R = (LOW - TOP) / 2, BEND = 125; // centre lines of the two runs, and where they turn
const LEAK = 74;
const START = -34; // both runs leave the card on the left
const LABELS = ["SYN", "ACK", "DNS", "GET", "ACK", "404", "SYN", "DNS", "ACK", "GET", "RST", "DNS", "ACK", "SYN"];
const FILLS = [C.lime, C.paper, C.orange, C.lime, C.paper, C.pink];
const GAP = 42;

// A number that GSAP can tween and that redraws something every time it changes.
const driven = (value, draw) => { draw(value); return { get v() { return value; }, set v(next) { value = next; draw(next); } }; };

// Point and direction at a distance along the pipe.
const along = (d) => {
  const run = BEND - START, bend = Math.PI * R;
  if (d < run) return [START + d, TOP, 0];
  if (d < run + bend) { const a = (d - run) / R; return [BEND + R * Math.sin(a), TOP + R - R * Math.cos(a), a * 180 / Math.PI]; }
  return [BEND - (d - run - bend), LOW, 180];
};

const pipe = (d, cls) => [`<g class="${cls}"><path d="${d}" fill="none" stroke="${C.teal}" stroke-width="26"/></g>`, `<g class="${cls}"><path d="${d}" fill="none" stroke="${C.ink}" stroke-width="15"/></g>`];
const PIPES = [
  pipe(`M${START} ${TOP}H28`, "p0"), pipe(`M28 ${TOP}H84`, "p1"), pipe(`M84 ${TOP}H${BEND}`, "p2"),
  pipe(`M${BEND} ${TOP}a${R} ${R} 0 0 1 0 ${R * 2}`, "p3"), pipe(`M${BEND} ${LOW}H${LEAK}`, "p4"), pipe(`M${LEAK} ${LOW}H${START}`, "p5"),
];
const JOINTS = [[28, TOP], [84, TOP], [BEND, TOP], [BEND, LOW], [LEAK, LOW]];
const joint = ([x, y], i) => `<g class="joint j${i}">${box(x - 4.5, y - 16.5, 9, 33, C.yellow, 2)}${[-10.6, 10.6].map((dy) => `<circle cx="${x}" cy="${y + dy}" r="1.8" fill="${C.ink}"/>`).join("")}</g>`;
const VALVE = [56, TOP];
const drop = (x, y, s = 1) => `<path d="M${x} ${y - 5 * s}C${x + 1.4 * s} ${y - 2 * s} ${x + 3.4 * s} ${y - 0.4 * s} ${x + 3.4 * s} ${y + 2 * s}a${3.4 * s} ${3.4 * s} 0 0 1 ${-6.8 * s} 0C${x - 3.4 * s} ${y - 0.4 * s} ${x - 1.4 * s} ${y - 2 * s} ${x} ${y - 5 * s}Z" fill="${C.lime}"/>`;
const DROP_Y = LOW + 19, FLOOR = 98, RIM = 56;
const DROPS = 8;

export default {
  draw: () => `
    <g class="puddle">${box(LEAK - 9, FLOOR - 2.9, 18, 2.4, C.lime, 1.2)}</g>
    <g class="bucket"><g class="tip">
      <path d="M${LEAK - 30} ${RIM + 5}C${LEAK - 30} ${RIM - 21} ${LEAK + 30} ${RIM - 21} ${LEAK + 30} ${RIM + 5}" fill="none" stroke="${C.grey}" stroke-width="3"/>
      <path d="M${LEAK - 33} ${RIM + 4}H${LEAK + 33}L${LEAK + 27} ${FLOOR - 2}a2.4 2.4 0 0 1 -2.4 2H${LEAK - 24.6}a2.4 2.4 0 0 1 -2.4 -2Z" fill="${C.paper}"/>
      <path d="M${LEAK - 28.4} ${RIM + 4}H${LEAK + 28.4}L${LEAK + 23.4} ${FLOOR - 4}H${LEAK - 23.4}Z" fill="${C.ink}"/>
      <clipPath id="c10a"><path d="M${LEAK - 28.7} ${RIM + 4}H${LEAK + 28.7}L${LEAK + 23.7} ${FLOOR - 3.7}H${LEAK - 23.7}Z"/></clipPath>
      <g clip-path="url(#c10a)"><g class="level">${box(LEAK - 34, FLOOR - 3.7, 68, 40, C.lime, 0)}</g></g></g></g>
    <g class="drops">${Array.from({ length: DROPS }, () => `<g class="drop">${drop(LEAK, DROP_Y)}</g>`).join("")}</g>
    <g class="splash">${[[-2, 1.7], [1, 1.1], [3, 1.4]].map(([dx, r]) => `<circle class="bit" opacity="0" cx="${LEAK + dx}" cy="${FLOOR - 3}" r="${r}" fill="${C.lime}"/>`).join("")}</g>
    <g class="bucket"><g class="tip">${box(LEAK - 36, RIM, 72, 12, C.pink, 3)}${mono(LEAK, RIM + 8.7, 8, "packet loss", C.paper, 'text-anchor="middle"')}</g></g>
    ${PIPES.map((p) => p[0]).join("")}${PIPES.map((p) => p[1]).join("")}
    <g class="packets">${LABELS.map((label, i) => `<g class="packet">${box(-10.5, -5, 21, 10, FILLS[i % 6], 2)}<g class="label">${mono(0, 2.5, 7, label, FILLS[i % 6] === C.pink ? C.paper : C.ink, 'text-anchor="middle"')}</g></g>`).join("")}</g>
    ${JOINTS.map(joint).join("")}
    <g class="valve"><g class="wheel">
      <circle cx="${VALVE[0]}" cy="${VALVE[1]}" r="14.5" fill="none" stroke="${C.pink}" stroke-width="5"/>
      ${[0, 60, 120].map((a) => `<g transform="rotate(${a} ${VALVE[0]} ${VALVE[1]})">${box(VALVE[0] - 1.9, VALVE[1] - 14, 3.8, 28, C.pink, 0)}</g>`).join("")}
      <circle cx="${VALVE[0]}" cy="${VALVE[1]}" r="4.6" fill="${C.paper}"/></g></g>`,

  play(tl, $) {
    // Pipes arrive from off the card and lock, each joint clamping as the next piece lands.
    const enter = [[{ x: -120 }, 0], [{ y: -90 }, 0.1], [{ y: -90 }, 0.22], [{ x: 110 }, 0.34], [{ x: 180 }, 0.46], [{ x: -170 }, 0.56]];
    enter.forEach(([from, t], i) => tl.from($(`.p${i}`), { ...from, duration: 0.36, ease: "power4.out" }, t));
    tl.from($(".valve"), { y: -90, duration: 0.4, ease: "back.out(1.3)" }, 0.12);
    [0.4, 0.5, 0.62, 0.74, 0.84].forEach((t, i) => tl.fromTo($(`.j${i}`), { scale: 0, ...at(...JOINTS[i]) }, { scale: 1, duration: 0.24, ease: "back.out(2.6)" }, t));

    // The valve turns, the packets rush in, then settle into a steady flow.
    tl.to($(".wheel"), { rotation: -14, duration: 0.14, ease: "power2.out", ...at(...VALVE) }, 0.8);
    tl.to($(".wheel"), { rotation: 250, duration: 0.6, ease: "power2.inOut", ...at(...VALVE) }, 0.94);
    const packets = [...$(".packet")], labels = [...$(".label")];
    let steady = 0, burst = 0;
    const place = () => packets.forEach((packet, i) => {
      const [x, y, angle] = along(Math.max(0, steady + burst - i * GAP));
      packet.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${angle.toFixed(1)})`);
      labels[i].setAttribute("transform", angle > 90 ? "rotate(180)" : ""); // never read upside down
    });
    tl.to(driven(0, (v) => { steady = v; place(); }), { v: 96 * 3.7, duration: 3.7, ease: "none" }, 1.05);
    tl.to(driven(0, (v) => { burst = v; place(); }), { v: 235, duration: 1, ease: "power1.inOut" }, 1.05);

    // The last joint takes the hit and comes loose.
    const [lx, ly] = JOINTS[4], leaky = $(".j4");
    tl.to(leaky, { scaleX: 1.35, scaleY: 1.12, duration: 0.07, ease: "power2.out", ...at(lx, ly) }, 2.02);
    tl.to(leaky, { scaleX: 1, scaleY: 1, duration: 0.3, ease: "back.out(3)", ...at(lx, ly) }, 2.09);
    [13, -5, 11, 4, 9].forEach((rotation, i) => tl.to(leaky, { rotation, duration: 0.07, ease: "sine.inOut", ...at(lx, ly) }, 2.02 + i * 0.07));

    // Drip. The first one hits the floor, then the bucket slides in and starts to fill.
    const drops = $(".drop"), level = $(".level"), bucket = $(".bucket"), tip = $(".tip"), bits = $(".bit");
    tl.from(bucket, { x: -150, duration: 0.42, ease: "power3.out" }, 2.62);
    tl.to(tip, { rotation: 5, duration: 0.12, ease: "power2.out", ...at(LEAK + 20, FLOOR) }, 2.8);
    tl.to(tip, { rotation: 0, duration: 0.2, ease: "bounce.out", ...at(LEAK + 20, FLOOR) }, 2.92);
    tl.fromTo($(".puddle"), { scaleX: 0, ...at(LEAK, FLOOR) }, { scaleX: 1, duration: 0.18, ease: "back.out(2)" }, 2.58);
    const surface = (i) => FLOOR - 4 - i * 2.8;
    for (let i = 0; i < DROPS; i++) {
      const t = i === 0 ? 2.12 : 2.72 + (i - 1) * 0.29, land = i === 0 ? FLOOR - 3 : surface(i), fall = 0.26;
      tl.fromTo(drops[i], { scale: 0, ...at(LEAK, DROP_Y - 6) }, { scale: 1, duration: 0.2, ease: "power2.out" }, t);
      if (i === DROPS - 1) { tl.to(drops[i], { y: 6, duration: 0.14, ease: "power2.in" }, t + 0.2); break; } // still falling at the end
      tl.to(drops[i], { y: land - DROP_Y, duration: fall, ease: "power2.in" }, t + 0.2);
      tl.set(drops[i], { opacity: 0 }, t + 0.2 + fall);
      const hit = t + 0.2 + fall;
      if (i > 0) {
        tl.to(level, { y: -(i * 2.8) - 1.2, duration: 0.08, ease: "power2.out" }, hit);
        tl.to(level, { y: -(i * 2.8), duration: 0.16, ease: "sine.inOut" }, hit + 0.08);
      }
      bits.forEach((bit, k) => {
        const lift = land - (FLOOR - 3), side = [-8, 2, 10][k], high = [6, 10, 4][k];
        tl.set(bit, { x: 0, y: lift, opacity: 1 }, hit);
        tl.to(bit, { x: side, duration: 0.24, ease: "none" }, hit);
        tl.to(bit, { y: lift - high, duration: 0.11, ease: "power2.out" }, hit);
        tl.to(bit, { y: lift + 1, duration: 0.12, ease: "power2.in" }, hit + 0.12);
        tl.set(bit, { opacity: 0 }, hit + 0.245);
      });
    }
  },
};
