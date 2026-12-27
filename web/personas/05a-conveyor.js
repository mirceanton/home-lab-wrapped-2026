import { C, at, box, mono } from "./kit.js";

// Pull requests roll by on a conveyor. The stamp approves every one of them in its sleep, faster and faster.
const PRS = ["bump cilium", "bump plex", "bump loki", "drop prod-db", "bump flux", "bump redis", "bump envoy", "bump n8n", "bump minio", "bump sonarr"];
const STAMPED = 8; // the rest are still queueing when the card ends
const STEP = 80; // distance between two pull requests
const DOWN = 41; // how far the stamp travels to touch the paper

const pr = (title, i) => {
  const bad = title.startsWith("drop");
  const head = bad ? C.pink : C.lime;
  return `<g transform="translate(${44 - i * STEP} 38)"><g class="pr">
    ${box(0, 0, 72, 48, C.paper, 4)}${box(0, 0, 72, 13, head, 4)}${box(0, 8, 72, 5, head, 0)}
    ${mono(5, 9.2, 7.6, title, bad ? C.paper : C.ink)}
    ${box(6, 19, 46, 3, "#d9cdea", 1.5)}${box(6, 26, 58, 3, "#d9cdea", 1.5)}${box(6, 33, 38, 3, "#d9cdea", 1.5)}${box(6, 40, 50, 3, "#d9cdea", 1.5)}
    <g class="ok" opacity="0"><g transform="rotate(-9 36 30)">${box(12, 20, 48, 20, C.paper, 3.5, `stroke="${C.pink}" stroke-width="2.6"`)}${mono(36, 35.2, 14.5, "LGTM", C.pink, 'text-anchor="middle"')}</g></g></g></g>`;
};

const eye = (x) => `<path d="M${x - 5} -20 Q${x} -15.5 ${x + 5} -20" fill="none" stroke="${C.ink}" stroke-width="2" stroke-linecap="round"/>`;
const zed = (x, y, size, i) => `<g class="z z${i}">${mono(x, y, size, "z", C.lime)}</g>`;

export default {
  draw: () => `
    <clipPath id="c05a"><rect x="-14" y="-80" width="188" height="180"/></clipPath>
    <g clip-path="url(#c05a)">
      <g class="track">
        ${box(-20, 86, 200, 11, C.ink, 0)}
        <g class="belt">${Array.from({ length: 90 }, (_, i) => box(-720 + i * 10, 90.2, 5, 2.4, C.grey, 1)).join("")}</g>
      </g>
      <g class="prs">${PRS.map(pr).join("")}</g>
      <g class="arm">
        ${box(74, -130, 12, 100, C.grey, 0)}${box(74, -130, 4, 100, "#b7a6d9", 0)}
        <g class="head">
          ${box(56, -34, 48, 27, C.yellow, 7)}${eye(70)}${eye(90)}
          <ellipse class="mouth" cx="80" cy="-12.6" rx="2.4" ry="1.9" fill="${C.ink}"/>
          ${box(62, -8, 36, 5, C.ink, 0)}${box(50, -4, 60, 8, C.pink, 2.5)}
        </g>
      </g>
      ${zed(110, -30, 11, 0)}${zed(119, -40, 14, 1)}${zed(130, -52, 18, 2)}
    </g>`,

  play(tl, $) {
    const [prs] = $(".prs"), [belt] = $(".belt"), arm = $(".arm"), oks = $(".ok"), cards = $(".pr"), zs = $(".z");
    tl.fromTo($(".track"), { x: -200 }, { x: 0, duration: 0.5, ease: "power3.out" }, 0);
    tl.fromTo(prs, { x: -140 }, { x: 0, duration: 0.6, ease: "power3.out" }, 0.05);
    tl.fromTo(arm, { y: -95 }, { y: 0, duration: 0.5, ease: "back.out(1.4)" }, 0.12);
    [[110, -30], [119, -40], [130, -52]].forEach(([x, y], i) => {
      tl.fromTo(zs[i], { scale: 0, ...at(x, y) }, { scale: 1, duration: 0.35, ease: "back.out(2)" }, 0.75 + i * 0.16);
      tl.to(zs[i], { y: -3, duration: 0.6, repeat: 4, yoyo: true, ease: "sine.inOut" }, 1.15 + i * 0.16);
    });
    tl.to($(".mouth"), { attr: { rx: 3.4, ry: 2.8 }, duration: 0.55, repeat: 7, yoyo: true, ease: "sine.inOut" }, 0.4);

    let t = 0.85, travelled = 0;
    PRS.slice(0, STAMPED).forEach((title, i) => {
      const pace = Math.max(0.27, 0.66 - i * 0.07); // it speeds up
      const down = Math.min(0.13, pace * 0.3);
      const hit = t + down;
      tl.to(arm, { y: DOWN, duration: down, ease: "power3.in" }, t);
      tl.set(oks[i], { opacity: 1 }, hit);
      tl.fromTo(cards[i], { scaleY: 1, transformOrigin: "50% 100%" }, { scaleY: 0.92, duration: 0.045, yoyo: true, repeat: 1, immediateRender: false }, hit);
      tl.to(arm, { y: 0, duration: Math.min(0.2, pace - down - 0.05), ease: "power2.out" }, hit + 0.03);
      if (i < STAMPED - 1) {
        travelled += STEP;
        const move = { x: travelled, duration: pace - down - 0.07, ease: "power2.inOut" };
        tl.to(prs, move, hit + 0.07);
        tl.to(belt, move, hit + 0.07);
      }
      t += pace;
    });
    tl.to(arm, { y: 5, duration: 0.42, yoyo: true, repeat: 1, ease: "sine.inOut" }, t + 0.02); // snoring
  },
};
