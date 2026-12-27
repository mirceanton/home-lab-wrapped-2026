import { C, at, box, cut, mono, display } from "./kit.js";

// git log --oneline, all the way down. A tally keeps count of the wips, and the log comes to rest on one of them.
const LOG = [
  ["9f3c1a7", "wip"], ["41d08be", "wip"], ["c7702e5", "fix"], ["0ae94d1", "wip"], ["b35f6c8", "wip"], ["68e1d20", "fix fix"], ["d214b9f", "wip"], ["7c0a5e3", "wip"],
  ["e98b417", "wip wip"], ["15f7d6a", "fix"], ["a06c3b2", "wip"], ["3db852c", "wip"], ["f4419e0", "pls"], ["82c7f15", "wip"], ["5e0d3a9", "fix"], ["cb61f84", "wip"],
  ["27a9e0d", "wip"], ["90b4c76", "fix fix fix"], ["ed5312b", "wip"], ["4f8a6d0", "wip"], ["b1c07e9", "asdf"], ["6d2f95a", "wip"], ["08e4b3c", "wip"], ["d97a1f6", "fix"],
  ["31c5e82", "wip"], ["fa60d4b", "wip"], ["7b9e12d", "wip"], ["c48f0a5", "fix fix"], ["1e6d7b3", "wip"], ["a5328fc", "wip"], ["50d9c1e", "wip"], ["e2b746a", "fix"],
  ["8c1f03d", "wip"], ["374ea9b", "wip"], ["d6058c2", "fix fix"], ["9ab2f71", "wip"], ["0f7e64d", "wip"], ["b8c39a0", "fix"], ["62f1d5e", "wip"], ["ce047b8", "fix fix"],
  ["19a8e3f", "wip"], ["75d6c02", "wip"],
];
const LAST = 36; // the line it stops on
const ROW = 16.3, SIZE = 12.6, TOP = -34, BODY = -18, BOTTOM = 97; // terminal, and where its text starts
const REST = BODY + 4 * ROW; // where that line comes to rest (top of the row)
const COMMAND = "git log --oneline";
const word = (data) => cut(data.message, 12);
const driven = (value, draw) => { draw(value); return { get v() { return value; }, set v(next) { value = next; draw(next); } }; };

const line = ([hash, message], i, colours) =>
  mono(2, BODY + i * ROW + 12.4, SIZE, hash, colours[0]) + mono(63, BODY + i * ROW + 12.4, SIZE, message, colours[1]);

export default {
  draw: (data) => {
    // The log is written around "wip"; your own favourite goes in its place.
    const log = LOG.map(([hash, message]) => [hash, message.startsWith("wip") ? word(data) : message]);
    const colour = (i) => (LOG[i][1].startsWith("wip") ? C.paper : C.grey);
    return `
    <clipPath id="c12b">${box(-8, BODY - 1, 176, BOTTOM - BODY + 1, "#000", 0)}</clipPath>
    <clipPath id="c12b-pick"><rect class="wipe" x="-8" y="${REST}" width="176" height="${ROW}"/></clipPath>
    <g class="p-terminal">
      ${box(-8, TOP, 176, BOTTOM - TOP, C.ink, 6)}
      ${box(-8, TOP, 176, 14, "#3a1f63", 6)}${box(-8, TOP + 7, 176, 7, "#3a1f63", 0)}
      ${[C.pink, C.yellow, C.lime].map((fill, i) => `<circle cx="${1 + i * 9}" cy="${TOP + 7}" r="2.6" fill="${fill}"/>`).join("")}
      <g clip-path="url(#c12b)">
        <g class="prompt">${mono(2, BODY + 12.4, SIZE, "$", C.lime)}${[...COMMAND].map((c, i) => `<g class="key" opacity="0">${mono(2 + (i + 2) * SIZE * 0.6, BODY + 12.4, SIZE, c, C.paper)}</g>`).join("")}
          <g class="p-caret">${box(2 + 2 * SIZE * 0.6, BODY + 1.9, 7, 13, C.lime, 0.5)}</g></g>
        <g class="log">${log.map((entry, i) => line(entry, i, [C.yellow, colour(i)])).join("")}</g>
      </g>
      <g class="pick"><g clip-path="url(#c12b-pick)">${box(-8, REST, 176, ROW, C.lime, 2.5)}<g transform="translate(0 ${REST - BODY - LAST * ROW})">${line(log[LAST], LAST, [C.ink, C.ink])}</g></g></g>
    </g>
    <g class="tally"><g class="bump"><circle cx="139" cy="-19" r="27" fill="${C.pink}"/>
      ${display(139, -15, 25, "0", C.paper, 'class="count" text-anchor="middle" letter-spacing="-1"')}${mono(139, -2.6, 9, cut(word(data), 8), C.paper, 'text-anchor="middle"')}</g></g>`;
  },

  play(tl, $, { messageCount: COUNT }) {
    const [terminal] = $(".p-terminal"), keys = $(".key"), caret = $(".p-caret"), log = $(".log"), [count] = $(".count"), bump = $(".bump"), centre = at(139, -19);
    tl.from(terminal, { y: -260, duration: 0.45, ease: "power3.out" }, 0);
    tl.to(terminal, { scaleY: 0.985, duration: 0.07, yoyo: true, repeat: 1, ...at(80, BOTTOM) }, 0.4);
    let t = 0.44;
    keys.forEach((key, i) => { tl.set(key, { opacity: 1 }, t); tl.set(caret, { x: (i + 1) * SIZE * 0.6 }, t); t += [0.014, 0.022, 0.012, 0.024][i % 4]; });

    // Enter: the log runs up through the window, flat out, then slower and slower, to its resting line.
    const run = t + 0.1, start = BOTTOM - BODY + 2, stop = REST - BODY - LAST * ROW;
    tl.to($(".prompt"), { y: -(start - 60), duration: 0.22, ease: "power2.in" }, run);
    tl.fromTo(log, { y: start }, { y: 40 - ROW * 6, duration: 0.36, ease: "power1.in" }, run);
    tl.to(log, { y: stop, duration: 1.55, ease: "power2.out" }, run + 0.36);

    // The tally.
    const first = run + 0.24;
    tl.fromTo($(".tally"), { scale: 0, ...centre }, { scale: 1, duration: 0.35, ease: "back.out(1.8)" }, first);
    tl.to(driven(0, (v) => { count.textContent = String(Math.round(v)); }), { v: Math.max(0, COUNT - 1), duration: 1.4, ease: "power2.out" }, first);
    tl.fromTo(bump, { rotation: -10, scale: 0.8, ...centre }, { rotation: 6, scale: 1, duration: 1.4, ease: "power2.out" }, first + 0.1);

    // One line out of all of them.
    const pick = run + 1.78;
    tl.fromTo($(".wipe"), { scaleX: 0, ...at(-8, REST) }, { scaleX: 1, duration: 0.26, ease: "power3.inOut" }, pick);
    tl.to(driven(0, (v) => { if (v >= 1) count.textContent = String(COUNT); }), { v: 1, duration: 0.01 }, pick + 0.24);
    tl.to($(".pick"), { scale: 1.045, duration: 0.3, ease: "back.out(2.4)", ...at(80, REST + ROW / 2) }, pick + 0.16);
    tl.to(bump, { scale: 1.22, duration: 0.09, ease: "power2.out", ...centre }, pick + 0.24);
    tl.to(bump, { scale: 1.08, rotation: -6, duration: 0.4, ease: "back.out(2.6)", ...centre }, pick + 0.33);
    [0.85, 1.4].forEach((dt, i) => tl.to(bump, { rotation: i ? -6 : 4, duration: 0.45, ease: "sine.inOut", ...centre }, pick + dt));
    tl.to({}, { duration: 0.1 }, 4.7);
  },
};
