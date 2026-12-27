import { C, at, box, display, mono } from "./kit.js";

// Film night. The row of posters goes round and round, the clock runs, nobody picks, the popcorn is gone before the film starts.
const W = 40, H = 58, PITCH = 44, TOP = 9, FIRST = 41; // FIRST: left edge of the poster under the highlight
const SKY = "#62dcff", DIM = "#cbbfe0";

const bang = (x, y, r, fill, n = 11) => `<polygon fill="${fill}" points="${Array.from({ length: n * 2 }, (_, i) => { const a = (i / n) * Math.PI, d = i % 2 ? r * 0.62 : r; return `${(x + Math.cos(a) * d).toFixed(1)},${(y + Math.sin(a) * d).toFixed(1)}`; }).join(" ")}"/>`;
const FILMS = [ // [background, title colour, title lines, art in a 40 x 32 box]
  [C.orange, C.paper, ["DIE HARD", "DRIVE"], `${bang(20, 19, 18, C.yellow)}<g transform="rotate(-10 20 19)">${box(9, 8, 22, 23, C.ink, 2)}<circle cx="19" cy="18" r="8.2" fill="${DIM}"/><circle cx="19" cy="18" r="2.4" fill="${C.ink}"/><path d="M28 28L20 19.5" stroke="${C.pink}" stroke-width="2.4" stroke-linecap="round"/></g>`],
  [C.yellow, C.ink, ["THE FAST", "AND THE", "FAILOVER"], `<path d="M2 9H12M4 15H11M2 23H10" stroke="${C.orange}" stroke-width="2" stroke-linecap="round"/>${box(15, 6, 21, 8.6, C.pink, 1.6)}${box(12, 16.5, 21, 8.6, C.ink, 1.6)}<circle cx="32" cy="10.3" r="1.5" fill="${C.paper}"/><circle cx="29" cy="20.8" r="1.5" fill="${C.lime}"/><path d="M18 10.3h8M15 20.8h8" stroke="${C.paper}" stroke-width="1.5" stroke-linecap="round"/><g fill="${C.ink}"><circle cx="17.5" cy="26.4" r="2.7"/><circle cx="28" cy="26.4" r="2.7"/></g>`],
  [C.pink, C.paper, ["THE", "PODFATHER"], `${box(11.5, 10, 17, 24, C.paper, 8.5)}<path d="M7 14.5q13 -4 26 0q-13 3 -26 0Z" fill="${C.ink}"/><path d="M12.5 13.4C12.5 4 17 5 20 6.4C23 5 27.5 4 27.5 13.4Z" fill="${C.ink}"/><circle cx="17" cy="19" r="1.5" fill="${C.ink}"/><circle cx="23" cy="19" r="1.5" fill="${C.ink}"/><path d="M20 27.5L14.5 24.5V30.5ZM20 27.5L25.5 24.5V30.5Z" fill="${C.ink}"/>`],
  [C.teal, C.paper, ["TOP", "GUNZIP"], `<circle cx="20" cy="19" r="13.5" fill="${C.yellow}"/><path d="M20 3L23 13L36 23V26L23.5 22.5L23 28L27 31.5H13L17 28L16.5 22.5L4 26V23L17 13Z" fill="${C.ink}"/><path d="M20 8.5V26" stroke="${C.paper}" stroke-width="1.8" stroke-dasharray="1.6 1.5"/>`],
  [C.lime, C.ink, ["LORD OF", "THE PINGS"], `<ellipse cx="20" cy="24" rx="10.5" ry="6.5" fill="none" stroke="${C.orange}" stroke-width="4.4"/><path d="M15.5 13q4.5 -4 9 0M11.5 8.5q8.5 -7.5 17 0" fill="none" stroke="${C.ink}" stroke-width="2.4" stroke-linecap="round"/>`],
  [SKY, C.ink, ["FINDING", "NODE"], `<path d="M26 26L33 32.5" stroke="${C.ink}" stroke-width="4.6" stroke-linecap="round"/><circle cx="18.5" cy="18" r="12.5" fill="${C.ink}"/><circle cx="18.5" cy="18" r="9.8" fill="${C.paper}"/><path d="M18.5 11.5L24.2 14.75V21.25L18.5 24.5L12.8 21.25V14.75Z" fill="${C.pink}"/>`],
  [C.paper, C.ink, ["SILENCE", "OF THE", "LANS"], `<path d="M20 0V9" stroke="${C.teal}" stroke-width="4.4"/>${box(10, 8, 20, 18, C.teal, 2)}${[13, 16.3, 19.6, 22.9].map((x) => box(x, 8, 1.7, 5, C.yellow, 0)).join("")}<circle cx="16" cy="17" r="1.4" fill="${C.ink}"/><circle cx="24" cy="17" r="1.4" fill="${C.ink}"/><path d="M14.5 22h11M16.5 20.6v2.8M20 20.6v2.8M23.5 20.6v2.8" stroke="${C.ink}" stroke-width="1.3" stroke-linecap="round"/>`],
  ["#8d3df0", C.paper, ["BACKUP TO", "THE FUTURE"], `<path d="M8 5H28L32 9V30a1.5 1.5 0 0 1 -1.5 1.5H9.5A1.5 1.5 0 0 1 8 30Z" fill="${C.ink}"/>${box(13, 5, 13, 8, DIM, 0.5)}${box(21, 6.2, 3, 5.5, C.ink, 0.3)}${box(12, 17.5, 16, 14, C.paper, 0.8)}<path d="M22 18L15 26H19.5L17.5 32L25 23.5H20.5Z" fill="${C.orange}"/>`],
];
const poster = (k) => { // k counts from the first highlighted one; the list repeats
  const [bg, ink, lines, art] = FILMS[((k % FILMS.length) + FILMS.length) % FILMS.length], long = Math.max(...lines.map((l) => l.length));
  const size = long > 9 ? 5.7 : long > 8 ? 6.3 : 7.2, lead = size * 0.98, y0 = H - 4 - (lines.length - 1) * lead;
  return `<g transform="translate(${FIRST + k * PITCH} ${TOP})">${box(0, 0, W, H, bg, 2.5)}<g transform="translate(0 ${lines.length > 2 ? 1 : 4})">${art}</g>${lines.map((l, i) => display(W / 2, y0 + i * lead, size, l, ink, 'text-anchor="middle" letter-spacing="-0.02em"')).join("")}</g>`;
};
const STEPS = [[1.0, 0.32], [1.5, 0.3], [1.92, 0.27], [2.28, 0.24], [2.6, 0.21], [2.88, 0.19], [3.13, 0.17], [3.36, 0.24]]; // [time, how long]
const CLOCK = ["20:00", "20:09", "20:31", "20:58", "21:40", "22:26", "23:17", "00:08", "01:02"];

const KERNELS = [[131, 53], [139.5, 54], [148, 53], [156.5, 54], [165, 53], [135, 46.5], [144, 46], [152.5, 46.5], [161, 46], [139.5, 39.5], [148.5, 39], [157, 39.5], [148, 32.5]];
const kernel = ([x, y], i) => { const [puff, core] = i % 3 === 1 ? [C.yellow, C.orange] : [C.paper, i % 3 ? "#f3d9ff" : C.yellow]; return `<g class="kernel"><circle cx="${x - 3}" cy="${y + 1.4}" r="3.7" fill="${puff}"/><circle cx="${x + 3.2}" cy="${y + 1.2}" r="3.7" fill="${puff}"/><circle cx="${x}" cy="${y - 2.4}" r="4" fill="${puff}"/><circle cx="${x + (i % 2 ? 0.8 : -0.8)}" cy="${y + 1}" r="2.3" fill="${core}"/></g>`; };
const bucket = `<path d="M125.6 56A22.4 5.6 0 0 0 170.4 56L165 96H131Z" fill="${C.paper}"/><path d="M134.6 60L138 96H144.6L143.6 60ZM152.4 60L151.4 96H158L161.4 60Z" fill="${C.pink}"/>
  <path d="M125 53A23 6 0 0 0 171 53L170.4 58.5A22.4 5.6 0 0 1 125.6 58.5Z" fill="${C.pink}"/>`;

export default {
  draw: () => `
    <clipPath id="c15a"><rect x="-7" y="-13" width="136" height="85" rx="2"/></clipPath>
    <g class="tv">
      ${box(51, 76, 20, 14, C.ink, 0)}${box(33, 86, 56, 5, C.ink, 2)}
      ${box(-11, -17, 144, 93, C.ink, 5)}${box(-7, -13, 136, 85, C.deep, 2)}
      ${mono(-3, 2, 7.6, "What to watch?")}
      ${CLOCK.map((t) => mono(125, 2, 7.6, t, C.lime, 'text-anchor="end" class="clock"')).join("")}
      <g clip-path="url(#c15a)"><g class="row">${Array.from({ length: STEPS.length + 5 }, (_, i) => poster(i - 2)).join("")}</g></g>
      <g class="pick">${box(FIRST - 1.7, TOP - 1.7, W + 3.4, H + 3.4, "none", 3.8, `stroke="${C.lime}" stroke-width="2.6"`)}</g>
    </g>
    <g class="table">${box(-20, 90, 200, 10, C.orange, 0)}</g>
    <g class="snack"><ellipse cx="148" cy="53" rx="23" ry="6" fill="${C.ink}"/>${KERNELS.map(kernel).join("")}</g>
    <g class="crumb">${kernel([142, 64], 0)}</g><g class="snack">${bucket}</g>`,
  play(tl, $) {
    const [row] = $(".row"), [pick] = $(".pick"), snack = $(".snack"), crumb = $(".crumb .kernel"), clock = $(".clock"), kernels = [...$(".snack .kernel")];
    const start = (el, vars) => tl.set(el, { ...vars, immediateRender: true }, 0); // pivots are set once, before anything moves
    start(pick, at(FIRST + W / 2, TOP + H / 2)); start(snack, at(148, 96));
    KERNELS.forEach(([x, y], i) => start(kernels[i], at(x, y)));
    start([...clock].slice(1), { opacity: 0 });
    start(crumb, at(142, 64));
    start(snack, { x: 70 }); start(crumb, { opacity: 0 });

    tl.from($(".table"), { x: 210, duration: 0.4, ease: "power3.out" }, 0);
    tl.from($(".tv"), { x: -190, duration: 0.55, ease: "power3.out" }, 0);
    tl.to(snack, { x: 0, duration: 0.5, ease: "power3.out" }, 0.2);
    tl.to(snack, { rotation: -5, duration: 0.14, ease: "power2.out" }, 0.42);
    tl.to(snack, { rotation: 0, duration: 0.4, ease: "back.out(3)" }, 0.56);

    // The highlight gets excited about a film, then the row moves on. Faster every time.
    STEPS.forEach(([t, long], i) => {
      const swell = Math.min(0.12, long * 0.4);
      tl.to(pick, { scale: 1.035, duration: swell, ease: "power2.out" }, t - swell - 0.02);
      tl.to(pick, { scale: 1, duration: swell, ease: "power2.in" }, t);
      tl.to(row, { x: -(i + 1) * PITCH, duration: long, ease: i === STEPS.length - 1 ? "back.out(1.3)" : "power2.inOut" }, t);
      tl.set(clock[i], { opacity: 0 }, t + long / 2); tl.set(clock[i + 1], { opacity: 1 }, t + long / 2);
    });

    // Somebody on the right keeps eating, one kernel at a time, top of the heap first.
    const LAST = 3.86;
    kernels.reverse().forEach((k, i) => {
      const t = 0.92 + (LAST - 0.92) * (i / (kernels.length - 1)) ** 0.88, turn = i % 2 ? 160 : -140;
      tl.to(k, { x: 58, rotation: turn, duration: 0.46, ease: "power1.in" }, t);
      tl.to(k, { y: -26 - (i % 3) * 5, duration: 0.24, ease: "power2.out" }, t);
      tl.to(k, { y: -12, duration: 0.22, ease: "power2.in" }, t + 0.24);
    });

    // Empty. The hand gives the bucket a shake to be sure; the highlight still can't decide.
    [-7, 6, -5, 3, 0].forEach((r, i) => tl.to(snack, { rotation: r, duration: 0.09, ease: "sine.inOut" }, 4.2 + i * 0.09));
    // Out drops the very last one.
    tl.set(crumb, { opacity: 1 }, 4.1); // still behind the bucket
    tl.to(crumb, { x: -26, rotation: -200, duration: 0.42, ease: "none" }, 4.24);
    tl.to(crumb, { y: -26, duration: 0.17, ease: "power2.out" }, 4.24);
    tl.to(crumb, { y: 25, duration: 0.25, ease: "power2.in" }, 4.41);
    tl.to(crumb, { y: 22, x: -28, duration: 0.07, yoyo: true, repeat: 1, ease: "power1.out" }, 4.66);
    tl.to(row, { x: `-=${PITCH * 0.3}`, duration: 0.2, ease: "power2.out" }, 4.0);
    tl.to(row, { x: -STEPS.length * PITCH, duration: 0.26, ease: "power2.inOut" }, 4.24);
    tl.to(pick, { scale: 1.035, duration: 0.14, yoyo: true, repeat: 1, ease: "sine.inOut" }, 4.52);
  },
};
