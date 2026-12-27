import { C, at, box, mono, cut } from "./kit.js";

// Five apps on a stage. The lights go out one by one, a spotlight goes looking, teases one of them, and lands on the only app that matters.
const FLOOR = 84, LAMP = -40, HERO = 80;
const X = [3, 37, 123, 157]; // the supporting cast
const FILLS = [C.orange, C.teal, C.lime, C.orange];
const TEASED = 2, GRUMPY = 2;
const ORDER = [0, 3, 1, 2]; // lights out

const fit = (text, wide, max) => Math.min(max, wide / (text.length * 0.6));
const eye = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.paper}"/>`;
const pupil = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.ink}"/>`;

const tile = (x, name, i) => {
  const top = FLOOR - 37, size = fit(name, 25.5, 5.6);
  const body = (fill, leg, plate, ink) => `${box(x - 8.5, FLOOR - 7, 4, 7, leg, 1)}${box(x + 4.5, FLOOR - 7, 4, 7, leg, 1)}
    ${box(x - 14.5, top, 29, 32, fill, 5)}${plate ? box(x - 14.5, FLOOR - 16.5, 29, 8, plate, 0) : ""}${mono(x, FLOOR - 10.6, size, name, ink, 'text-anchor="middle"')}`;
  return `<g class="tile t${i}"><g class="dim">${body(C.deep, C.deep, "", C.grey)}</g><g class="bright">${body(FILLS[i], C.ink, C.ink, C.paper)}</g>
    <g class="eyes">${eye(x - 5, top + 10, 3.5)}${eye(x + 5, top + 10, 3.5)}<g class="pupils">${pupil(x - 5, top + 10, 1.8)}${pupil(x + 5, top + 10, 1.8)}</g></g>
    ${i === GRUMPY ? `<g class="lids" opacity="0"><path d="M${x - 9.4} ${top + 5.4}h8.8v4.6l-8.8 -2.2ZM${x + 9.4} ${top + 5.4}h-8.8v4.6l8.8 -2.2Z" fill="${C.deep}"/><path d="M${x - 9} ${top + 7.4}L${x - 1.2} ${top + 10}M${x + 9} ${top + 7.4}L${x + 1.2} ${top + 10}" stroke="${C.grey}" stroke-width="1.6" stroke-linecap="round"/></g>
      <path class="pout" opacity="0" d="M${x - 3} ${top + 17.6}q3 -2.6 6 0" fill="none" stroke="${C.grey}" stroke-width="1.6" stroke-linecap="round"/>` : ""}</g>`;
};

const hero = (name) => {
  const x = HERO, top = FLOOR - 58, size = fit(name, 41, 10);
  const body = (fill, leg, plate, ink) => `${box(x - 14, FLOOR - 10, 6.5, 10, leg, 1.5)}${box(x + 7.5, FLOOR - 10, 6.5, 10, leg, 1.5)}
    ${box(x - 23, top, 46, 51, fill, 8)}${plate ? box(x - 23, FLOOR - 25, 46, 13, plate, 0) : ""}${mono(x, FLOOR - 18.5 + size * 0.35, size, name, ink, 'text-anchor="middle"')}`;
  return `<g class="hero"><g class="dim">${body(C.deep, C.deep, "", C.grey)}</g><g class="bright">${body(C.pink, C.ink, C.ink, C.paper)}
      <path class="grin" d="M${x - 6} ${top + 23.5}h12a6 6 0 0 1 -12 0Z" fill="${C.ink}"/></g>
    <g class="eyes">${eye(x - 8, top + 15, 5.4)}${eye(x + 8, top + 15, 5.4)}<g class="pupils">${pupil(x - 8, top + 15, 2.8)}${pupil(x + 8, top + 15, 2.8)}</g></g></g>`;
};

const lamp = (x, s) => `<g>${box(x - 1.2, -58, 2.4, 10, C.ink, 0)}${box(x - 5 * s, LAMP - 9 * s, 10 * s, 9 * s, C.ink, 2)}${box(x - 6 * s, LAMP - 2, 12 * s, 2.6, C.grey, 1)}<g class="bulb">${box(x - 6 * s, LAMP - 2, 12 * s, 2.6, C.yellow, 1)}</g></g>`;
const cone = (x, half) => `<g class="cone"><polygon points="${x - 5},${LAMP} ${x + 5},${LAMP} ${x + half},${FLOOR} ${x - half},${FLOOR}" fill="${C.yellow}" opacity="0.3"/><ellipse cx="${x}" cy="${FLOOR}" rx="${half}" ry="3.6" fill="${C.yellow}" opacity="0.55"/></g>`;
const LANDS = [[50, 92], [66, 94.5], [97, 93], [112, 95]]; // where the flowers end up
const flower = ([x, y], i) => `<g class="flower"><g class="spin"><path d="M${x} ${y}L${x + (i % 2 ? 9 : -9)} ${y + 0.6}" stroke="${C.teal}" stroke-width="1.8" stroke-linecap="round"/><circle cx="${x}" cy="${y - 0.4}" r="3.5" fill="${i % 2 ? C.pink : C.orange}"/><circle cx="${x}" cy="${y - 0.4}" r="1.4" fill="${C.yellow}"/></g></g>`;

export default {
  draw: (data) => `
    <g class="stage">${box(-20, FLOOR - 4, 200, 10, "#6a45b8", 0)}${box(-20, FLOOR + 5, 200, 10, C.ink, 0)}</g>
    ${X.map((x) => cone(x, 17)).join("")}${cone(HERO, 26)}
    <g class="spot" opacity="0"><polygon class="ray" fill="${C.yellow}"/><ellipse class="pool" cy="${FLOOR}" ry="5" fill="${C.yellow}"/></g>
    <g class="rig">${box(-20, -61, 200, 5, C.ink, 0)}${X.map((x) => lamp(x, 1)).join("")}${lamp(HERO, 1.5)}</g>
    ${X.map((x, i) => tile(x, cut(data.kept[i], 9), i)).join("")}
    ${hero(cut(data.app, 12))}
    ${LANDS.map(flower).join("")}`,

  play(tl, $) {
    const tiles = $(".tile"), [star] = $(".hero"), cones = $(".cone"), bulbs = $(".bulb"), bright = $(".bright"), eyes = $(".eyes"), pupils = $(".pupils");
    const [spot] = $(".spot"), [ray] = $(".ray"), [pool] = $(".pool");
    const top = FLOOR - 37;

    tl.from($(".stage"), { x: -200, duration: 0.4, ease: "power3.out" }, 0);
    tl.from($(".rig"), { y: -80, duration: 0.45, ease: "back.out(1.2)" }, 0.05);
    // The cast hops on from both sides, two hops each. The star drops in from above.
    const hopIn = (element, from, t, foot) => {
      tl.from(element, { x: from, duration: 0.5, ease: "power1.out" }, t);
      [0, 0.25].forEach((dt, k) => {
        tl.to(element, { y: k ? -8 : -14, duration: 0.125, ease: "power2.out" }, t + dt);
        tl.to(element, { y: 0, duration: 0.125, ease: "power2.in" }, t + dt + 0.125);
      });
      tl.to(element, { scaleY: 0.86, scaleX: 1.08, duration: 0.06, yoyo: true, repeat: 1, ...at(foot, FLOOR) }, t + 0.5);
    };
    X.forEach((x, i) => hopIn(tiles[i], i < 2 ? -110 : 110, [0.12, 0.02, 0.05, 0.15][i], x));
    tl.from(star, { y: -200, duration: 0.42, ease: "power2.in" }, 0.12);
    tl.to(star, { scaleY: 0.78, scaleX: 1.12, duration: 0.07, ease: "power2.out", ...at(HERO, FLOOR) }, 0.54);
    tl.to(star, { scaleY: 1, scaleX: 1, duration: 0.3, ease: "back.out(2.5)", ...at(HERO, FLOOR) }, 0.61);

    // Lights up on everyone. They like it.
    const lights = [0, 1, 4, 2, 3];
    lights.forEach((who, k) => {
      const x = who === 4 ? HERO : X[who], t = 0.42 + k * 0.05;
      tl.fromTo(cones[who], { scaleY: 0, scaleX: 0.3, ...at(x, LAMP) }, { scaleY: 1, scaleX: 1, duration: 0.14, ease: "power2.out" }, t);
      tl.fromTo(bulbs[who], { opacity: 0 }, { opacity: 1, duration: 0.02 }, t);
    });
    X.forEach((x, i) => { tl.to(tiles[i], { y: -4, duration: 0.11, ease: "power2.out", yoyo: true, repeat: 1 }, 0.86 + i * 0.05); });

    // Clunk. Clunk. Clunk. Clunk.
    const lightsOut = (who, t) => {
      const x = who === 4 ? HERO : X[who];
      tl.set(cones[who], { opacity: 0 }, t);
      tl.set(bulbs[who], { opacity: 0 }, t + 0.03);
      tl.set(bright[who], { opacity: 0 }, t);
      tl.to(who === 4 ? star : tiles[who], { scaleY: 0.94, duration: 0.05, yoyo: true, repeat: 1, ...at(x, FLOOR) }, t);
    };
    ORDER.forEach((who, k) => {
      lightsOut(who, 1.2 + k * 0.17);
      tl.to(pupils[who], { y: -1.4, duration: 0.08 }, 1.26 + k * 0.17); // a look up at the dead lamp
    });
    lightsOut(4, 1.93);
    const blink = (who, t) => { const y = who === 4 ? FLOOR - 43 : top + 10; tl.to(eyes[who], { scaleY: 0.08, duration: 0.05, yoyo: true, repeat: 1, ...at(0, y) }, t); };
    [[0, 2.03], [2, 2.07], [4, 2.06], [1, 2.11], [3, 2.05]].forEach(([who, t]) => blink(who, t));

    // A spotlight comes on at the edge, tries one of them for a moment, then finds its star.
    const beam = { half: 17, at: 157 }, aim = {};
    const point = () => {
      const from = HERO, { at: x, half } = beam;
      ray.setAttribute("points", `${from - 7.5},${LAMP} ${from + 7.5},${LAMP} ${(x + half).toFixed(2)},${FLOOR} ${(x - half).toFixed(2)},${FLOOR}`);
      pool.setAttribute("cx", x.toFixed(2)); pool.setAttribute("rx", half.toFixed(2));
    };
    for (const key of ["at", "half"]) Object.defineProperty(aim, key, { enumerable: true, get: () => beam[key], set: (v) => { beam[key] = v; point(); } });
    point();
    tl.set(spot, { opacity: 1 }, 2.2);
    tl.set(bulbs[4], { opacity: 1 }, 2.2);
    tl.fromTo(aim, { at: 190 }, { at: X[TEASED], duration: 0.28, ease: "power2.out", immediateRender: false }, 2.2);
    tl.to(pupils, { x: (i) => (i < 2 || i === 4 ? 1.6 : 0), y: 0, duration: 0.12 }, 2.24);
    tl.set(bright[TEASED], { opacity: 1 }, 2.4);
    tl.to(tiles[TEASED], { y: -7, duration: 0.11, ease: "power2.out", yoyo: true, repeat: 1 }, 2.44);
    tl.set(bright[TEASED], { opacity: 0 }, 2.76);
    tl.to(aim, { at: HERO, half: 31, duration: 0.24, ease: "back.out(1.5)" }, 2.7);
    tl.set(bright[4], { opacity: 1 }, 2.78);
    tl.to(pupils[4], { x: 0, duration: 0.1 }, 2.8);
    [0, 1, 2, 3].forEach((i) => tl.to(pupils[i], { x: i < 2 ? 1.7 : -1.7, y: 0.3, duration: 0.14 }, 2.84 + i * 0.02));

    // Ta-da, bow, hop.
    const foot = at(HERO, FLOOR);
    tl.to(star, { scaleX: 1.12, scaleY: 0.84, duration: 0.09, ease: "power2.out", ...foot }, 2.8);
    tl.to(star, { scaleX: 1.02, scaleY: 1.26, y: -10, duration: 0.14, ease: "power2.out", ...foot }, 2.89);
    tl.to(star, { scaleX: 1.12, scaleY: 1.12, y: 0, duration: 0.16, ease: "power2.in", ...foot }, 3.03);
    tl.to(star, { scaleX: 1.2, scaleY: 0.8, rotation: 9, duration: 0.22, ease: "power2.inOut", ...foot }, 3.34);
    tl.to(eyes[4], { scaleY: 0.2, duration: 0.1, ...at(0, FLOOR - 43) }, 3.36);
    tl.to(eyes[4], { scaleY: 1, duration: 0.1, ...at(0, FLOOR - 43) }, 3.74);
    tl.to(star, { scaleX: 1.12, scaleY: 1.12, rotation: 0, duration: 0.34, ease: "back.out(2.2)", ...foot }, 3.7);
    LANDS.forEach(([x, y], i) => {
      const t = 3.2 + i * 0.13, side = x < HERO ? -1 : 1, flower = $(".flower")[i], spin = $(".spin")[i];
      tl.from(flower, { x: side * 100, duration: 0.5, ease: "none" }, t);
      tl.fromTo(flower, { y: -40 }, { y: -62, duration: 0.17, ease: "power2.out" }, t);
      tl.to(flower, { y: 0, duration: 0.33, ease: "power2.in" }, t + 0.17);
      tl.from(spin, { rotation: side * -400, duration: 0.5, ease: "none", ...at(x, y) }, t);
      tl.to(flower, { y: -2.4, duration: 0.07, yoyo: true, repeat: 1, ease: "power1.out" }, t + 0.5);
    });

    // One of them had it for a third of a second.
    const grump = [...$(".lids"), ...$(".pout")];
    tl.set(grump, { opacity: 1 }, 3.0);
    tl.to(tiles[GRUMPY], { rotation: 5, duration: 0.2, ease: "power2.out", ...at(X[GRUMPY] + 8, FLOOR) }, 3.0);
    [3.6, 4.2].forEach((t) => tl.to(tiles[GRUMPY], { rotation: 1.5, duration: 0.09, yoyo: true, repeat: 3, ease: "sine.inOut", ...at(X[GRUMPY] + 8, FLOOR) }, t));
    [[0, 3.5], [1, 3.95], [3, 3.7], [0, 4.4], [4, 4.3]].forEach(([who, t]) => blink(who, t));
    tl.to(star, { y: -3.5, duration: 0.13, yoyo: true, repeat: 1, ease: "power2.out" }, 4.46);
    tl.to({}, { duration: 0.1 }, 4.7);
  },
};
