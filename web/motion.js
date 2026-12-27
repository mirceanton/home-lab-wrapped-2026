// The moves the cards share, from the 2026 Short: masked line rises, back-out pops, count-ups, fly-ins,
// drifting shapes, and the wipe between cards. Each card (cards/) mixes a few of these with its own
// timing, its own wipe and one signature moment, so no two cards move the same way.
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

// Wrap a whole element in one mask so it rises as a line: a block of its own (eyebrow, caption), or inline.
function maskWhole(el, block) {
  if (!el.dataset.masked) {
    el.dataset.masked = block ? "block" : "inline";
    const wrapper = mask();
    wrapper.classList.toggle("block", block);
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
export function transition(gsap, player, card) {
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
    const [from, to] = card.wipe;
    const outgoing = ghost;
    wiping = gsap.timeline({ onComplete: () => clearWipe(player) })
      .to(outgoing.querySelector(".scene"), { scale: 0.92, yPercent: -3, duration: T, ease: "sine.inOut" }, 0)
      .fromTo(player, { clipPath: from }, { clipPath: to, duration: T, ease: "sine.inOut" }, 0);
  };
}

// ---------- shared moves ----------

function moves(gsap, tl, restores) {
  // What rises: the words of a heading one by one, each of these blocks (skipping the ones the card
  // doesn't have) as a line, or some text inside a line.
  const words = maskWords;
  const lines = (...blocks) => blocks.filter(Boolean).map((el) => maskWhole(el, true));
  const phrase = (el) => maskWhole(el, false);
  // 165%, not the Short's 118%: our masks pad .1em below for descenders, and display type with
  // line-height < 1 overhangs its box, so 118% still left the tops of letters peeking out.
  const rise = (targets, at, stagger = 0.07, duration = 0.62) => {
    if (targets && (targets.length ?? 1)) {
      // Rotating about the top-left corner keeps the far end of a long line inside its mask too.
      tl.fromTo(targets, { yPercent: 165, rotation: 4, transformOrigin: "0% 0%" },
        { yPercent: 0, rotation: 0, duration, stagger, ease: "power4.out", clearProps: "transform" }, at);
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
  const shape = (el, how, at) => shapeIn(tl, el, how, at);
  const emblem = (svg, at) => animateArt(gsap, tl, svg, at);
  return { words, lines, phrase, rise, count, beat, drift, shape, emblem };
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

// ---------- persona emblems ----------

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
  const context = gsap.context(() => {
    const tl = gsap.timeline();
    const m = { gsap, tl, restores, player, card: card.node, ...moves(gsap, tl, restores) };
    card.play(m, card.parts, [...player.querySelectorAll(".story-art i")]);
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
