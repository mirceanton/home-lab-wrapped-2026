// Per-card choreography, ported from the 2026 Short (docs/short-reference/index.html).
// Shared vocabulary: masked line rises, back-out pops, count-ups, fly-ins, drifting shapes,
// and a different wipe for every card. Each card mixes a few of these with its own timing and
// one signature moment, so no two cards move the same way.
// Callers skip all of this when GSAP is missing or the viewer prefers reduced motion.

const numbers = new Intl.NumberFormat("en-US");
const T = 0.6; // wipe length: long and eased enough that no frame jumps a third of the screen

// ---------- text masks ----------

// Wrap each word of a heading (and each child element, e.g. the year or "[bot]") in a mask.
function maskWords(heading) {
  if (!heading.dataset.masked) {
    heading.dataset.masked = "words";
    for (const child of [...heading.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const fragment = document.createDocumentFragment();
        for (const part of child.textContent.split(/(\s+)/)) {
          if (!part) continue;
          if (/^\s+$/.test(part)) fragment.append(part);
          else fragment.append(mask(document.createTextNode(part)));
        }
        child.replaceWith(fragment);
      } else if (child.nodeType === Node.ELEMENT_NODE && !child.classList.contains("ln")) {
        const wrapper = mask();
        child.replaceWith(wrapper);
        wrapper.firstChild.append(child);
      }
    }
  }
  return heading.querySelectorAll(":scope > .ln > span");
}

// Wrap a whole block (eyebrow, caption) in one mask so it rises as a line.
function maskBlock(el) {
  if (!el.dataset.masked) {
    el.dataset.masked = "block";
    const wrapper = mask();
    wrapper.classList.add("block");
    wrapper.firstChild.append(...el.childNodes);
    el.append(wrapper);
  }
  return el.querySelector(":scope > .ln > span");
}

function mask(content) {
  const outer = document.createElement("span");
  outer.className = "ln";
  const inner = document.createElement("span");
  if (content) inner.append(content);
  outer.append(inner);
  return outer;
}

// ---------- the wipe between cards ----------

const WIPES = {
  commits: ["circle(0% at 50% 55%)", "circle(150% at 50% 55%)"],
  artist: ["inset(100% 0% 0% 0%)", "inset(0% 0% 0% 0%)"],
  genres: ["circle(0% at 88% 8%)", "circle(170% at 88% 8%)"],
  repeat: ["polygon(0% 0%, 0% 0%, 0% 0%, 0% 0%)", "polygon(0% 0%, 220% 0%, 0% 220%, 0% 0%)"],
  bot: ["inset(0% 0% 0% 100%)", "inset(0% 0% 0% 0%)"],
  apps: ["inset(50% 0% 50% 0%)", "inset(0% 0% 0% 0%)"],
  night: ["inset(0% 0% 100% 0%)", "inset(0% 0% 0% 0%)"],
  peak: ["circle(0% at 18% 90%)", "circle(170% at 18% 90%)"],
  personality: ["polygon(100% 0%, 100% 0%, 100% 0%, 100% 0%)", "polygon(100% 0%, -120% 0%, 100% 220%, 100% 0%)"],
  summary: ["inset(100% 0% 0% 0%)", "inset(0% 0% 0% 0%)"],
  intro: ["circle(0% at 50% 50%)", "circle(150% at 50% 50%)"],
};

let ghost;
let wiping;

function clearWipe(player) {
  wiping?.kill();
  wiping = undefined;
  ghost?.remove();
  ghost = undefined;
  player.style.removeProperty("clip-path");
}

// Freeze the outgoing card underneath, then wipe the new one in over it with the card's own shape.
// Call before the content swaps; the returned function starts the wipe once the new card is in.
export function transition(gsap, player, theme) {
  clearWipe(player);
  ghost = player.cloneNode(true);
  ghost.removeAttribute("id");
  // A persona scene needs its ids for clipping. It is redrawn when its card returns, so none are used twice.
  ghost.querySelectorAll("[id]").forEach((node) => node.closest(".persona-scene") || node.removeAttribute("id"));
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  ghost.classList.add("ghost");
  const canvases = player.querySelectorAll("canvas");
  ghost.querySelectorAll("canvas").forEach((canvas, i) => canvas.getContext("2d")?.drawImage(canvases[i], 0, 0));
  player.before(ghost);
  return () => {
    const [from, to] = WIPES[theme] || WIPES.commits;
    const outgoing = ghost;
    wiping = gsap.timeline({ onComplete: () => clearWipe(player) })
      .to(outgoing.querySelector(".scene"), { scale: 0.92, yPercent: -3, duration: T, ease: "sine.inOut" }, 0)
      .fromTo(player, { clipPath: from }, { clipPath: to, duration: T, ease: "sine.inOut" }, 0);
  };
}

// ---------- shared moves ----------

function helpers(gsap, tl, restores) {
  // 165%, not the Short's 118%: our masks pad .1em below for descenders, and display type with
  // line-height < 1 overhangs its box, so 118% still left the tops of letters peeking out.
  const rise = (targets, at, stagger = 0.07, duration = 0.62) => {
    if (targets && (targets.length ?? 1)) {
      // Rotating about the top-left corner keeps the far end of a long line inside its mask too.
      tl.fromTo(targets, { yPercent: 165, rotation: 4, transformOrigin: "0% 0%" },
        { yPercent: 0, rotation: 0, duration, stagger, ease: "power4.out", clearProps: "transform" }, at);
    }
  };
  const pop = (targets, at, stagger = 0.06, duration = 0.6, ease = "back.out(1.9)") => {
    if (targets && (targets.length ?? 1)) {
      tl.from(targets, { scale: 0, duration, stagger, ease, clearProps: "transform" }, at);
    }
  };
  const count = (node, at, duration = 1.1) => {
    const text = node?.firstChild?.nodeType === Node.TEXT_NODE ? node.firstChild : null;
    const match = text?.textContent.match(/^(\D*)([\d,]+)(\D*)$/);
    if (!match) return;
    const target = Number(match[2].replace(/,/g, ""));
    if (!(target > 1)) return;
    const original = text.textContent;
    const state = { v: 0 };
    // Hold the final width while counting so nothing next to the number shifts as digits appear.
    const box = text.parentElement;
    const lock = () => {
      box.style.minWidth = `${box.offsetWidth}px`;
      box.style.fontVariantNumeric = "tabular-nums";
      if (getComputedStyle(box).display === "inline") box.style.display = "inline-block";
    };
    const unlock = () => { box.style.removeProperty("min-width"); box.style.removeProperty("font-variant-numeric"); box.style.removeProperty("display"); };
    lock();
    tl.fromTo(state, { v: 0 }, {
      v: target, duration, ease: "power3.out",
      onUpdate: () => { text.textContent = `${match[1]}${numbers.format(Math.round(state.v))}${match[3]}`; },
      onComplete: () => { text.textContent = original; unlock(); },
    }, at);
    restores.push(() => { text.textContent = original; unlock(); });
  };
  const beat = (targets, at, scale = 1.06, origin = "0% 50%") => {
    if (targets && (targets.length ?? 1)) {
      tl.to(targets, { scale, duration: 0.12, yoyo: true, repeat: 1, ease: "power2.out", transformOrigin: origin }, at);
    }
  };
  // Ambient motion that keeps going until the viewer moves on.
  const drift = (target, at, vars, duration = 3) => {
    if (target) gsap.to(target, { ...vars, duration, ease: "sine.inOut", yoyo: true, repeat: -1, delay: at });
  };
  return { rise, pop, count, beat, drift };
}

// How each background shape arrives.
function shapeIn(tl, shape, how, at) {
  if (!shape) return;
  const moves = {
    pop: [{ scale: 0 }, 0.75, "back.out(1.9)"],
    spin: [{ scale: 0, rotation: "-=90" }, 0.7, "back.out(2)"],
    flyRight: [{ x: 500 }, 0.8, "power4.out"],
    flyLeft: [{ x: -600 }, 0.8, "power4.out"],
    rise: [{ y: 320, rotation: "-=40" }, 1, "power4.out"],
    swell: [{ scale: 0.6, opacity: 0 }, 1.4, "sine.out"],
  };
  const [from, duration, ease] = moves[how];
  tl.from(shape, { ...from, duration, ease }, at);
}

// ---------- per-card choreography ----------

const kids = (node, selector) => [...node.children].filter((child) => child.matches(selector));
const blocks = (node) => kids(node, "p.eyebrow:not(.badge), .copy:not(.placing), .repo-name").map(maskBlock);

const CARDS = {
  intro(m, node, [a, b, c]) {
    shapeIn(m.tl, a, "pop", 0);
    shapeIn(m.tl, b, "pop", 0.1);
    shapeIn(m.tl, c, "flyRight", 0.3);
    m.rise(maskWords(node.querySelector("h2")), 0.05, 0.09, 0.7);
    m.rise(blocks(node), 0.7, 0.1);
    m.pop(node.querySelector(".badge"), 1);
    m.drift(a, 0.8, { x: -40, y: 30 }, 2.6);
    m.drift(b, 0.9, { x: 60, y: -40, rotation: 25 }, 3.2);
    m.drift(c, 1.1, { x: -60 }, 2.4);
  },

  commits(m, node, [a, b, c]) {
    shapeIn(m.tl, a, "pop", 0);
    shapeIn(m.tl, b, "pop", 0.1);
    shapeIn(m.tl, c, "spin", 0.2);
    const heading = node.querySelector("h2");
    const [number, word] = maskWords(heading);
    m.rise(blocks(node).slice(0, 1), 0.15);
    m.rise(number, 0.2, 0, 0.6);
    m.count(heading.querySelector(".stat-number"), 0.2, 1.3);
    m.beat(number.parentElement, 1.5);
    m.rise(word, 0.45);
    m.rise(blocks(node).slice(1), 1.1, 0.09);
    m.tl.from(node.querySelector(".share-meter span"), { scaleX: 0, transformOrigin: "0% 50%", duration: 1, ease: "power4.out", clearProps: "transform" }, 1.3);
    m.drift(a, 0.6, { x: 50, y: 40 }, 3);
    m.drift(b, 0.6, { x: -50, y: -30 }, 3.4);
    m.drift(c, 0.9, { rotation: "+=140" }, 4);
  },

  // Tease, then burst: the name lands late and big.
  artist(m, node, [ring, b]) {
    const [label, ...rest] = blocks(node);
    m.rise(label, 0.1, 0, 0.7);
    shapeIn(m.tl, ring, "spin", 0.45);
    m.tl.from(ring, { scale: 1.6, duration: 0.6, ease: "power3.out" }, 0.45);
    shapeIn(m.tl, b, "pop", 0.55);
    m.rise(maskWords(node.querySelector("h2")), 0.55, 0.12, 0.65);
    m.tl.from(node.querySelector(".badge"), { scale: 0, rotation: -10, duration: 0.75, ease: "back.out(1.6)", clearProps: "transform" }, 0.9);
    m.rise(rest, 1.15);
    const rows = node.querySelectorAll(".track-list li");
    m.tl.from(rows, { xPercent: -110, duration: 0.6, stagger: 0.12, ease: "power4.out", clearProps: "transform" }, 1.3);
    m.tl.from(node.querySelectorAll(".track-bar"), { scaleX: 0, duration: 0.8, stagger: 0.25, ease: "power4.out", clearProps: "transform" }, 1.6);
    node.querySelectorAll(".track-count").forEach((n, i) => m.count(n, 1.3 + i * 0.12, 0.9));
    m.tl.to(node.querySelector("h2"), { rotation: -3, duration: 0.5, yoyo: true, repeat: 1, ease: "sine.inOut", transformOrigin: "0% 100%" }, 2.4);
    // The share counts up; (nice) only shows up once it lands on 69.
    const share = node.querySelector(".artist-share");
    if (share) {
      const pct = maskBlock(share.querySelector(".share-pct"));
      m.rise(pct, 1.0, 0, 0.6);
      m.count(pct, 1.0, 1.0);
      m.rise(maskBlock(share.querySelector(".eyebrow")), 1.1);
      const nice = share.querySelector(".nice");
      if (nice) m.tl.from(nice, { scale: 0, rotation: -40, duration: 0.45, ease: "back.out(3)", clearProps: "transform" }, 1.95);
    }
    // "You came 2nd…", a beat, then "Out of 2." and the trophy.
    const placing = node.querySelector(".placing");
    if (placing) {
      const [rank, field] = placing.children;
      const trophy = field.querySelector(".trophy");
      if (!field.dataset.masked) {
        trophy.remove();
        maskBlock(field).parentElement.classList.remove("block");
        field.append(trophy);
      }
      m.rise(maskBlock(rank), 2.0, 0, 0.65);
      m.rise(field.querySelector(".ln > span"), 2.9, 0, 0.65);
      m.tl.from(trophy, { scale: 0, rotation: -30, duration: 0.5, ease: "back.out(3)" }, 3.15);
      m.tl.to(trophy, { rotation: 12, duration: 0.14, yoyo: true, repeat: 3, ease: "sine.inOut" }, 3.6);
    }
    m.drift(ring, 1.2, { x: -30, y: 40, scale: 1.1 }, 3);
    m.drift(b, 1.2, { x: -50, y: -50 }, 3.6);
  },

  // Each genre is its own beat: name rises, then its bar shoots across.
  genres(m, node, [a, b, c]) {
    shapeIn(m.tl, a, "pop", 0);
    shapeIn(m.tl, b, "pop", 0.1);
    shapeIn(m.tl, c, "pop", 0.2);
    m.rise(blocks(node).slice(0, 1), 0.1);
    m.rise(maskWords(node.querySelector("h2")), 0.15, 0.08);
    node.querySelectorAll(".track-list li").forEach((row, i) => {
      const at = 0.55 + i * 0.16;
      m.rise([...row.children].filter((cell) => !cell.matches(".track-bar")).map(maskBlock), at, 0.04);
      const bar = row.querySelector(".track-bar");
      if (bar) m.tl.from(bar, { scaleX: 0, duration: 0.8, ease: "power4.out", clearProps: "transform" }, at + 0.1);
    });
    m.rise(blocks(node).slice(1), 1.5);
    m.drift(a, 0.8, { x: -60, y: 70 }, 3.4);
    m.drift(b, 0.9, { x: 70, rotation: 30 }, 3.3);
    m.drift(c, 0.9, { x: -50, y: -40 }, 3);
  },

  // Rows slam in from the left; the number one gets a beat.
  repeat(m, node, [a, b, c]) {
    shapeIn(m.tl, a, "pop", 0);
    shapeIn(m.tl, b, "spin", 0.15);
    shapeIn(m.tl, c, "flyLeft", 0.2);
    m.rise(maskWords(node.querySelector("h2")), 0.1, 0.08);
    m.rise(blocks(node).slice(0, 1), 0.05);
    const rows = node.querySelectorAll(".track-list li");
    m.tl.from(rows, { xPercent: -130, duration: 0.6, stagger: 0.1, ease: "power4.out", clearProps: "transform" }, 0.35);
    node.querySelectorAll(".track-count").forEach((n, i) => m.count(n, 0.4 + i * 0.1, 0.8));
    m.beat(rows[0], 1.25, 1.05, "50% 50%");
    // Apps you fixed until you deleted them: glitch, strike, stamp, and the list takes the hit.
    const gone = node.querySelectorAll(".track-list li.deleted");
    gone.forEach((row, i) => {
      const at = 1.6 + i * 0.75;
      m.tl.to(row, { keyframes: [{ x: -8, y: 3 }, { x: 7, y: -2 }, { x: -5, y: 2 }, { x: 4, y: -3 }, { x: 0, y: 0 }].map((k) => ({ ...k, duration: 0.05, ease: "none" })) }, at);
      m.tl.from(row.querySelector(".strike"), { scaleX: 0, duration: 0.24, ease: "power4.inOut", clearProps: "transform" }, at + 0.25);
      m.tl.from(row.querySelector(".stamp"), { scale: 3.4, opacity: 0, rotation: -26, duration: 0.24, ease: "power4.in", clearProps: "transform,opacity" }, at + 0.45);
      m.tl.to(node.querySelector(".track-list"), { keyframes: [-10, 9, -6, 4, 0].map((x) => ({ x, duration: 0.04, ease: "none" })) }, at + 0.69);
      m.tl.from(row.querySelectorAll(":scope > :is(.track-rank, .track-name, .track-count)"), { opacity: 1, duration: 0.4, ease: "power2.out", clearProps: "opacity" }, at + 0.7);
    });
    m.rise(blocks(node).slice(1), gone.length ? 1.9 + gone.length * 0.75 : 1.1, 0.1);
    m.drift(a, 0.9, { x: 70, y: 60 }, 3.6);
    m.drift(b, 1, { rotation: "+=70", x: -40 }, 3.8);
    m.drift(c, 1.1, { x: 140 }, 3.2);
  },

  // The bot's card spins like a record and its tracks come in from the right.
  bot(m, node, [a, disc, c]) {
    if (disc) {
      m.tl.from(disc, { x: 500, rotation: "-=120", duration: 0.9, ease: "power4.out" }, 0);
      m.tl.to(disc, { rotation: "+=360", duration: 4, ease: "none", repeat: -1 }, 0.9);
    }
    shapeIn(m.tl, a, "pop", 0.05);
    shapeIn(m.tl, c, "spin", 0.2);
    m.rise(maskWords(node.querySelector("h2")), 0.1, 0.08);
    m.rise(blocks(node), 0.55, 0.1);
    node.querySelectorAll(".group").forEach((group, i) => {
      const at = 0.75 + i * 0.35;
      m.rise(maskBlock(group.querySelector("h3")), at);
      m.tl.from(group.querySelectorAll("li"), { xPercent: 120, duration: 0.55, stagger: 0.08, ease: "power4.out", clearProps: "transform" }, at + 0.1);
      group.querySelectorAll(".track-count").forEach((n, j) => m.count(n, at + 0.1 + j * 0.08, 0.8));
    });
    m.drift(a, 1, { x: 60, y: 50 }, 2.9);
    m.drift(c, 1, { rotation: "-=60", y: 40 }, 2.8);
  },

  // Stats land, then the skipped apps get struck out and the card shudders.
  apps(m, node, [a, b]) {
    shapeIn(m.tl, a, "pop", 0);
    shapeIn(m.tl, b, "pop", 0.1);
    m.rise(blocks(node).slice(0, 1), 0.05);
    m.rise(maskWords(node.querySelector("h2")), 0.1, 0.1, 0.6);
    const cells = node.querySelectorAll(".app-grid > div");
    m.tl.from(cells, { y: 120, opacity: 0, duration: 0.55, stagger: 0.12, ease: "power4.out", clearProps: "transform,opacity" }, 0.5);
    node.querySelectorAll(".app-grid dd").forEach((n, i) => m.count(n, 0.55 + i * 0.12, 1));
    m.rise(kids(node, ".copy, .samples").map(maskBlock), 0.9, 0.12);
    const skipped = [...node.querySelectorAll(".samples")].find((p) => p.textContent.startsWith("Skipped"));
    if (skipped) {
      m.tl.to(skipped, { opacity: 0.55, duration: 0.3 }, 1.95);
      m.tl.fromTo(node, { x: 0 }, { x: 10, duration: 0.05, yoyo: true, repeat: 3, ease: "none", clearProps: "transform" }, 2);
    }
    m.drift(a, 1, { x: -50, y: -40, rotation: 20 }, 3.2);
    m.drift(b, 1, { x: 60 }, 3.4);
  },

  // The moon comes up, the last commit types itself out.
  night(m, node, [moon, hill, star]) {
    if (moon) {
      m.tl.from(moon, { y: 320, rotation: "-=40", duration: 1, ease: "power4.out" }, 0);
      m.drift(moon, 1, { y: 14, rotation: "+=12" }, 3);
    }
    if (hill) m.tl.from(hill, { y: 300, duration: 0.8, ease: "power3.out" }, 0.1);
    if (star) {
      m.tl.from(star, { scale: 0, duration: 0.4, ease: "back.out(3)" }, 0.3);
      m.tl.to(star, { opacity: 0.25, duration: 0.5, yoyo: true, repeat: -1, ease: "sine.inOut" }, 0.9);
    }
    const heading = node.querySelector("h2");
    const [number, word] = maskWords(heading);
    m.rise(blocks(node).slice(0, 1), 0.1);
    m.rise(number, 0.15, 0, 0.6);
    m.count(heading.querySelector(".stat-number"), 0.15, 0.9);
    m.rise(word, 0.4);
    m.rise(blocks(node).slice(1), 0.7, 0.08);
    const terminal = node.querySelector(".terminal");
    if (terminal) {
      m.tl.from(terminal, { y: 80, opacity: 0, duration: 0.5, ease: "power4.out", clearProps: "transform,opacity" }, 1.05);
      const subject = terminal.querySelector("p:last-child:not(.eyebrow)");
      if (subject) {
        const text = subject.textContent;
        const caret = document.createElement("span");
        caret.className = "caret";
        caret.setAttribute("aria-hidden", "true");
        const typed = document.createTextNode("");
        const state = { n: 0 };
        subject.replaceChildren(typed, caret);
        m.tl.to(state, {
          n: text.length, duration: Math.min(1.6, text.length * 0.025), ease: "none",
          onUpdate: () => { typed.data = text.slice(0, Math.round(state.n)); },
        }, 1.35);
        m.tl.to(caret, { opacity: 0, duration: 0.01, yoyo: true, repeat: -1, repeatDelay: 0.4 }, 1.35);
        const aside = terminal.querySelector(".aside");
        if (aside) m.tl.from(aside, { scale: 0, rotation: -20, duration: 0.4, ease: "back.out(3)", clearProps: "transform" }, 1.45 + Math.min(1.6, text.length * 0.025));
        m.restores.push(() => { subject.textContent = text; });
      }
    }
  },

  // Bars build like a level meter, then the peak hour pulses.
  peak(m, node, [a, b, c]) {
    shapeIn(m.tl, a, "pop", 0);
    shapeIn(m.tl, b, "pop", 0.1);
    shapeIn(m.tl, c, "flyRight", 0.2);
    m.rise(maskWords(node.querySelector("h2")), 0.05, 0.1, 0.65);
    m.rise(blocks(node), 0.45, 0.1);
    node.querySelectorAll(".timing-detail").forEach((group, i) => {
      const at = 0.6 + i * 0.45;
      m.rise(kids(group, "h3, .eyebrow").map(maskBlock), at, 0.08);
      const bars = group.querySelectorAll(".chart-bars span");
      m.tl.from(bars, { scaleY: 0, duration: 0.25, stagger: 0.025, ease: "back.out(2)", transformOrigin: "50% 100%", clearProps: "transform" }, at + 0.2);
      const peakBar = group.querySelector(".chart-bars .highlight");
      if (peakBar) m.tl.to(peakBar, { scaleY: 1.18, duration: 0.15, yoyo: true, repeat: 1, ease: "power2.out", transformOrigin: "50% 100%" }, at + 0.25 + bars.length * 0.025);
    });
    m.drift(a, 0.8, { x: -60, y: 50 }, 3.5);
    m.drift(b, 0.9, { x: 80, rotation: 30 }, 3.4);
    m.drift(c, 1, { x: -120 }, 3.2);
  },

  // The persona's emblem drops/pops/spins in, then its parts keep moving.
  personality(m, node, [a, b, c]) {
    if (node.querySelector(".owl")) return nightOwl(m, node, [a, b, c]);
    const scene = node.querySelector(".persona-scene"); // plays on its own timeline, see personas.js
    shapeIn(m.tl, a, "pop", 0);
    shapeIn(m.tl, b, "pop", 0.1);
    shapeIn(m.tl, c, "flyRight", 0.1);
    animateArt(m.gsap, m.tl, node.querySelector(".persona-art"), 0);
    m.rise(blocks(node).slice(0, 1), scene ? 0.4 : 0.15);
    m.rise(maskWords(node.querySelector("h2")), scene ? 0.5 : 0.2, 0.1, 0.7);
    m.rise(blocks(node).slice(1), scene ? 0.9 : 0.8, 0.12);
    if (scene) return; // enough going on
    m.drift(a, 0.6, { x: 60, y: -40 }, 2.6);
    m.drift(b, 0.6, { x: -50, y: -40 }, 2.6);
    m.drift(c, 0.9, { x: -90 }, 2.3);
  },

  // The share card rises into place.
  summary(m, node) {
    const canvas = node.querySelector("canvas");
    if (canvas) m.tl.from(canvas, { y: 260, scale: 0.9, rotation: -3, duration: 0.8, ease: "power4.out", clearProps: "transform" }, 0);
    m.rise(kids(node.querySelector(".summary-content") || node, ".copy").map(maskBlock), 0.5);
    m.tl.from(node.querySelectorAll(".summary-actions > *"), { y: 50, opacity: 0, duration: 0.5, stagger: 0.12, ease: "power3.out", clearProps: "transform,opacity" }, 0.6);
  },
};

// Lights out: two eyes open in the dark and blink, the lights come up, and then the owl gets groggy.
function nightOwl(m, node, [a, b, c]) {
  const { tl, player } = m;
  const eyes = node.querySelectorAll(".owl-eye");
  const lids = node.querySelectorAll(".owl-lid");
  const pupils = node.querySelectorAll(".owl-pupil");
  const scene = player.querySelector(".scene");
  if (scene) {
    const lights = document.createElement("div");
    lights.className = "lights-out";
    lights.setAttribute("aria-hidden", "true");
    scene.before(lights);
    m.restores.push(() => lights.remove());
    tl.fromTo(lights, { opacity: 1 }, { opacity: 0, duration: 0.5, ease: "power2.inOut" }, 1.0);
  }
  const size = eyes[0]?.offsetWidth || 200;
  const glow = (spread, blur, alpha) => `0px 0px ${Math.round(size * blur)}px ${Math.round(size * spread)}px rgba(212,255,58,${alpha})`;
  tl.fromTo(eyes, { scaleY: 0.05, scaleX: 0.7, opacity: 0 }, { scaleY: 0.05, scaleX: 1, opacity: 1, duration: 0.25, ease: "power2.out" }, 0.15);
  tl.to(eyes, { scaleY: 1, duration: 0.45, ease: "back.out(2.4)", stagger: 0.05 }, 0.4);
  tl.fromTo(eyes, { boxShadow: glow(0, 0, 0) }, { boxShadow: glow(0.09, 0.33, 0.55), duration: 0.5, ease: "power2.out" }, 0.45);
  tl.fromTo(pupils, { scale: 0.6, xPercent: 0, yPercent: 0 }, { scale: 1.15, duration: 0.5, ease: "power3.out" }, 0.5);
  tl.fromTo(lids, { scaleY: 0 }, { scaleY: 1, duration: 0.09, yoyo: true, repeat: 1, ease: "power2.in" }, 0.85);
  tl.to(eyes, { boxShadow: glow(0, 0.16, 0.25), duration: 0.6 }, 1.05);
  tl.from(node.querySelector(".owl-beak"), { scale: 0, duration: 0.4, ease: "back.out(3)" }, 1.1);
  shapeIn(tl, a, "pop", 1.0);
  shapeIn(tl, b, "pop", 1.05);
  shapeIn(tl, c, "flyRight", 1.05);
  m.rise(blocks(node).slice(0, 1), 1.1);
  m.rise(maskWords(node.querySelector("h2")), 1.15, 0.1, 0.7);
  m.rise(blocks(node).slice(1), 1.6, 0.12);
  // Groggy: the lids sag, the eyes wander down, one slow heavy blink, then they droop further.
  tl.to(lids, { scaleY: 0.4, duration: 0.7, ease: "sine.inOut" }, 1.9);
  tl.to(pupils, { scale: 1, xPercent: 6, yPercent: 22, duration: 0.8, ease: "sine.inOut" }, 1.9);
  tl.to(lids, { keyframes: [{ scaleY: 1, duration: 0.32, ease: "sine.in" }, { scaleY: 1, duration: 0.18 }, { scaleY: 0.48, duration: 0.5, ease: "sine.out" }] }, 2.75);
  tl.to(lids, { scaleY: 0.62, duration: 0.9, ease: "sine.inOut" }, 3.9);
  tl.to(pupils, { xPercent: -3, yPercent: 30, duration: 0.9, ease: "sine.inOut" }, 3.9);
  m.drift(a, 1.6, { x: 60, y: -40 }, 2.6);
  m.drift(b, 1.6, { x: -50, y: -40 }, 2.6);
  m.drift(c, 1.9, { x: -90 }, 2.3);
}

const ENTRANCES = {
  pop: { scale: 0, duration: 0.6, ease: "back.out(2.2)", stagger: 0.05 },
  drop: { y: -70, opacity: 0, duration: 0.7, ease: "bounce.out", stagger: 0.04 },
  spin: { scale: 0, rotation: -180, duration: 0.8, ease: "back.out(1.6)", stagger: 0.04 },
  rise: { y: 50, opacity: 0, duration: 0.7, ease: "power4.out", stagger: 0.05 },
};
const LOOPS = {
  spin: { rotation: 360, duration: 4, ease: "none", repeat: -1 },
  pulse: { scale: 1.12, duration: 0.6, ease: "sine.inOut", yoyo: true, repeat: -1 },
  float: { y: -4, duration: 1.6, ease: "sine.inOut", yoyo: true, repeat: -1 },
  bob: { y: 3, rotation: 3, duration: 1.1, ease: "sine.inOut", yoyo: true, repeat: -1 },
  blink: { scaleY: 0.1, duration: 0.09, ease: "power2.in", yoyo: true, repeat: -1, repeatDelay: 2.4 },
  orbit: { rotation: 360, svgOrigin: "50 50", duration: 6, ease: "none", repeat: -1 },
  wiggle: { rotation: 8, duration: 0.35, ease: "sine.inOut", yoyo: true, repeat: -1 },
  twinkle: { opacity: 0.25, scale: 0.75, duration: 0.7, ease: "sine.inOut", yoyo: true, repeat: -1 },
};

// Entrance for the whole emblem, then each animated part loops.
function animateArt(gsap, tl, svg, at) {
  if (!svg) return;
  const parts = [...svg.children];
  const entrance = ENTRANCES[svg.dataset.motion] || ENTRANCES.pop;
  tl.from(parts, { ...entrance, transformOrigin: "50% 50%" }, at);
  const settle = at + entrance.duration + entrance.stagger * parts.length;
  parts.forEach((part, i) => {
    const loop = LOOPS[part.dataset.anim];
    if (!loop) return;
    const origin = loop.svgOrigin ? {} : { transformOrigin: "50% 50%" };
    tl.to(part, { ...origin, ...loop }, settle + i * 0.15);
  });
}

export function animateCard(gsap, card, player) {
  const restores = [];
  const recipe = CARDS[card.theme];
  const context = gsap.context(() => {
    if (!recipe) return;
    const tl = gsap.timeline();
    const m = { gsap, tl, restores, player, ...helpers(gsap, tl, restores) };
    recipe(m, card.node, [...player.querySelectorAll(".story-art i")]);
  }, card.node);
  return {
    revert() {
      context.revert();
      restores.forEach((restore) => restore());
    },
    // Art that arrives while its card is on screen: animate it in under the same context.
    addArt(svg) {
      context.add(() => animateArt(gsap, gsap.timeline(), svg, 0));
    },
  };
}
