import { C, at, box, mono } from "./kit.js";

// Five cables find their port and get a link light. The sixth one is DNS, and there is no port for DNS.
const NAMES = ["web", "db", "nas", "vpn", "git", "dns"];
const COLORS = [C.lime, C.orange, C.yellow, C.teal, C.lime, C.pink];
const X = (i) => 13 + i * 26.8;
const DNS = 5;
const TOP = 60; // top edge of the switch
const SEATED = TOP + 5; // where the tip of a plug rests in a port
const OFF = "#4a2f78";
const FROM = [-34, 24, -18, 22, -16, 6]; // where each cable comes down from, relative to its port

// A plug on a cable: GSAP tweens x, y, r and the stretch s, the plug and the cable follow.
const rig = (plug, cable, start, anchor, size = 1) => {
  const now = { r: 0, s: 1, ...start }, pose = {};
  const place = () => {
    const a = now.r * Math.PI / 180, wide = 2 - now.s;
    plug.setAttribute("transform", `translate(${now.x.toFixed(2)} ${now.y.toFixed(2)}) rotate(${now.r.toFixed(2)}) scale(${(wide * size).toFixed(3)} ${(now.s * size).toFixed(3)})`);
    const up = [Math.sin(a), -Math.cos(a)], px = now.x + up[0] * 31 * size * now.s, py = now.y + up[1] * 31 * size * now.s;
    const reach = Math.max(20, (py + 190) * 0.45);
    cable.setAttribute("d", `M${anchor} -190C${anchor} ${(-190 + reach).toFixed(1)} ${(px + up[0] * reach).toFixed(1)} ${(py + up[1] * reach).toFixed(1)} ${px.toFixed(1)} ${py.toFixed(1)}`);
  };
  for (const key of ["x", "y", "r", "s"]) Object.defineProperty(pose, key, { enumerable: true, get: () => now[key], set: (v) => { now[key] = v; place(); } });
  place();
  return pose;
};

const plug = (color, face = "") => `<g class="plug">${box(-5.5, -33, 11, 16, color, 3)}${box(-10, -21, 20, 21, C.paper, 2.5)}
  ${[-6.6, -3, 0.6, 4.2].map((x) => box(x, -5.5, 2.4, 5.5, C.orange, 0.6)).join("")}${face}</g>`;
const FACE = `<g class="look"><g class="eyes"><circle cx="-4" cy="-14" r="2.1" fill="${C.ink}"/><circle cx="4" cy="-14" r="2.1" fill="${C.ink}"/></g></g>
  <path class="smile" d="M-2.6 -10.2q2.6 2.6 5.2 0" fill="none" stroke="${C.ink}" stroke-width="1.4" stroke-linecap="round"/>
  <path class="frown" opacity="0" d="M-2.6 -8.4q2.6 -2.8 5.2 0" fill="none" stroke="${C.ink}" stroke-width="1.4" stroke-linecap="round"/>
  <g class="brows" opacity="0"><path d="M-7 -17.2L-3 -18.9M7 -17.2L3 -18.9" stroke="${C.ink}" stroke-width="1.4" stroke-linecap="round"/></g>`;

export default {
  draw: () => `
    ${NAMES.slice(0, DNS).map((_, i) => `<g class="hole">${box(X(i) - 11, TOP - 7, 22, 14, C.deep, 2)}</g>`).join("")}
    ${NAMES.slice(0, DNS).map((_, i) => `<path class="cable" fill="none" stroke="${COLORS[i]}" stroke-width="6"/>${plug(COLORS[i])}`).join("")}
    <g class="switch">
      ${NAMES.slice(0, DNS).map((_, i) => box(X(i) - 12, TOP - 5, 24, 12, C.grey, 2)).join("")}
      ${box(-9, TOP, 178, 37, C.ink, 5)}
      ${NAMES.map((name, i) => `<g class="led">${box(X(i) - 6.5, TOP + 8, 13, 6.5, OFF, 2)}<g class="lit" opacity="0">${box(X(i) - 6.5, TOP + 8, 13, 6.5, i === DNS ? C.pink : C.lime, 2)}</g></g>
        ${mono(X(i), TOP + 27.5, 9, name, C.paper, 'text-anchor="middle"')}`).join("")}
    </g>
    <path class="cable" fill="none" stroke="${C.pink}" stroke-width="6"/>${plug(C.pink, FACE)}
    <g class="bonk" opacity="0">${[-58, -82, 58, 82].map((a) => `<g transform="rotate(${a} 0 0)">${box(-1.1, -24, 2.2, 6, C.yellow, 1.1)}</g>`).join("")}</g>`,

  play(tl, $) {
    const plugs = $(".plug"), cables = $(".cable"), lit = $(".lit"), device = $(".switch"), holes = $(".hole");
    tl.from([...device, ...holes], { x: 190, duration: 0.5, ease: "power3.out" }, 0);

    const poses = NAMES.map((_, i) => rig(plugs[i], cables[i], { x: X(i) + FROM[i] * 0.6, y: -112, r: FROM[i] * 0.4 }, X(i) + FROM[i], i === DNS ? 1.3 : 1));
    const jolt = (t, depth = 1.6) => tl.to([...device, ...holes], { y: depth, duration: 0.05, yoyo: true, repeat: 1, ease: "sine.inOut" }, t);

    // Five plugs drop in, a beat apart: hover, click, light.
    NAMES.slice(0, DNS).forEach((_, i) => {
      const t = 0.12 + i * 0.2, pose = poses[i], click = t + 0.5;
      tl.to(pose, { x: X(i), y: TOP - 14, r: 0, duration: 0.42, ease: "power3.out" }, t - 0.02);
      tl.to(pose, { y: SEATED, duration: 0.1, ease: "power3.in" }, t + 0.4);
      tl.to(pose, { s: 0.88, duration: 0.05, ease: "power1.out" }, click);
      tl.to(pose, { s: 1, duration: 0.22, ease: "back.out(3)" }, click + 0.05);
      jolt(click);
      tl.set(lit[i], { opacity: 1 }, click + 0.04);
      [1.1, 1.55, 1.63, 2.3, 2.95, 3.03, 3.7, 4.25].forEach((s, k) => { // traffic
        const at = s + i * 0.13 + ((i * k) % 3) * 0.05;
        if (at > click + 0.2) { tl.set(lit[i], { opacity: 0 }, at); tl.set(lit[i], { opacity: 1 }, at + 0.07); }
      });
    });

    // DNS arrives, full of hope.
    const dns = poses[DNS], look = $(".look"), eyes = $(".eyes"), [bonk] = $(".bonk"), light = lit[DNS];
    tl.to(dns, { x: X(DNS), y: TOP - 18, r: 0, duration: 0.45, ease: "power3.out" }, 1.2);
    tl.fromTo(look, { y: 0 }, { y: 1.6, duration: 0.1 }, 1.45);
    const hit = (t, x, y) => {
      tl.to(dns, { y: y - 24, duration: 0.12, ease: "power2.out" }, t - 0.2);
      tl.to(dns, { y, duration: 0.08, ease: "power3.in" }, t - 0.08);
      tl.to(dns, { s: 0.74, duration: 0.05, ease: "power2.out" }, t);
      tl.to(dns, { s: 1, duration: 0.25, ease: "back.out(3)" }, t + 0.05);
      tl.to(dns, { y: y - 15, duration: 0.16, ease: "power2.out" }, t + 0.05);
      tl.set(bonk, { attr: { transform: `translate(${x} ${y})` }, opacity: 1 }, t);
      tl.set(bonk, { opacity: 0 }, t + 0.13);
      jolt(t, 2.4);
    };
    hit(1.86, X(DNS), TOP);
    tl.set(light, { opacity: 1 }, 1.9);
    tl.set($(".smile"), { opacity: 0 }, 1.86);
    tl.set($(".frown"), { opacity: 1 }, 1.86);
    hit(2.2, X(DNS), TOP);
    // Is there room next door? There is not.
    tl.to(look, { x: -2, y: 0.6, duration: 0.1 }, 2.42);
    tl.to(dns, { x: X(4), y: 6, r: -7, duration: 0.3, ease: "power2.inOut" }, 2.44);
    tl.to(dns, { r: 0, duration: 0.1 }, 2.7);
    hit(2.98, X(4), SEATED - 33);
    tl.to(poses[4], { s: 0.86, duration: 0.05 }, 2.98);
    tl.to(poses[4], { s: 1, duration: 0.25, ease: "back.out(3)" }, 3.03);
    // It gives up and hangs there, over the spot where its port should have been.
    tl.set($(".brows"), { opacity: 1 }, 3.2);
    tl.to(look, { x: 0, y: 1, duration: 0.12 }, 3.24);
    tl.to(dns, { x: X(DNS) - 1, duration: 0.42, ease: "power2.inOut" }, 3.24);
    tl.to(dns, { y: 14, duration: 0.2, ease: "power2.out" }, 3.24);
    tl.to(dns, { y: 41, duration: 0.3, ease: "back.out(1.6)" }, 3.46);
    [[-20, 0.24], [17, 0.3], [-13, 0.32], [10, 0.34], [-7, 0.34]].reduce((t, [r, duration]) => { tl.to(dns, { r, duration, ease: "sine.inOut" }, t); return t + duration; }, 3.26);
    // Blink, and a red light that keeps trying.
    [1.5, 3.9, 4.45].forEach((t) => tl.to(eyes, { scaleY: 0.1, duration: 0.06, yoyo: true, repeat: 1, ...at(0, -14) }, t));
    [2.3, 2.7, 3.1, 3.5, 3.9, 4.3].forEach((t) => { tl.set(light, { opacity: 0 }, t); tl.set(light, { opacity: 1 }, t + 0.17); });
    tl.to({}, { duration: 0.1 }, 4.72);
  },
};
