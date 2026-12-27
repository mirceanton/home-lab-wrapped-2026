import { C, at, box, cut, mono } from "./kit.js";

// Apps queue up politely for a trapdoor into /dev/null. The third one has worked out what the queue is for.
const FLOOR = 58, TRAP = 104, STEP = 48; // slot 0 is the trapdoor, slot 1 the head of the queue, and so on
const FILL = [C.yellow, C.lime, C.paper, C.orange, C.lime];
const slot = (k) => TRAP - k * STEP;

const names = (data) => {
  const gone = data.removed.length ? data.removed : ["app"];
  const rest = [...gone.slice(2), ...(data.kept || []), ...gone];
  return Array.from({ length: 5 }, (_, i) => (i < 2 ? gone[i % gone.length] : rest[(i - 2) % rest.length]));
};
const eye = (x) => `<g class="eye"><circle cx="${x}" cy="-33" r="6" fill="${C.paper}" stroke="${C.ink}" stroke-width="1.2"/>
  <circle class="pupil" cx="${x + 1.5}" cy="-33" r="2.7" fill="${C.ink}"/></g>`;
const drop = (x, y, k = 1) => `<path class="drop" d="M${x} ${y - 5 * k}C${x + 1.4 * k} ${y - 2.4 * k} ${x + 3 * k} ${y - 1 * k} ${x + 3 * k} ${y + 1 * k}A${3 * k} ${3 * k} 0 0 1 ${x - 3 * k} ${y + 1 * k}C${x - 3 * k} ${y - 1 * k} ${x - 1.4 * k} ${y - 2.4 * k} ${x} ${y - 5 * k}Z" fill="#7fe3ff"/>`;
// Drawn around its own feet at 0,0.
const app = (name, i) => `<g transform="translate(${slot(i + 1)} ${FLOOR})"><g class="app">
  <g class="foot">${box(-11, -9, 5, 8, C.ink, 1)}${box(-12, -3, 9, 3, C.ink, 1.5)}</g><g class="foot">${box(6, -9, 5, 8, C.ink, 1)}${box(5, -3, 9, 3, C.ink, 1.5)}</g>
  <g class="body">${box(-20, -47, 40, 40, FILL[i], 9)}
    ${eye(-7.5)}${eye(7.5)}
    <path class="smile" d="M-4.5 -24Q0 -19.6 4.5 -24" fill="none" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/>
    ${i < 2 ? `<ellipse class="oh" cx="0" cy="-22.2" rx="3" ry="3.6" fill="${C.ink}"/>` : ""}
    ${i === 2 ? `<path class="wavy" d="M-7 -21.8Q-4.7 -25 -2.4 -22T2.4 -22T7 -22" fill="none" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/>` : ""}
    ${mono(0, -11.4, 6, cut(name, 9), C.ink, 'text-anchor="middle"')}
    ${i === 2 ? drop(20.4, -41, 1.3) + drop(-16.6, -23.5, 0.85) + drop(-24.5, -42, 0.95) : ""}</g></g></g>`;

export default {
  draw: (data) => `
    <clipPath id="c06a"><rect x="-60" y="-60" width="260" height="${60 + 86}"/></clipPath>
    <g class="ground">${box(80, FLOOR, 48, 40, C.ink, 0)}</g>
    <g class="ground"><g class="leaf">${box(81, FLOOR, 23, 4.6, C.pink, 1.5)}<circle cx="83.6" cy="${FLOOR + 2.3}" r="1.2" fill="${C.ink}"/></g>
      <g class="leaf">${box(104, FLOOR, 23, 4.6, C.pink, 1.5)}<circle cx="124.4" cy="${FLOOR + 2.3}" r="1.2" fill="${C.ink}"/></g></g>
    <g class="sign">${box(150, 32, 4, 28, C.ink, 0)}<circle cx="152" cy="7.5" r="5" fill="${C.grey}"/><circle class="lamp" cx="152" cy="7.5" r="5" fill="${C.pink}"/>
      ${box(146, 8, 12, 4, C.ink, 1)}${box(134, 11, 36, 25, C.paper, 3)}
      ${mono(152, 21.4, 8, "prune:", C.ink, 'text-anchor="middle"')}${mono(152, 31.4, 8, "true", C.pink, 'text-anchor="middle"')}</g>
    <g clip-path="url(#c06a)">${names(data).map(app).reverse().join("")}</g>
    <g class="ground">${box(-20, FLOOR, 101, 40, C.deep, 0)}${box(127, FLOOR, 60, 40, C.deep, 0)}
      ${box(-20, FLOOR, 101, 4.6, C.teal, 0)}${box(127, FLOOR, 60, 4.6, C.teal, 0)}
      ${box(76, FLOOR, 5, 40, C.teal, 0)}${box(127, FLOOR, 5, 40, C.teal, 0)}
      ${box(76, 80, 56, 18, C.teal, 0)}${box(79, 82.5, 50, 13, C.ink, 2)}${mono(104, 91.8, 8, "/dev/null", C.lime, 'text-anchor="middle"')}</g>`,

  play(tl, $) {
    const apps = [...$(".app")].reverse(), leaves = $(".leaf"), [lamp] = $(".lamp");
    const part = (i, name) => apps[i].querySelectorAll(name);
    const X = apps.map(() => 0);
    const start = (targets, vars) => tl.set(targets, { ...vars, immediateRender: true }, 0);
    start(lamp, { opacity: 0 });
    start($(".oh"), { scale: 0, transformOrigin: "50% 50%" });
    start($(".wavy"), { scaleX: 0, transformOrigin: "50% 50%" });
    start($(".drop"), { scale: 0, transformOrigin: "50% 0%" });
    tl.from($(".ground"), { y: 230, duration: 0.38, ease: "power4.out" }, 0);
    tl.from($(".sign"), { x: 60, duration: 0.5, ease: "back.out(1.4)" }, 0.15);

    // Little legs: each step lifts one foot and tips the body towards the other.
    const walk = (i, dist, t, dur, steps, ease = "sine.inOut") => {
      const [l, r] = part(i, ".foot"), [body] = part(i, ".body"), one = dur / steps;
      tl.to(apps[i], { x: (X[i] += dist), duration: dur, ease }, t);
      for (let s = 0; s < steps; s++) {
        tl.to(s % 2 ? l : r, { y: -3, duration: one / 2, yoyo: true, repeat: 1, ease: "sine.out" }, t + s * one);
        tl.to(body, { rotation: s % 2 ? 3 : -3, y: -1.5, duration: one / 2, yoyo: true, repeat: 1, ease: "sine.out", transformOrigin: "50% 100%" }, t + s * one);
      }
    };
    start(apps, { x: -110 });
    X.fill(-110);
    [0, 1, 2, 3, 4].forEach((i) => walk(i, 110, 0.1 + i * 0.03, 0.6, 4, "power2.out"));

    const swing = (t) => {
      tl.set(lamp, { opacity: 1 }, t - 0.12);
      tl.to(leaves[0], { rotation: 84, duration: 0.16, ease: "power3.in", ...at(81, FLOOR + 1) }, t);
      tl.to(leaves[1], { rotation: -84, duration: 0.16, ease: "power3.in", ...at(127, FLOOR + 1) }, t);
      tl.to(leaves[0], { rotation: 0, duration: 0.24, ease: "back.out(1.3)", ...at(81, FLOOR + 1) }, t + 0.56);
      tl.to(leaves[1], { rotation: 0, duration: 0.24, ease: "back.out(1.3)", ...at(127, FLOOR + 1) }, t + 0.56);
      tl.set(lamp, { opacity: 0 }, t + 0.6);
    };
    // The drop: the floor goes, a beat of hanging in the air, then gravity remembers.
    const fall = (i, t) => {
      const [body] = part(i, ".body"), feet = part(i, ".foot");
      swing(t);
      tl.to(part(i, ".smile"), { scaleX: 0, duration: 0.06, transformOrigin: "50% 50%" }, t + 0.03);
      tl.to(part(i, ".oh"), { scale: 1, duration: 0.12, ease: "back.out(3)" }, t + 0.06);
      tl.to(part(i, ".pupil"), { scale: 0.6, x: -1.5, duration: 0.1, transformOrigin: "50% 50%" }, t + 0.03);
      feet.forEach((f, k) => tl.to(f, { rotation: k ? -28 : 28, duration: 0.06, yoyo: true, repeat: 3, ease: "sine.inOut", transformOrigin: "50% 0%" }, t + 0.06));
      tl.to(body, { scaleY: 1.1, scaleX: 0.94, duration: 0.14, ease: "power2.out", transformOrigin: "50% 100%" }, t + 0.16);
      tl.to(apps[i], { y: 84, duration: 0.3, ease: "power2.in" }, t + 0.24);
      tl.to(body, { rotation: i ? -7 : 7, duration: 0.3, ease: "power1.in" }, t + 0.3);
    };
    const look = (i, x, y, t, d = 0.12) => tl.to(part(i, ".pupil"), { x, y, duration: d, ease: "power2.out" }, t);

    [0, 1, 2, 3, 4].forEach((i) => walk(i, STEP, 0.82 + i * 0.06, 0.34, 2));
    fall(0, 1.24);
    [1, 2].forEach((i) => { look(i, 0.8, 2.4, 1.5); look(i, 0, 0, 1.86); });
    walk(1, STEP, 1.92, 0.32, 2);
    [2, 3, 4].forEach((i) => walk(i, STEP, 1.96 + (i - 2) * 0.03, 0.32, 2));
    fall(1, 2.32);

    // Number three saw that.
    look(2, 1, 2.6, 2.6);
    tl.to(part(2, ".pupil"), { scale: 0.72, duration: 0.15, transformOrigin: "50% 50%" }, 2.62);
    walk(2, STEP, 2.98, 0.62, 5, "none");
    [3, 4].forEach((i) => walk(i, STEP, 3.3 + (i - 3) * 0.08, 0.36, 2));
    tl.to(part(2, ".smile"), { scaleX: 0, duration: 0.08, transformOrigin: "50% 50%" }, 2.72);
    tl.to(part(2, ".wavy"), { scaleX: 1, duration: 0.18, ease: "back.out(2)" }, 2.78);
    look(2, -1.5, 3, 3.62);
    const [d1, d2, d3] = $(".drop");
    [[d1, 3.5], [d2, 3.66], [d3, 3.8]].forEach(([d, t]) => tl.to(d, { scale: 1, duration: 0.24, ease: "back.out(2.5)" }, t));
    tl.to([d1, d3], { y: 8, duration: 0.95, stagger: 0.1, ease: "power1.in" }, 3.75);
    tl.set(lamp, { opacity: 1 }, 4.14);
    tl.set(lamp, { opacity: 0 }, 4.32);
    tl.set(lamp, { opacity: 1 }, 4.5);
    look(2, 1.6, -1.6, 4.18); // the lamp?
    look(2, -1.5, -0.4, 4.48); // help
    tl.to(part(2, ".body"), { x: 0.7, duration: 0.05, yoyo: true, repeat: 21, ease: "sine.inOut" }, 3.7);
    [3, 4].forEach((i) => { look(i, 0.6, 2.4, 3.6); });
    walk(3, -5, 4.0, 0.36, 2);
    look(3, 1, 0, 4.1);
  },
};
