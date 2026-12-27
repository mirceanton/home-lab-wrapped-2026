import { C, box, display } from "./kit.js";

// smoothOrigin off: the pivot is the pivot, whatever order the frames are drawn in.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });
const n = (v) => v.toFixed(2), TAU = Math.PI * 2, clamp = (v) => Math.min(1, Math.max(0, v));

// A wall calendar whose picture is a party. Then somebody turns the page.
const NAMES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const TOP = -50, ROOM = [-2, -15, 164, 107], FLOOR = 72, FEET = 85;
const WALL = "#b0186a", BEAM = "#d9237a", DUSK = "#3a2170", GLOOM = "#281355", PAGE = "#d9cdf0", TILE = "#5c1450";
const BEAT = 0.32, FLIP = 2.32, CONFETTI = [C.lime, C.yellow, C.paper, C.teal, C.orange];
const BALL = [80, 3, 12.5];

const hat = (x, y, turn, a = C.lime, b = C.teal) => `<g transform="translate(${x} ${y}) rotate(${turn})"><path d="M-9 0L0 -20L9 0Q0 3.4 -9 0Z" fill="${a}"/><path d="M-6.6 -5.4L-4 -11Q1 -8.4 5.4 -8L7.8 -2.8Q0 -3 -6.6 -5.4ZM-2.4 -14.6L0 -20L3.1 -13.2Q0 -13.2 -2.4 -14.6Z" fill="${b}"/><circle cy="-20.4" r="3" fill="${C.paper}"/></g>`;
const legs = `<path d="M-7.4 -9V-1.6M7.4 -9V-1.6" stroke="${C.ink}" stroke-width="4.4"/><path d="M-12.6 -1.7H-6.4M6.4 -1.7H12.6" stroke="${C.ink}" stroke-width="3.4" stroke-linecap="round"/>`;
const arm = (side, x, y, fill) => `<g class="arm"><path d="M${side * x} ${y}Q${side * (x + 9)} ${y + 1} ${side * (x + 11)} ${y - 13}" fill="none" stroke="${fill}" stroke-width="5" stroke-linecap="round"/></g>`;
const eyes = (gap, y, r, dy = 0) => [-gap, gap].map((x) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${C.paper}" stroke="${C.ink}" stroke-width="1.3"/><circle class="pupil" cx="${x}" cy="${y + dy}" r="${r * 0.46}" fill="${C.ink}"/>`).join("");
const laugh = (y, w, h) => `<path d="M${-w} ${y}H${w}C${w} ${y + h * 1.3} ${-w} ${y + h * 1.3} ${-w} ${y}Z" fill="${C.ink}"/><path d="M${-w * 0.55} ${y + h * 0.72}Q0 ${y + h * 0.32} ${w * 0.55} ${y + h * 0.72}Q0 ${y + h * 1.12} ${-w * 0.55} ${y + h * 0.72}Z" fill="${C.pink}"/>`;
// A server, an app and a database. All of them stand on 0,0.
const slots = (led) => [-24, -17].map((y, i) => `${box(-14, y, 28, 5, C.ink, 1.4)}<circle cx="-10.4" cy="${y + 2.5}" r="1.3" fill="${led}"/><circle cx="-6.6" cy="${y + 2.5}" r="1.3" fill="${i ? led : C.orange}"/>`).join("");
const server = (sad) => `${legs}${sad ? "" : arm(-1, 16, -28, C.paper) + arm(1, 16, -28, C.paper)}${box(-19, -58, 38, 50, sad ? "#c9badf" : C.paper, 6)}${slots(sad ? C.grey : C.lime)}`;
const guests = [
  [81, 0.5, `${legs}${arm(-1, 15, -26, C.orange)}${arm(1, 15, -26, C.orange)}${box(-18, -44, 36, 36, C.orange, 9)}
    <path d="M-11.4 -28.6Q-7.4 -34.6 -3.4 -28.6M3.4 -28.6Q7.4 -34.6 11.4 -28.6" fill="none" stroke="${C.ink}" stroke-width="2.4" stroke-linecap="round"/>${laugh(-24, 7.4, 9)}${hat(0, -42.6, -8, C.yellow, C.pink)}`],
  [37, 0, `${server(false)}${eyes(7.6, -46, 5.8, -0.6)}${laugh(-37.6, 6.6, 8.6)}${hat(2, -57, 7)}`],
  [124, 0, `${legs}${arm(-1, 15, -26, C.lime)}${arm(1, 15, -26, C.lime)}<path d="M-18 -42V-13A18 6 0 0 0 18 -13V-42Z" fill="${C.lime}"/><path d="M-18 -17.6A18 6 0 0 0 18 -17.6" fill="none" stroke="#8ccf12" stroke-width="2"/><ellipse cy="-42" rx="18" ry="6" fill="#efff9e"/>
    ${eyes(7, -29.6, 5.2, 0.6)}<path d="M-5 -21.6Q0 -16.4 5 -21.6" fill="none" stroke="${C.ink}" stroke-width="2.2" stroke-linecap="round"/>${hat(0, -42, 5, C.pink, C.yellow)}`],
];
const balloon = (x, y, fill) => `<g class="balloon"><path d="M${x} ${y + 13}Q${x + 4} ${y + 24} ${x} ${y + 34}T${x + 1} ${y + 54}" fill="none" stroke="${C.paper}" stroke-width="1"/><path d="M${x} ${y + 12}L${x - 2.8} ${y + 16}H${x + 2.8}Z" fill="${fill}"/><ellipse cx="${x}" cy="${y}" rx="10.6" ry="12.8" fill="${fill}"/><ellipse cx="${x - 4}" cy="${y - 5}" rx="1.9" ry="3.2" fill="${C.paper}" transform="rotate(24 ${x - 4} ${y - 5})"/></g>`;
const cannon = (side) => `<g transform="translate(${side < 0 ? 7 : 153} 85) scale(${-side} 1) rotate(20)"><g class="cannon"><path d="M-5.4 0L-9 -23H9L5.4 0Z" fill="${C.yellow}"/><path d="M-6.3 -6L-7.4 -13H7.4L6.3 -6Z" fill="${C.pink}"/><ellipse cy="-23" rx="9" ry="2.6" fill="${C.ink}"/><circle cy="0" r="6" fill="${C.ink}"/></g></g>`;
const ball = (id, light, dark, line) => `<path d="M${BALL[0]} -16V${BALL[1] - BALL[2]}" stroke="${C.ink}" stroke-width="1.6"/><clipPath id="${id}"><circle cx="${BALL[0]}" cy="${BALL[1]}" r="${BALL[2]}"/></clipPath>
  <g clip-path="url(#${id})">${box(BALL[0] - 14, BALL[1] - 14, 28, 28, light, 0)}<path class="dark" fill="${dark}"/><path d="${[-8.2, -2.8, 2.8, 8.2].map((d) => `M${BALL[0] - 14} ${BALL[1] + d}h28`).join("")}" stroke="${line}" stroke-width="1.1"/><path class="lines" fill="none" stroke="${line}" stroke-width="1.1"/></g>${box(BALL[0] - 3, BALL[1] - BALL[2] - 2.6, 6, 3.6, C.ink, 1)}`;
// Meridians slide round as it turns: the ball is really turning, not just blinking.
const turned = (spin) => { const [x, y, r] = BALL; let lines = "", dark = "";
  for (let i = 0; i < 8; i++) {
    const a = ((spin + i / 8) % 1) * Math.PI, b = a + Math.PI / 8, p = -Math.cos(a) * r, q = -Math.cos(Math.min(Math.PI, b)) * r, arc = (v, up) => `A${n(Math.max(0.01, Math.abs(v)))} ${r} 0 0 ${(v > 0) === up ? 0 : 1} ${x} ${up ? y - r : y + r}`;
    lines += `M${x} ${y - r}${arc(p, false)}`; if (i % 2) dark += `M${x} ${y - r}${arc(p, false)}${arc(q, true)}Z`;
  } return [lines, dark]; };
const FLOORS = [FLOOR, 80.5, 92.5], edge = (i, y) => 80 + (i - 4) * (22 + (y - FLOOR) * 0.5);
const tiles = Array.from({ length: 16 }, (_, k) => { const i = k % 8, r = k >> 3, a = FLOORS[r], b = FLOORS[r + 1]; return `<path class="tile" d="M${n(edge(i, a))} ${a}H${n(edge(i + 1, a))}L${n(edge(i + 1, b))} ${b}H${n(edge(i, b))}Z"/>`; }).join("");
const spread = (name, x, y, size) => { const w = [...name].map((l) => ({ M: 0.93, J: 0.63, L: 0.62, E: 0.65, F: 0.62, P: 0.68, B: 0.71, S: 0.69, T: 0.68, Y: 0.74, O: 0.8, N: 0.77, V: 0.76, C: 0.76, D: 0.75, U: 0.75, A: 0.77, G: 0.79, R: 0.7 }[l] ?? 0.76) * size); let left = x - w.reduce((a, b) => a + b, 0) / 2; return [...name].map((l, i) => [l, (left += w[i]) - w[i] / 2, y]); };
const frame = (paper) => `${box(-8, TOP, 176, 148, paper, 5)}`;

// Dry, round and mostly air: loops of twig around a centre at 0,0.
const weed = (r) => {
  const loop = (i, off, long, thin) => `<ellipse cx="${n(r * off)}" rx="${n(r * long)}" ry="${n(r * thin)}" transform="rotate(${(i * 137.5) % 360})"/>`, many = (count, make) => Array.from({ length: count }, (_, i) => make(i)).join("");
  const back = many(7, (i) => loop(i, 0.2, 0.76, 0.5 + 0.06 * (i % 3))), mid = many(7, (i) => loop(i + 3, 0.3, 0.64, 0.34 + 0.07 * (i % 4))), front = many(6, (i) => loop(i + 11, 0.12, 0.8, 0.22 + 0.1 * (i % 3)));
  const twigs = many(11, (i) => { const a = (i * TAU) / 11 + 0.3 * (i % 2), p = (k, d) => `${n(r * k * Math.cos(a + d))} ${n(r * k * Math.sin(a + d))}`; return `M${p(0.84, -0.3)}Q${p(1, -0.12)} ${p(1.06 + 0.07 * (i % 3), 0.1)}`; });
  const s = Math.max(1, r * 0.062);
  return `<circle r="${n(r * 0.72)}" fill="#5e3517"/><g fill="none" stroke-linecap="round"><g stroke="#93592a" stroke-width="${n(s * 1.3)}">${back}</g><g stroke="#c4823f" stroke-width="${n(s * 1.1)}">${mid}<path d="${twigs}"/></g><g stroke="#edbd78" stroke-width="${n(s)}">${front}</g></g>`; };
const flat = (x, y, fill, dark, side) => `<g transform="translate(${x} ${y}) scale(${side} 1)"><path d="M13.6 0.6C18 -3 21 3.6 25 1.4S31 3 34 1.6" fill="none" stroke="${C.grey}" stroke-width="1.1" stroke-linecap="round"/>
  <path d="M-12.4 3.4C-15 -4.6 -9 -11 -2.6 -9.8C1.8 -9 4.8 -5.4 8.4 -2.6C9.8 -1.6 11 -1.4 13.4 -2.4L14.6 3.2C12 2.2 10.8 2.4 9 3.4C4 5.4 -11 5.6 -12.4 3.4Z" fill="${fill}"/>
  <path d="M8.8 -1.8Q4.6 -1.6 1.6 -4M9 0.4Q4 1 0 -0.6M8.6 2.4Q5 3.2 2 2.6M-10.6 -1.6Q-10 -5.4 -6.6 -6.8" fill="none" stroke="${dark}" stroke-width="1.2" stroke-linecap="round"/></g>`;
const LITTER = [[12, 80, 20, 0], [27, 89, -30, 1], [43, 90, 60, 2], [70, 90, 10, 4], [94, 79, -20, 1], [111, 90, 40, 0], [148, 88, -14, 2], [155, 77, 34, 4]];

export default {
  draw: (data) => `
    <clipPath id="room-14bt"><rect x="${ROOM[0]}" y="${ROOM[1]}" width="${ROOM[2]}" height="${ROOM[3]}" rx="3"/></clipPath>
    <g class="cal">
      <g class="after" opacity="0">${frame(PAGE)}
        ${spread(NAMES[data.month % 12], 80, -22, 27).map(([l, x, y]) => display(n(x), y, 27, l, "#a593cc", 'text-anchor="middle"')).join("")}
        <g clip-path="url(#room-14bt)">${box(...ROOM, DUSK, 0)}${box(ROOM[0], FLOOR, ROOM[2], 24, GLOOM, 0)}
          <g class="still">${ball("ball2-14bt", "#8d7bb5", "#6f5c9c", DUSK)}</g>
          ${LITTER.map(([x, y, turn, c]) => `<rect x="${x - 2}" y="${y - 1.2}" width="4" height="2.4" fill="${CONFETTI[c]}" transform="rotate(${turn} ${x} ${y})"/>`).join("")}
          ${flat(20, 83, "#c93a7c", "#8d1f56", 1)}${flat(66, 79, "#2d8a80", "#1a5c5c", -1)}
          <g class="roll"><g class="hop"><g class="spin">${weed(19)}</g></g></g>
          <g transform="translate(130 ${FEET})"><g class="left">${server(true)}
            <g class="gaze">${eyes(7.6, -44, 6, 1)}</g><g class="lids">${[-7.6, 7.6].map((x) => `<path d="M${x - 6.6} -44.6A6.6 6.6 0 0 1 ${x + 6.6} -44.6Z" fill="#a895c8"/><path d="M${x - 5.8} -44.6H${x + 5.8}" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/>`).join("")}</g>
            <g class="shut" opacity="0">${[-7.6, 7.6].map((x) => `<circle cx="${x}" cy="-44" r="6.7" fill="#a895c8"/><path d="M${x - 5.6} -41.6Q${x} -39 ${x + 5.6} -41.6" fill="none" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/>`).join("")}</g>
            <path d="M-4.6 -33.4Q0 -35.8 4.6 -33.4" fill="none" stroke="${C.ink}" stroke-width="2.2" stroke-linecap="round"/>${hat(8, -56, 24)}</g></g>
          <g class="roll"><g class="hop"><g class="spin">${weed(8.5)}</g></g></g>
          <g class="last"><rect x="-2.6" y="-1.6" width="5.2" height="3.2" fill="${C.lime}"/></g>
        </g></g>
      <g class="before">${frame(C.yellow)}
        ${spread(NAMES[data.month - 1], 80, -22, 27).map(([l, x, y]) => `<g class="letter">${display(n(x), y, 27, l, C.ink, 'text-anchor="middle"')}</g>`).join("")}
        <g clip-path="url(#room-14bt)">${box(...ROOM, WALL, 0)}
          <g class="beams" fill="${BEAM}">${Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * TAU, b = a + TAU / 18; return `<path d="M${BALL[0]} ${BALL[1]}L${n(BALL[0] + 190 * Math.cos(a))} ${n(BALL[1] + 190 * Math.sin(a))}L${n(BALL[0] + 190 * Math.cos(b))} ${n(BALL[1] + 190 * Math.sin(b))}Z"/>`; }).join("")}</g>
          ${tiles}${balloon(9, 14, C.teal)}${balloon(25, 4, C.lime)}${balloon(151, 14, C.orange)}${balloon(135, 4, C.yellow)}
          <g class="disco">${ball("ball1-14bt", C.paper, "#b9a9e8", "#6d4fc0")}</g></g>
        <g class="confetti">${CONFETTI.map((c) => `<path fill="${c}"/>`).join("")}</g>
        ${guests.map(([x, , body]) => `<g transform="translate(${x} ${FEET}) scale(0.92)"><g class="guest">${body}</g></g>`).join("")}
        <g clip-path="url(#room-14bt)">${cannon(-1)}${cannon(1)}</g>
        <g class="nearer">${CONFETTI.map((c) => `<path fill="${c}"/>`).join("")}</g>
      </g>
      <g class="back" opacity="0">${box(-8, TOP - 60, 176, 60, C.paper, 5)}</g>
      ${box(-8, TOP - 3, 176, 7, C.ink, 3.5)}${Array.from({ length: 9 }, (_, i) => box(6 + i * 18.5 - 2, TOP - 7, 4, 13, C.grey, 2)).join("")}
    </g>`,

  play(tl, $) {
    const one = (s) => $(s)[0], [cal] = $(".cal"), [before] = $(".before"), [back] = $(".back"), clock = { t: 0 };
    const start = (els, vars) => tl.set(els, { ...vars, immediateRender: true }, 0);
    start(cal, at(80, TOP)); start(before, at(80, TOP)); start(back, { ...at(80, TOP), scaleY: 0 });
    tl.fromTo(cal, { y: -200, rotation: -4 }, { y: 0, rotation: 0, duration: 0.55, ease: "back.out(1.05)" }, 0);
    tl.set(one(".after"), { opacity: 1 }, 0.7);

    // Everybody on the beat. Position, squash, lights and confetti are all functions of the clock.
    const guestsEl = $(".guest"), arms = $(".arm"), letters = $(".letter"), balloons = $(".balloon"), tilesEl = $(".tile"), [beams] = $(".beams"), papers = [...one(".confetti").children, ...one(".nearer").children], cannons = $(".cannon");
    const shots = [0.72, 1.36, 2], hop = (b) => Math.abs(Math.sin(Math.PI * b));
    const party = () => {
      const t = clock.t, b = Math.max(0, t - 0.3) / BEAT, keen = clamp((t - 0.3) / 0.2);
      guestsEl.forEach((g, i) => { const h = hop(b / 2 + guests[i][1]) * keen, low = (1 - h) ** 4 * keen, tilt = Math.sin((Math.PI * b) / 2 + i * 2) * 5 * keen; g.setAttribute("transform", `translate(0 ${n(-h * (i === 1 ? 10 : 12))}) rotate(${n(tilt)}) scale(${n(1 + low * 0.1)} ${n(1 - low * 0.13)})`); });
      arms.forEach((a, i) => { const side = i % 2 ? 1 : -1, x = side * (i >> 1 === 1 ? 16 : 15), y = i >> 1 === 1 ? -28 : -26; a.setAttribute("transform", `rotate(${n(side * (6 + 26 * Math.sin(Math.PI * b + i)) * keen)} ${x} ${y})`); });
      letters.forEach((l, i) => l.setAttribute("transform", `translate(0 ${n(1.2 - 3.4 * hop(b / 2 + i / 3) * keen)})`));
      balloons.forEach((l, i) => l.setAttribute("transform", `translate(${n(1.5 * Math.sin(t * 3 + i))} ${n(-2.4 * Math.sin(t * 5 + i * 1.7))})`));
      tilesEl.forEach((l, i) => { const on = (i + (i >> 3) + Math.floor(b)) % 2; l.setAttribute("fill", on ? [C.yellow, C.orange, C.lime, C.teal][(i * 3 + Math.floor(b / 2)) % 4] : TILE); });
      beams.setAttribute("transform", `rotate(${n(t * 34)} ${BALL[0]} ${BALL[1]})`);
      const [lines, dark] = turned(t * 0.5); one(".disco .lines").setAttribute("d", lines); one(".disco .dark").setAttribute("d", dark);
      cannons.forEach((c) => { const k = shots.reduce((m, s) => { const v = t - s; return v < -0.12 || v > 0.3 ? m : v < 0 ? 0.12 * (1 + v / 0.12) : -0.26 * Math.exp(-v * 14) * Math.cos(v * 24); }, 0); c.setAttribute("transform", `scale(${n(1 + k * 0.6)} ${n(1 - k)})`); });
      const d = papers.map(() => "");
      shots.forEach((t0, shot) => { const s = t - t0; if (s <= 0) return; for (let i = 0; i < 44; i++) {
        const side = i % 2 ? 1 : -1, r1 = ((i * 61 + shot * 17) % 44) / 44, r2 = ((i * 29 + shot * 11) % 44) / 44, a = ((38 + r1 * 44) * Math.PI) / 180, v = 150 + r2 * 260, drag = 3.1, go = (1 - Math.exp(-drag * s)) / drag;
        const x = (side < 0 ? 14 : 146) - side * Math.cos(a) * v * go + Math.sin(s * 6 + i) * 2.5 * clamp(s * 2), y = 70 - Math.sin(a) * v * go + 26 * s * s + 8 * s; if (y > 94) continue;
        const w = 2.3 + r1, h = (1.2 + r2 * 0.7) * Math.cos(s * (9 + 6 * r1) + i), q = s * (4 * r2 - 2) * 2 + i, c = Math.cos(q), z = Math.sin(q), k = clamp(s / 0.06);
        const pt = (u, m) => `${n(x + (u * w * c - m * h * z) * k)} ${n(y + (u * w * z + m * h * c) * k)}`;
        d[(i % 5) + (i % 7 ? 0 : 5)] += `M${pt(-1, -1)}L${pt(1, -1)}L${pt(1, 1)}L${pt(-1, 1)}Z`;
      } });
      d.forEach((p, i) => papers[i].setAttribute("d", p || "M0 0"));
    };
    party();
    tl.to(clock, { t: 2.9, duration: 2.9, ease: "none", onUpdate: party }, 0);
    const [l2, d2] = turned(0.06); one(".still .lines").setAttribute("d", l2); one(".still .dark").setAttribute("d", d2);

    // The page goes up and over.
    tl.to(before, { scaleY: 1.015, duration: 0.1, ease: "sine.out" }, FLIP - 0.1).to(before, { scaleY: 0, skewX: -7, duration: 0.26, ease: "power2.in" }, FLIP).set(before, { opacity: 0 }, FLIP + 0.26);
    tl.set(back, { opacity: 1 }, FLIP + 0.26).to(back, { scaleY: 1, duration: 0.16, ease: "power2.out" }, FLIP + 0.26).to(back, { scaleY: 0, duration: 0.14, ease: "none" }, FLIP + 0.42).set(back, { opacity: 0 }, FLIP + 0.56);
    tl.to(cal, { rotation: 1.1, duration: 0.1, ease: "power2.out" }, FLIP + 0.26).to(cal, { rotation: 0, duration: 0.5, ease: "elastic.out(1, 0.45)" }, FLIP + 0.36);

    // One last bit of confetti comes down.
    const last = one(".last"), drift = { v: 0 }, REST = [82, 90];
    const settle = () => { const v = drift.v, w = 1 - v; last.setAttribute("transform", `translate(${n(REST[0] + 15 * Math.sin(v * 9.4) * w ** 0.6)} ${n(4 + (REST[1] - 4) * v - 3 * Math.abs(Math.cos(v * 9.4)) * w)}) rotate(${n(-34 * Math.cos(v * 9.4) * w ** 0.5 + 12 * v)})`); };
    settle();
    tl.to(drift, { v: 1, duration: 1.15, ease: "none", onUpdate: settle }, FLIP + 0.1);

    // The big one goes straight through. The little one is trying to keep up.
    const rolls = $(".roll"), hops = $(".hop"), spins = $(".spin"), wind = { t: 0 };
    const bounce = (p, count, high) => { const k = p * count, i = Math.floor(k); return -4 * high * (k - i) * (1 - k + i) * (i % 2 ? 0.55 : 1); };
    const blow = () => { const t = wind.t;
      const go = (i, x, y, r, sq) => { rolls[i].setAttribute("transform", `translate(${n(x)} ${n(FEET + 3 - r)})`); hops[i].setAttribute("transform", `translate(0 ${n(y + r * (1 - sq))}) scale(${n(2 - sq)} ${n(sq)})`); spins[i].setAttribute("transform", `rotate(${n(((x / r) * 360) / TAU)})`); };
      const p = clamp((t - 2.78) / 1.32), y = bounce(p, 4, 17); go(0, -30 + 218 * p, y, 19, 1 - 0.1 * clamp(1 + y / 3));
      const q = clamp((t - 3.56) / 0.82), slow = 1 - (1 - q) ** 1.6, y2 = q < 1 ? bounce(q, 5, 11 * (1 - q * 0.75)) : 0, tail = clamp((t - 4.38) / 0.36); go(1, -18 + 115 * slow - 7 * Math.sin((tail * Math.PI) / 2), y2, 8.5, 1 - (q > 0 && q < 1 ? 0.12 * clamp(1 + y2 / 2) : 0));
    };
    blow();
    tl.to(wind, { t: 4.8, duration: 4.8, ease: "none", onUpdate: blow }, 0);

    // The last guest watches both of them go by.
    const gaze = $(".gaze .pupil"), left = one(".left"), look = (x, y, t, d = 0.16) => tl.to(gaze, { x, y, duration: d, ease: "power2.out" }, t);
    start(gaze, { x: -2.6, y: 0.6 }); start(left, { transformOrigin: "50% 100%" });
    look(0, 1.6, 3.3, 0.34); look(2.7, 0.6, 3.64, 0.22); look(-2.8, 1.4, 3.98); look(-2.4, 2.4, 4.34);
    tl.to(left, { rotation: 2.5, duration: 0.14, ease: "power2.out" }, 3.5).to(left, { rotation: 0, duration: 0.4, ease: "back.out(2)" }, 3.66);
    tl.to(left, { scaleY: 0.965, duration: 0.3, ease: "sine.inOut", yoyo: true, repeat: 1 }, 4.2);
    [2.86, 4.56].forEach((t) => tl.set(one(".shut"), { opacity: 1 }, t).set(one(".shut"), { opacity: 0 }, t + 0.11));
  },
};
