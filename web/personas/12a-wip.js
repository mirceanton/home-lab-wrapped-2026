import { C, at, box, mono, display } from "./kit.js";

// A careful commit message is typed, doubted, wiped out and replaced by "wip". It joins its brothers in the history.
const LINES = ["fix: handle node", "drain ordering"];
const SIZE = 14, STEP = SIZE * 0.6, LEFT = 9, BASE = [32, 51];
const CHARS = LINES.flatMap((line, row) => [...line].map((char, i) => ({ char, x: LEFT + i * STEP, row })));
const WIP = [..."wip"].map((char, i) => ({ char, x: LEFT + i * STEP, row: 0 }));
const NODES = [10, 48, 86, 130]; // the last one is the new commit
const LINE = -21;
const BUTTON = { x: 92, y: 69, w: 64, h: 19 };
const RHYTHM = [1, 0.7, 0.8, 1.7, 1.2, 0.7, 0.8, 0.6, 0.7, 0.6]; // nobody types like a metronome

const letters = (chars, cls) => chars.map(({ char, x, row }) => `<g class="${cls}" opacity="0">${mono(x, BASE[row], SIZE, char, C.ink)}</g>`).join("");
const tag = (x, fill, ink) => `${box(x - 15, LINE - 28, 30, 15, fill, 4)}<path d="M${x - 4} ${LINE - 14}h8l-4 5Z" fill="${fill}"/>${mono(x, LINE - 17, 10.5, "wip", ink, 'text-anchor="middle"')}`;

export default {
  draw: () => `
    <g class="history">${box(-60, LINE - 2, 190, 4, C.lime, 2)}
      ${NODES.slice(0, 3).map((x) => `<g class="past"><circle cx="${x}" cy="${LINE}" r="6.5" fill="${C.lime}"/><circle cx="${x}" cy="${LINE}" r="2.8" fill="${C.ink}"/>${tag(x, C.paper, C.ink)}</g>`).join("")}</g>
    <g class="dialog">
      ${box(-8, 0, 176, 97, C.paper, 6)}
      ${box(2, 14, 156, 47, "#e9dff5", 4)}
      ${mono(3, 10, 6.6, "commit message", "#7a68a0")}
      ${[0, 1, 2, 3, 4].map((i) => `${box(3 + i * 14.4, 75.5, 12, 6, "#ddd0ec", 2)}<g class="score">${box(3 + i * 14.4, 75.5, 12, 6, C.teal, 2)}</g>`).join("")}
      <g class="poor">${box(3, 75.5, 12, 6, C.pink, 2)}</g>
      ${letters(CHARS, "long")}${letters(WIP, "short")}
      <g class="p-caret">${box(LEFT + 0.4, BASE[0] - 11.6, 2.4, 15, C.pink, 0.6)}</g>
      ${box(BUTTON.x, BUTTON.y + 3.4, BUTTON.w, BUTTON.h, C.ink, 5)}
      <g class="button">${box(BUTTON.x, BUTTON.y, BUTTON.w, BUTTON.h, C.pink, 5)}${display(BUTTON.x + BUTTON.w / 2, BUTTON.y + 13.6, 11.5, "Commit", C.paper, 'text-anchor="middle"')}
        <g class="done" opacity="0">${box(BUTTON.x - 0.4, BUTTON.y - 0.4, BUTTON.w + 0.8, BUTTON.h + 0.8, C.lime, 5.4)}<path class="tick" d="M${BUTTON.x + 24} ${BUTTON.y + 9.6}l5.6 5.4l11 -11" fill="none" stroke="${C.ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g></g></g>
    <g class="fly"><g class="newest"><circle cx="${NODES[3]}" cy="${LINE}" r="8.5" fill="${C.pink}"/><circle cx="${NODES[3]}" cy="${LINE}" r="3.6" fill="${C.paper}"/>${tag(NODES[3], C.pink, C.paper)}</g></g>
    <g class="mouse"><path d="M134 80v20.5l4.9 -4.4l3.2 7.3l4 -1.8l-3.2 -7.1h6.7Z" fill="${C.ink}" stroke="${C.paper}" stroke-width="1.8" stroke-linejoin="round"/></g>`,

  play(tl, $) {
    const dialog = $(".dialog"), caret = $(".p-caret"), long = $(".long"), short = $(".short"), score = $(".score"), button = $(".button"), mouse = $(".mouse");
    tl.from(dialog, { x: 200, duration: 0.46, ease: "power3.out" }, 0);
    tl.from(dialog, { rotation: 5, duration: 0.6, ease: "back.out(2)", ...at(80, 97) }, 0);
    tl.set(caret, { x: 0, y: 0 }, 0);
    const caretAt = (row, column, t) => tl.set(caret, { x: column * STEP, y: BASE[row] - BASE[0] }, t);
    const blink = (from, to) => { tl.set(caret, { opacity: 0 }, from); tl.set(caret, { opacity: 1 }, to); };

    // Typed with care. The meter approves.
    tl.fromTo(score, { scaleX: 0 }, { scaleX: 1, duration: 0.16, stagger: 0.17, ease: "power2.out", svgOrigin: (i) => `${3 + i * 14.4} 78` }, 0.62);
    let t = 0.48;
    CHARS.forEach(({ char, row }, i) => {
      tl.set(long[i], { opacity: 1 }, t);
      const column = row ? i - LINES[0].length + 1 : i + 1;
      if (i === LINES[0].length - 1) caretAt(1, 0, t + 0.02); else caretAt(row, column, t);
      t += 0.031 * RHYTHM[i % 10] * (char === " " ? 1.6 : 1);
    });

    // A doubt.
    const doubt = t + 0.12;
    blink(doubt, doubt + 0.13);
    [12, 10, 9, 10, 12, 14].forEach((column, i) => caretAt(1, column, doubt + 0.22 + i * 0.045));

    // Gone, right to left.
    let wipe = doubt + 0.54;
    for (let i = CHARS.length - 1; i >= 0; i--) {
      tl.set(long[i], { opacity: 0 }, wipe);
      caretAt(CHARS[i].row, CHARS[i].row ? i - LINES[0].length : i, wipe);
      wipe += Math.max(0.006, 0.026 - (CHARS.length - i) * 0.0011);
    }
    tl.to(score, { scaleX: 0, duration: 0.09, stagger: { each: 0.05, from: "end" }, ease: "power2.in", svgOrigin: (i) => `${3 + i * 14.4} 78` }, wipe - 0.3);

    // wip.
    const typed = wipe + 0.2;
    short.forEach((letter, i) => {
      const hit = typed + i * 0.11;
      tl.set(letter, { opacity: 1 }, hit);
      tl.fromTo(letter, { y: -3 }, { y: 0, duration: 0.09, ease: "power2.out", immediateRender: false }, hit);
      caretAt(0, i + 1, hit);
    });
    tl.fromTo($(".poor"), { scaleX: 0 }, { scaleX: 1, duration: 0.2, ease: "back.out(2)", ...at(3, 78) }, typed + 0.12);

    // Click, without a second look.
    const click = typed + 0.52;
    tl.fromTo(mouse, { x: 70, y: -26 }, { x: 0, y: 0, duration: 0.36, ease: "power3.out" }, click - 0.4);
    tl.to(mouse, { scale: 0.84, duration: 0.06, yoyo: true, repeat: 1, ...at(134, 80) }, click - 0.05);
    tl.to(button, { y: 3.4, duration: 0.05, ease: "power2.out" }, click);
    tl.set($(".done"), { opacity: 1 }, click + 0.03);
    tl.fromTo($(".tick"), { strokeDasharray: 26, strokeDashoffset: 26 }, { strokeDashoffset: 0, duration: 0.2, ease: "power2.out" }, click + 0.04);
    tl.to(button, { y: 0, duration: 0.24, ease: "back.out(3)" }, click + 0.12);
    tl.to(dialog, { y: 2.4, duration: 0.06, yoyo: true, repeat: 1, ease: "sine.inOut" }, click);
    tl.to(mouse, { x: 17, y: 5, duration: 0.5, ease: "power2.inOut" }, click + 0.3);

    // The history rolls in from the left, and the newest wip jumps up to join it.
    const history = $(".history"), fly = $(".fly"), newest = $(".newest"), land = click + 0.62;
    tl.from(history, { x: -220, duration: 0.5, ease: "power3.out" }, click - 0.02);
    tl.fromTo(newest, { scale: 0, ...at(NODES[3], LINE) }, { scale: 1, duration: 0.24, ease: "back.out(1.6)" }, click + 0.1);
    tl.from(fly, { x: -8, duration: 0.52, ease: "none" }, click + 0.1);
    tl.fromTo(fly, { y: 100 }, { y: -16, duration: 0.34, ease: "power2.out" }, click + 0.1);
    tl.to(fly, { y: 0, duration: 0.18, ease: "power2.in" }, click + 0.44);
    tl.to(newest, { scaleY: 0.8, scaleX: 1.14, duration: 0.06, ease: "power2.out", ...at(NODES[3], LINE) }, land);
    tl.to(newest, { scaleY: 1, scaleX: 1, duration: 0.3, ease: "back.out(3)", ...at(NODES[3], LINE) }, land + 0.06);
    $(".past").forEach((node, i) => { // the others make a small bow, nearest first
      tl.to(node, { y: -5, duration: 0.1, yoyo: true, repeat: 1, ease: "power2.out" }, land + 0.05 + (2 - i) * 0.07);
      tl.to(node, { y: -3, duration: 0.12, yoyo: true, repeat: 1, ease: "sine.inOut" }, land + 0.58 + i * 0.09);
    });
    tl.to(newest, { y: -3, duration: 0.12, yoyo: true, repeat: 1, ease: "sine.inOut" }, land + 0.85);
    blink(click + 0.5, click + 0.78); blink(click + 1.06, click + 1.34);
  },
};
