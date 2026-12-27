import { C, box, display, mono } from "./kit.js";

// The counter does its job, and it is the counter that breaks down first.
const TOP = 6, H = 46; // the digit window
const pivot = (x, y) => `data-svg-origin="${x} ${y}"`; // GSAP reads the origin to scale and turn around from here
const digits = (streak) => String(Math.max(0, Math.round(streak))).padStart(3, "0").split("").map(Number);
const steps = (d, i) => d + 10 * i; // how many digits roll past: more to the right, like the real thing
const PIPE = [34, 126];
// pipe, drift, height, size
const PUFFS = [[0, -13, 24, 8], [1, 12, 24, 9], [0, 12, 27, 10], [1, -9, 27, 8], [0, -4, 25, 11], [1, 3, 25, 11], [0, 7, 14, 9], [1, -4, 14, 9], [0, -3, 5, 7], [1, 3, 5, 7]];

const bolt = (x, y) => `<circle cx="${x}" cy="${y}" r="3.4" fill="#c99a12"/><rect x="${x - 2.2}" y="${y - 0.6}" width="4.4" height="1.2" fill="${C.ink}" transform="rotate(35 ${x} ${y})"/>`;

export default {
  draw: ({ streak }) => {
    const ds = digits(streak), gap = 3.5, w = (124 - gap * (ds.length - 1)) / ds.length, size = Math.min(42, w * 1.2);
    const drum = (d, i) => {
      const x = 18 + i * (w + gap);
      return `<clipPath id="c07b-${i}"><rect x="${x}" y="${TOP}" width="${w}" height="${H}" rx="3"/></clipPath>
        <g clip-path="url(#c07b-${i})">${box(x, TOP, w, H, C.paper, 0)}
          <g class="strip">${Array.from({ length: steps(d, i) + 3 }, (_, k) => `${display(x + w / 2, TOP + H / 2 + size * 0.362 + (k - 1) * H, size, (k + 9) % 10, i === ds.length - 1 ? C.pink : C.ink, 'text-anchor="middle"')}${box(x, TOP + k * H - 0.6, w, 1.2, "#d9c8ee", 0)}`).join("")}</g>
          ${box(x, TOP, w, 6, "#cdbbe6", 0)}${box(x, TOP + H - 6, w, 6, "#cdbbe6", 0)}${box(x, TOP, w, 2.5, "#a48cca", 0)}${box(x, TOP + H - 2.5, w, 2.5, "#a48cca", 0)}</g>`;
    };
    return `
    <g class="smoke">${PUFFS.map(([p, , , r], k) => `<circle class="puff" cx="${PIPE[p]}" cy="-22" r="${r}" fill="${k % 4 < 2 ? "#c9b8e6" : C.paper}"/>`).join("")}</g>
    <g class="machine" ${pivot(80, 97)}>
      ${PIPE.map((x) => `${box(x - 6, -18, 12, 16, "#5d4a86", 0)}${box(x - 8, -22, 16, 6, C.grey, 2)}`).join("")}
      <g class="lampbox">${box(70, -9, 20, 6, C.ink, 2)}<path d="M72 -8V-12A8 8 0 0 1 88 -12V-8Z" fill="#8e1c55"/><path class="lamp" d="M72 -8V-12A8 8 0 0 1 88 -12V-8Z" fill="${C.pink}"/></g>
      ${box(14, 86, 24, 11, C.ink, 3)}${box(122, 86, 24, 11, C.ink, 3)}
      ${box(0, -5, 160, 96, "#c99a12", 12)}${box(0, -5, 160, 91, C.yellow, 12)}
      ${box(12, 0, 136, 58, C.ink, 7)}
      ${ds.map(drum).join("")}
      ${box(14, 64, 132, 16, C.ink, 4)}${mono(80, 74.9, 8.4, "days without a day off", C.yellow, 'text-anchor="middle"')}
      ${bolt(6.3, 29)}${bolt(153.7, 29)}${bolt(7.5, 79)}<circle cx="152.5" cy="79" r="2.2" fill="${C.ink}"/><g class="fixed">${bolt(152.5, 79)}</g>
    </g>
    <g class="loose"><g class="spin">${bolt(152.5, 79)}</g></g>`;
  },

  play(tl, $, { streak }) {
    const start = (targets, vars) => tl.set(targets, { ...vars, immediateRender: true }, 0);
    const [machine] = $(".machine"), [lamp] = $(".lamp"), strips = $(".strip"), [loose] = $(".loose"), [spin] = $(".spin");
    const ds = digits(streak);
    start([lamp, loose], { opacity: 0 });
    // Drops in heavy.
    tl.fromTo(machine, { y: -190 }, { y: 0, duration: 0.38, ease: "power2.in" }, 0);
    tl.to(machine, { scaleY: 0.93, scaleX: 1.02, duration: 0.07, ease: "power2.out" }, 0.38);
    tl.to(machine, { scaleY: 1, scaleX: 1, duration: 0.4, ease: "elastic.out(1.1,0.4)" }, 0.45);

    // The roll: each drum is one long strip, the last one passes the most digits, and each stops with a click.
    let end = 0;
    strips.forEach((strip, i) => {
      const n = steps(ds[i], i), t = 0.62 + i * 0.06, dur = 1.25 + i * (0.8 / Math.max(2, ds.length - 1));
      if (!n) return;
      tl.fromTo(strip, { y: 0 }, { y: -(n + 0.14) * H, duration: dur, ease: "sine.inOut" }, t);
      tl.to(strip, { y: -n * H, duration: 0.16, ease: "power2.out" }, t + dur);
      tl.to(machine, { rotation: i % 2 ? 0.5 : -0.5, duration: 0.05, yoyo: true, repeat: 1 }, t + dur);
      end = Math.max(end, t + dur + 0.16);
    });

    // It strains for one more day.
    const units = strips[strips.length - 1], rest = -steps(ds[ds.length - 1], ds.length - 1) * H;
    [end + 0.12, end + 0.72, end + 1.3].forEach((t, k) => {
      tl.to(units, { y: rest - H * (0.2 + k * 0.03), duration: 0.22, ease: "power1.in" }, t);
      tl.to(units, { y: rest, duration: 0.18, ease: "back.out(3)" }, t + 0.24);
    });
    // Shaking: grows, peaks when the bolt goes, dies down to a rattle.
    const quake = [0.4, 0.7, 1, 1.3, 1.6, 1.9, 2.2, 2.4, 2.4, 2, 1.7, 1.4, 1.2, 1, 0.9, 0.8, 0.7, 0.7, 0.6, 0.6, 0.6, 0.6, 0.5, 0.5, 0.5, 0.4, 0.4, 0.4, 0.3, 0.3];
    const from = end + 0.1;
    quake.forEach((q, k) => tl.to(machine, { rotation: (k % 2 ? 1 : -1) * q * 0.8, x: (k % 2 ? -1 : 1) * q * 0.6, duration: 0.06, ease: "sine.inOut" }, from + k * 0.06));
    tl.to(machine, { rotation: 0, x: 0, duration: 0.08, ease: "sine.out" }, from + quake.length * 0.06);
    const pop = from + 0.42;
    tl.set($(".fixed"), { opacity: 0 }, pop);
    tl.set(loose, { opacity: 1 }, pop);
    tl.to(loose, { x: 34, duration: 0.7, ease: "none" }, pop);
    tl.to(loose, { keyframes: [{ y: -34, duration: 0.26, ease: "power2.out" }, { y: -8, duration: 0.44, ease: "power2.in" }] }, pop);
    tl.to(spin, { rotation: 540, duration: 0.7, ease: "none", transformOrigin: "50% 50%" }, pop);
    [0.1, 0.5, 0.9, 1.3, 1.65].forEach((d) => { tl.set(lamp, { opacity: 1 }, from + d); if (d < 1.6) tl.set(lamp, { opacity: 0 }, from + d + 0.22); });

    // Smoke: puffs swell as they rise. The last ones are still hanging there at the end.
    const puffs = $(".puff");
    start(puffs, { scale: 0, transformOrigin: "50% 50%" });
    PUFFS.forEach(([, dx, dy], k) => {
      const t = from + 0.25 + k * 0.13, left = 4.8 - t;
      tl.to(puffs[k], { scale: 1, duration: Math.min(0.7, left), ease: "power2.out", transformOrigin: "50% 50%" }, t);
      tl.to(puffs[k], { y: -dy, x: dx, duration: left, ease: "power1.out" }, t);
    });
  },
};
