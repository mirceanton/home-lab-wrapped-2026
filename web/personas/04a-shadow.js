import { C, box, cut, mono } from "./kit.js";

// Alt-tab reflexes: kubectl becomes a spreadsheet for exactly as long as the manager's shadow is on the wall.
// smoothOrigin off: the pivot is the pivot, whatever order the frames are drawn in.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });
const HIDE = 1.52, BACK = 3.02, PEEK = 3.72;
const TERM = "#44259a"; // light enough for a shadow to show on it
const SHEET = "#e6dcf5";
const CMD = "$ kubectl get pods", NEXT = "$ kubectl apply -f ."; // typed out
const LINE = (n) => -13.5 + n * 12, SIZE = 8, CH = SIZE * 0.6;

const terminal = (data) => {
  const pods = [[data.kept[0], "Running"], [data.kept[1], "Running"], [data.app, "CrashLoopBackOff"]];
  return `<g class="term">${box(10, -28, 140, 80, TERM, 2)}
    ${mono(16, LINE(0), SIZE, CMD, C.lime, 'class="cmd" xml:space="preserve"')}
    ${pods.map(([name, state], i) => `<g class="row">${mono(16, LINE(i + 1), SIZE, cut(name, 9), C.paper)}${mono(16 + CH * 10, LINE(i + 1), SIZE, state, i === 2 ? "#ff6cae" : "#5ff0cf")}</g>`).join("")}
    ${mono(16, LINE(4) + 3, SIZE, NEXT, C.lime, 'class="cmd" xml:space="preserve"')}
    <g class="p-caret">${box(0, 0, 4.4, 8.6, C.paper, 0)}</g></g>`;
};

const cell = (x, y, w, fill) => box(x, y, w, 3, fill, 1.5);
const sheet = `<g class="sheet">${box(9.6, -28.4, 140.8, 80.8, C.paper, 2)}
    <path d="M10 -16 V-26 A2 2 0 0 1 12 -28 H148 A2 2 0 0 1 150 -26 V-16 Z" fill="${C.teal}"/>${mono(15, -19.4, 7.4, "Q4_budget_FINAL.xlsx", C.paper)}
    ${box(10, -16, 140, 8, SHEET, 0)}${box(10, -16, 9, 68, SHEET, 0)}
    ${[0, 1, 2, 3, 4].map((r) => box(19, 0.4 + r * 11, 62, 1, SHEET, 0)).join("")}${[44, 63, 81].map((x) => box(x, -8, 1, 60, SHEET, 0)).join("")}
    ${[0, 1, 2, 3, 4].map((r) => `${cell(12.4, -4.6 + r * 11 + 0.6, 4, C.grey)}${cell(22, -4 + r * 11, 18 - (r % 3) * 4, r ? C.grey : C.ink)}${cell(48, -4 + r * 11, 11 - (r % 2) * 3, r ? C.grey : C.ink)}${cell(67, -4 + r * 11, 10 - ((r + 1) % 2) * 2, r === 3 ? C.pink : r ? C.teal : C.ink)}`).join("")}
    ${[[90, 18], [102, 27], [114, 23], [126, 38], [138, 48]].map(([x, h], i) => `<g class="bar">${box(x, 45 - h, 8.4, h, i === 4 ? C.lime : C.teal, 1)}</g>`).join("")}${box(87, 45, 60, 1.6, C.ink, 0.8)}
  </g>`;

// The manager, walking right. Feet are far below the card. Centre of the body at x = 0.
const manager = `<path d="M-13 -30 C-16 -52 14 -56 17 -36 C19 -33 17 -30 18 -28 L23 -20.5 C24 -19 22 -18 20 -18 C20.6 -14 20 -9 15 -8 C12 -7.4 10 -8 9 -8 L10 4 L-9 4 L-9 -8 C-13 -14 -12.6 -22 -13 -30 Z"/>
  <path d="M-15 -34 C-20 -54 8 -62 21 -50 C24 -46 22 -42 17 -41 L-10 -28 Z"/>
  <path d="M-29 26 C-29 6 -14 1 0 1 C14 1 25 7 26 24 L31 130 H-34 Z"/>`;
const walker = `<g class="shadow"><g class="bob"><g class="armB"><path d="M-20 18 L-34 48 L-28 74" stroke="${C.ink}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>${manager}
    <g class="armF"><path d="M16 18 L26 50 L48 38" stroke="${C.ink}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <path d="M43 12 H61 V33 A5 5 0 0 1 56 38 H48 A5 5 0 0 1 43 33 Z M61 16 H64 A6 6 0 0 1 64 31 H61 V27 H63.4 A2 2 0 0 0 63.4 20 H61 Z"/></g></g></g>`;
// The same manager leaning back in from the right, waving.
const peeker = `<g class="peek"><g class="lean"><g transform="translate(154 6) scale(-1 1)">${manager}</g>
    <g class="wave"><path d="M134 32 L112 22 L110 -14" stroke="${C.ink}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <g class="palm"><circle cx="109.5" cy="-27" r="9.4"/><path d="M103 -29 L96 -39 M106.6 -31 L103.6 -46 M111.4 -31 L112.4 -47 M115.4 -29 L120 -42 M116 -23 L125 -29" stroke="${C.ink}" stroke-width="5.2" stroke-linecap="round"/></g></g></g></g>`;

export default {
  draw: (data) => `
    <clipPath id="card04a"><rect x="-16" y="-90" width="192" height="190"/></clipPath>
    <g class="desk">${box(-20, 75, 200, 25, C.deep, 0)}${box(-20, 75, 200, 2.6, C.ink, 0)}</g>
    <g class="p-screen">
      <path d="M66 58 H94 L98 79 H62 Z" fill="${C.grey}"/>${box(48, 77, 64, 4.4, "#cbbfe0", 2.2)}
      ${box(3, -35, 154, 97, C.paper, 6)}${box(10, -28, 140, 80, C.ink, 2)}<circle cx="80" cy="57" r="1.8" fill="${C.grey}"/>
      ${terminal(data)}${sheet}
    </g>
    <g class="p-keys">${box(14, 84, 132, 13.4, "#cbbfe0", 3)}
      ${["alt", "tab"].map((k, i) => `<g class="key">${box(17 + i * 20, 84.8, 18.4, 10.2, "#9fc400", 2)}<g class="cap">${box(17 + i * 20, 82.4, 18.4, 10.2, C.lime, 2)}${mono(26.2 + i * 20, 89.6, 6.4, k, C.ink, 'text-anchor="middle"')}</g></g>`).join("")}
      ${[0, 1, 2, 3, 4, 5, 6].map((i) => box(57 + i * 12.4, 84.4, 11, 9.8, C.paper, 2)).join("")}</g>
    <g clip-path="url(#card04a)"><g fill="${C.ink}" opacity="0.6">${walker}</g><g fill="${C.ink}" opacity="0.6">${peeker}</g></g>`,

  play(tl, $) {
    const one = (s) => $(s)[0];
    const start = (els, vars) => tl.fromTo(els, vars, { ...vars, duration: 0.01 }, 0);
    const mid = at(80, 12);

    tl.from(one(".desk"), { x: -210, duration: 0.45, ease: "power3.out" }, 0);
    tl.fromTo(one(".p-screen"), { x: 185 }, { x: 0, duration: 0.55, ease: "power3.out" }, 0);
    tl.fromTo(one(".p-keys"), { x: 185 }, { x: 0, duration: 0.6, ease: "power3.out" }, 0.08);
    start(one(".sheet"), { scaleX: 0, ...mid });
    start($(".row"), { opacity: 0 });
    start($(".bar"), { scaleY: 0, ...at(0, 45) });
    start(one(".shadow"), { x: -120 });
    start(one(".peek"), { x: 110 });

    // Typing. The caret always sits after the last character.
    const cmds = $(".cmd"), caret = one(".p-caret"), typed = { a: 0, b: 0 };
    const type = () => {
      const a = Math.floor(typed.a + 1e-6), b = Math.floor(typed.b + 1e-6), down = typed.a >= CMD.length;
      cmds[0].textContent = CMD.slice(0, a); cmds[1].textContent = b ? NEXT.slice(0, b) : down ? "$ " : "";
      const n = down ? Math.max(b, 2) : a;
      caret.setAttribute("transform", `translate(${16 + n * CH + 0.4} ${(down ? LINE(4) + 3 : LINE(0)) - 6.9})`);
    };
    type();
    tl.to(typed, { a: CMD.length, duration: 0.55, ease: "none", onUpdate: type }, 0.35);
    $(".row").forEach((r, i) => tl.set(r, { opacity: 1 }, 0.98 + i * 0.09));

    const press = (t) => $(".cap").forEach((c, i) => tl.to(c, { y: 2, duration: 0.05, yoyo: true, repeat: 1, repeatDelay: 0.07, ease: "power2.out" }, t - 0.12 + i * 0.05));
    const flip = (from, to, t) => {
      tl.to(from, { scaleX: 0, duration: 0.1, ease: "power2.in", ...mid }, t).fromTo(to, { scaleX: 0, ...mid }, { scaleX: 1, duration: 0.2, ease: "back.out(1.4)", immediateRender: false }, t + 0.1);
      tl.to(one(".p-screen"), { rotation: 0.7, duration: 0.07, yoyo: true, repeat: 1, ease: "sine.inOut", ...at(80, 80) }, t + 0.08);
    };
    press(HIDE); flip(one(".term"), one(".sheet"), HIDE);
    tl.to($(".bar"), { scaleY: 1, duration: 0.35, stagger: 0.05, ease: "back.out(1.7)", ...at(0, 45) }, HIDE + 0.24);
    press(BACK); flip(one(".sheet"), one(".term"), BACK);

    // Past the desk, no hurry, mug in hand.
    tl.fromTo(one(".shadow"), { x: -92 }, { x: 236, duration: 2.0, ease: "none", immediateRender: false }, 1.18);
    tl.fromTo(one(".bob"), { y: 8 }, { y: 4.5, duration: 0.22, yoyo: true, repeat: 8, ease: "sine.inOut" }, 1.18);
    tl.fromTo(one(".armB"), { rotation: -14, ...at(-20, 18) }, { rotation: 14, duration: 0.44, yoyo: true, repeat: 4, ease: "sine.inOut" }, 1.18);

    tl.to(typed, { b: NEXT.length, duration: 0.5, ease: "none", onUpdate: type }, 3.4);
    // Forgot something.
    tl.fromTo(one(".peek"), { x: 110 }, { x: 0, duration: 0.42, ease: "back.out(1.2)", immediateRender: false }, PEEK);
    tl.fromTo(one(".lean"), { rotation: 14, ...at(170, 100) }, { rotation: 0, duration: 0.42, ease: "back.out(1.2)" }, PEEK);
    tl.fromTo(one(".palm"), { rotation: -16, ...at(110, -14) }, { rotation: 18, duration: 0.14, yoyo: true, repeat: 5, ease: "sine.inOut" }, PEEK + 0.2);
    tl.set(caret, { opacity: 0 }, 4.3).set(caret, { opacity: 1 }, 4.55);
  },
};
