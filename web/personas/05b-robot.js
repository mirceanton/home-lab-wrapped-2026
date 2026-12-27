import { C, box, display, mono } from "./kit.js";

// The robot merges like mad. The human in the loop is resting their eyes.
// smoothOrigin off: the pivot is the pivot, whatever order the frames are drawn in.
const at = (x, y) => ({ svgOrigin: `${x} ${y}`, smoothOrigin: false });
const SKIN = "#b06a3f", SKIN2 = "#8f5230", PALE = "#cbbfe0", WOOD = "#c05a12";
const APPS = ["cilium", "plex", "loki", "flux", "envoy", "redis", "n8n", "minio", "sonarr", "traefik", "immich", "grafana", "velero", "radarr", "coredns", "harbor", "gitea", "vault", "hubble", "ntfy", "zigbee", "frigate", "ollama", "k8s"];
const ROW = 9.2, ROWS = 6, TOP = -9.5;

const monitor = `<g class="monitor">
    <path d="M16 44 H34 L37 68 H13 Z" fill="${C.grey}"/>${box(4, 65, 42, 4, PALE, 2)}
    ${box(-11, -26, 73, 76, C.paper, 5)}${box(-7, -22, 65, 68, C.ink, 2)}
    <clipPath id="log05b"><rect x="-7" y="-12" width="65" height="58"/></clipPath>
    <g clip-path="url(#log05b)"><g class="log">${APPS.map((a, i) => `<g class="line"><path d="M-2.6 ${TOP + i * ROW + 3.4} l1.9 2.1 l3.4 -4.2" stroke="${C.lime}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>${mono(6, TOP + i * ROW + 5.6, 6.6, `bump ${a}`, C.paper)}</g>`).join("")}</g></g>
    <path d="M-7 -12 V-20 A2 2 0 0 1 -5 -22 H56 A2 2 0 0 1 58 -20 V-12 Z" fill="${C.pink}"/>${mono(-3.4, -14.7, 6.4, "renovate[bot]", C.paper)}
  </g>`;

const robot = `<g class="robot"><g class="torso">
    ${box(76, 28, 14, 12, C.grey, 2)}
    <path d="M62 44 A9 9 0 0 1 71 35 H95 A9 9 0 0 1 104 44 L101 80 H65 Z" fill="${C.yellow}"/>${box(72, 43, 22, 13, C.ink, 3)}
    ${[0, 1, 2].map((i) => `<circle class="blip" cx="${77 + i * 6}" cy="49.5" r="1.9" fill="${[C.lime, C.pink, C.lime][i]}"/>`).join("")}</g>
  <g class="skull">
    ${box(81.6, -18, 2.8, 12, C.grey, 1.2)}<g class="bulb"><circle cx="83" cy="-20" r="4.4" fill="${C.pink}"/></g>
    ${box(57, 6, 8, 14, C.grey, 3)}${box(101, 6, 8, 14, C.grey, 3)}
    ${box(61, -7, 44, 38, C.yellow, 9)}${box(65.5, -1, 35, 24, C.ink, 6)}
    <g class="eyes">${box(70.5, 4, 8, 10, C.lime, 3)}${box(85, 4, 8, 10, C.lime, 3)}</g>
    <path d="M75 17.6 Q82 21.4 89 17.6" stroke="${C.lime}" stroke-width="1.8" stroke-linecap="round" fill="none"/>
  </g></g>`;

const chair = `<g><path d="M139 77 V89 M124 93 L139 87 L156 93" stroke="${C.ink}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="124" cy="94" r="2.8" fill="${C.ink}"/><circle cx="139" cy="94" r="2.8" fill="${C.ink}"/><circle cx="156" cy="94" r="2.8" fill="${C.ink}"/>
    <path d="M150 76 H160 C165 76 166 70 166 66" stroke="${C.ink}" stroke-width="4.4" stroke-linecap="round" fill="none"/>${box(160, 30, 9, 40, C.teal, 4.5)}${box(122, 72, 40, 7, C.teal, 3.5)}</g>`;

const human = `<g class="human">
    <path d="M147 67 L121 67 L119 88" stroke="${C.deep}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M111 93.6 C111 89 115 88 119 88 H125 V94 H111.6 Z" fill="${C.paper}"/>
    <g class="back">
      <path d="M149 63 L150 46" stroke="${C.orange}" stroke-width="21" stroke-linecap="round"/>
      <g transform="translate(1 6.5)"><g class="nod">
        <path d="M143 26 H155 V32 A6 6 0 0 1 143 32 Z" fill="${SKIN2}"/>
        <circle cx="159" cy="8" r="7" fill="${C.ink}"/>
        <circle cx="146" cy="17" r="14.5" fill="${SKIN}"/>
        <path d="M133 18 C127.4 20 126.8 24.6 132.4 25 Z" fill="${SKIN}"/>
        <path d="M133 9.6 C133 -1 146 -2.6 153 1.4 C162 6 163 18 158.4 27 L152.6 24 C154.4 18 152 13 147 11.4 C142 9.8 137.6 8.4 133 9.6 Z" fill="${C.ink}"/>
        <circle cx="152.6" cy="20" r="3.2" fill="${SKIN}"/>
        <g class="shut"><path d="M133.4 17.2 Q135.6 19.6 137.8 17.2 M141.4 17.2 Q144 19.8 146.6 17.2" stroke="${C.ink}" stroke-width="1.7" stroke-linecap="round" fill="none"/></g>
        <g class="open"><circle cx="135.4" cy="16.6" r="3" fill="${C.paper}"/><circle cx="143.6" cy="16.6" r="3.6" fill="${C.paper}"/><circle cx="135" cy="16.8" r="1.3" fill="${C.ink}"/><circle cx="143" cy="16.8" r="1.4" fill="${C.ink}"/></g>
        <g class="mouth"><ellipse cx="137.6" cy="26" rx="2.4" ry="2.8" fill="${C.ink}"/></g>
      </g></g>
      <path d="M150 45 L146 60 L130 60" stroke="#e0620c" stroke-width="8.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="127" cy="60" r="4.6" fill="${SKIN}"/>
    </g>
  </g>`;

// Every snooze lets out a few Zs: start, x, y, size, and when it gets cut short.
const ZS = [
  { t: 0.95, x: 126, y: -4, s: 11, end: 1.62 }, { t: 1.25, x: 137, y: -20, s: 15, end: 1.62 },
  { t: 2.3, x: 124, y: -4, s: 11, end: 3.02 }, { t: 2.6, x: 135, y: -20, s: 15, end: 3.02 },
  { t: 3.62, x: 122, y: -4, s: 11 }, { t: 3.86, x: 132, y: -19, s: 16 }, { t: 4.1, x: 147, y: -35, s: 22 },
];

export default {
  draw: () => `
    <g class="floor">${box(-20, 95, 200, 5, C.ink, 0)}</g>
    <g class="left">${robot}
      ${box(-20, 72, 124, 23, "#8f3f0a", 0)}${box(66, 78, 32, 12, WOOD, 2)}${box(77, 80.6, 10, 2.4, C.yellow, 1.2)}${box(-20, 68, 130, 6, WOOD, 2)}
      ${monitor}
      <g class="keyboard">${box(62, 63, 42, 5.6, PALE, 2)}${[0, 1, 2, 3, 4, 5].map((i) => `<g class="key">${box(64.4 + i * 6.4, 60.8, 5, 4, C.paper, 1)}</g>`).join("")}</g>
      <path class="arm" stroke="${C.grey}" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path class="arm" stroke="${C.grey}" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <circle class="fist" r="5" fill="${C.orange}"/><circle class="fist" r="5" fill="${C.orange}"/>
      <path class="ticks" stroke="${C.lime}" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    </g>
    <g class="right">${chair}${human}</g>
    ${ZS.map((z) => `<g class="z">${display(z.x, z.y, z.s, "Z", C.lime)}</g>`).join("")}`,

  play(tl, $) {
    const one = (s) => $(s)[0];
    const start = (els, vars) => tl.fromTo(els, vars, { ...vars, duration: 0.01 }, 0);
    const clamp = (v) => Math.min(1, Math.max(0, v));
    const neck = at(149, 36), hip = at(149, 68);

    tl.from(one(".floor"), { x: -210, duration: 0.4, ease: "power3.out" }, 0);
    tl.from(one(".left"), { x: -150, duration: 0.6, ease: "power3.out" }, 0);
    tl.from(one(".right"), { x: 90, duration: 0.6, ease: "power3.out" }, 0.08);
    start([one(".open")], { opacity: 0 });
    start(one(".mouth"), { scale: 0.5, ...at(137.6, 26) });

    // The robot: hands, keys, log and jitters are all a function of time.
    const clock = { t: 0 };
    const work = () => {
      const t = clock.t, busy = clamp((t - 0.5) / 0.5), calm = 1 - busy;
      const beat = t * 9; // key strokes per second and hand
      const lift = (p) => Math.abs(Math.sin(Math.PI * (beat + p))) * 13 * busy + 3 * calm;
      const hands = [0, 0.5].map((p, i) => {
        const n = Math.floor(beat + p), reach = [0, 5, 2, 7, 3][(n * 2 + i) % 5] * busy;
        return { x: i ? 97 - reach : 69 + reach, y: 57.5 - lift(p), hit: lift(p) < 4.5 && busy > 0.3 };
      });
      hands.forEach((h, i) => {
        const sx = i ? 101 : 65, ex = i ? 110 : 56;
        $(".arm")[i].setAttribute("d", `M${sx} 43 L${ex} ${(54 - (57.5 - h.y) * 0.35).toFixed(2)} L${h.x.toFixed(2)} ${h.y.toFixed(2)}`);
        $(".fist")[i].setAttribute("cx", h.x.toFixed(2)); $(".fist")[i].setAttribute("cy", h.y.toFixed(2));
      });
      $(".key").forEach((k, i) => k.setAttribute("transform", `translate(0 ${hands.some((h) => h.hit && Math.abs(h.x - 66.9 - i * 6.4) < 4) ? 1.8 : 0})`));
      const ticks = hands.filter((h) => h.hit).map((h) => { const s = h.x < 83 ? -1 : 1; return `M${h.x + s * 7} ${h.y - 2} l${s * 4} -3 M${h.x + s * 4} ${h.y - 7} l${s * 2} -4`; }).join("");
      one(".ticks").setAttribute("d", ticks || "M-90 0");
      // One merged pull request after another, quicker and quicker.
      const done = busy ? 0.8 + (t - 0.7) * 3.2 + 0.41 * (t - 0.7) ** 2 : 0, whole = Math.floor(Math.max(0, done));
      $(".line").forEach((l, i) => { const v = clamp((done - i) * 2.2); l.setAttribute("transform", `translate(${((1 - v) ** 2 * -70).toFixed(2)} 0)`); });
      const over = Math.max(0, whole - ROWS) + (whole >= ROWS ? 1 - (1 - clamp((done - whole) * 2.2)) ** 2 : 0);
      one(".log").setAttribute("transform", `translate(0 ${(-over * ROW).toFixed(2)})`);
    };
    work();
    tl.to(clock, { t: 4.8, duration: 4.8, ease: "none", onUpdate: work }, 0);
    tl.fromTo(one(".torso"), { y: 0 }, { y: 1.4, duration: 0.055, yoyo: true, repeat: 67, ease: "sine.inOut" }, 0.9);
    tl.fromTo(one(".skull"), { rotation: -5, ...at(83, 32) }, { rotation: -2, duration: 0.11, yoyo: true, repeat: 33, ease: "sine.inOut" }, 0.9);
    tl.fromTo(one(".bulb"), { scale: 1, ...at(83, -20) }, { scale: 1.25, duration: 0.22, yoyo: true, repeat: 16, ease: "sine.inOut" }, 0.9);
    // Eyes on the screen, one sideways look at the human, back to work.
    start(one(".eyes"), { x: -2.6 });
    tl.to(one(".eyes"), { x: 4.4, duration: 0.14, ease: "power2.out" }, 3.18).to(one(".eyes"), { scaleY: 0.35, duration: 0.1, ...at(80, 10) }, 3.3)
      .to(one(".eyes"), { scaleY: 1, duration: 0.1, ...at(80, 10) }, 3.72).to(one(".eyes"), { x: -2.6, duration: 0.14, ease: "power2.inOut" }, 3.76);

    // Nod, jerk awake, nod again. The third time it sticks.
    const nod = (t, dur, deg) => {
      tl.to(one(".nod"), { rotation: deg * 0.35, duration: dur * 0.4, ease: "sine.inOut", ...neck }, t).to(one(".nod"), { rotation: deg * 0.3, duration: dur * 0.14, ease: "sine.inOut", ...neck }, t + dur * 0.4)
        .to(one(".nod"), { rotation: deg, duration: dur * 0.46, ease: "power2.in", ...neck }, t + dur * 0.54);
      tl.to(one(".back"), { rotation: deg * 0.2, duration: dur, ease: "power1.in", ...hip }, t);
      tl.to(one(".mouth"), { scale: 1.1, duration: dur, ease: "sine.in", ...at(137.6, 26) }, t);
    };
    const jerk = (t) => {
      tl.to(one(".nod"), { rotation: 9, duration: 0.1, ease: "power3.out", ...neck }, t).to(one(".nod"), { rotation: 0, duration: 0.3, ease: "back.out(3)", ...neck }, t + 0.1);
      tl.to(one(".back"), { rotation: 3, duration: 0.1, ease: "power3.out", ...hip }, t).to(one(".back"), { rotation: 0, duration: 0.3, ease: "back.out(2)", ...hip }, t + 0.1);
      tl.to(one(".human"), { y: -2.5, duration: 0.07, yoyo: true, repeat: 1, ease: "sine.out" }, t);
      tl.set(one(".shut"), { opacity: 0 }, t + 0.03).set(one(".open"), { opacity: 1 }, t + 0.03);
      tl.to(one(".mouth"), { scale: 0.5, duration: 0.1, ...at(137.6, 26) }, t);
      tl.set(one(".open"), { opacity: 0 }, t + 0.42).set(one(".shut"), { opacity: 1 }, t + 0.42);
    };
    nod(0.55, 1.05, -30); jerk(1.62); nod(2.06, 0.95, -36); jerk(3.02); nod(3.46, 0.62, -38);
    tl.to(one(".nod"), { rotation: -35, duration: 0.36, yoyo: true, repeat: 1, ease: "sine.inOut", ...neck }, 4.08);

    ZS.forEach((z, i) => {
      const el = $(".z")[i], c = at(z.x + z.s * 0.33, z.y - z.s * 0.36);
      start(el, { scale: 0, rotation: -14, ...c });
      tl.to(el, { scale: 1, rotation: 8, duration: 0.34, ease: "back.out(2.2)", ...c }, z.t);
      tl.to(el, { y: -4, duration: (z.end ?? 4.8) - z.t, ease: "sine.out" }, z.t);
      if (z.end) tl.to(el, { scale: 0, duration: 0.09, ease: "power2.in", ...c }, z.end);
      else tl.to(el, { rotation: -4, duration: 4.8 - z.t - 0.34, ease: "sine.inOut", ...c }, z.t + 0.34);
    });
  },
};
