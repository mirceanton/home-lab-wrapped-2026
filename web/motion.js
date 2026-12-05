// Card motion: an iris wipe between themes, word-by-word headlines, count-ups and
// springy lists. Everything runs inside one gsap.context so showCard can revert it.
// Callers skip all of this when GSAP is missing or the viewer prefers reduced motion.

const numbers = new Intl.NumberFormat("en-US");

// Wrap each word of a heading's own text in a span so it can rise in on its own.
// Child elements (year, bot suffix) move as single units. Idempotent per node.
function splitWords(heading) {
  if (heading.dataset.split) return heading.querySelectorAll(":scope > .word, :scope > :not(.word)");
  heading.dataset.split = "1";
  for (const child of [...heading.childNodes]) {
    if (child.nodeType !== Node.TEXT_NODE || !child.textContent.trim()) continue;
    const parts = child.textContent.split(/(\s+)/);
    const fragment = document.createDocumentFragment();
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) fragment.append(part);
      else {
        const word = document.createElement("span");
        word.className = "word";
        word.textContent = part;
        fragment.append(word);
      }
    }
    child.replaceWith(fragment);
  }
  return heading.querySelectorAll(":scope > .word, :scope > :not(.word)");
}

// Count a formatted number ("3,011", "42%") up from zero, ending on the exact original text.
function countUp(gsap, node, duration, delay) {
  const original = node.firstChild?.nodeType === Node.TEXT_NODE ? node.firstChild : null;
  if (!original) return;
  const text = original.textContent;
  const match = text.match(/^(\D*)([\d,]+)(\D*)$/);
  if (!match) return;
  const target = Number(match[2].replace(/,/g, ""));
  if (!Number.isFinite(target) || target < 2) return;
  const state = { value: 0 };
  gsap.to(state, {
    value: target,
    duration,
    delay,
    ease: "power3.out",
    onUpdate: () => { original.textContent = `${match[1]}${numbers.format(Math.round(state.value))}${match[3]}`; },
    onComplete: () => { original.textContent = text; },
    onInterrupt: () => { original.textContent = text; },
  });
  // gsap.context().revert() doesn't know about text, so restore it on revert too.
  return () => { original.textContent = text; };
}

let wipe;

// Paint the outgoing theme on an overlay, then shrink it away toward where the tap came from.
export function iris(gsap, player, direction) {
  const style = getComputedStyle(player);
  wipe ??= Object.assign(document.createElement("div"), { className: "theme-wipe" });
  wipe.setAttribute("aria-hidden", "true");
  wipe.style.backgroundColor = style.backgroundColor;
  wipe.style.backgroundImage = style.backgroundImage;
  player.querySelector(".story-art").after(wipe);
  return () => {
    const x = direction < 0 ? "12%" : "88%";
    gsap.fromTo(wipe,
      { clipPath: `circle(150% at ${x} 88%)` },
      { clipPath: `circle(0% at ${x} 88%)`, duration: .55, ease: "power3.inOut",
        onComplete: () => wipe.remove() });
  };
}

export function animateCard(gsap, card, player, direction) {
  const restores = [];
  const node = card.node;
  const shift = direction < 0 ? -1 : 1;
  const context = gsap.context(() => {
    const tl = gsap.timeline({ defaults: { ease: "power3.out" } });

    // Background shapes: swing in, then keep drifting while the card is up.
    const shapes = player.querySelectorAll(".story-art i");
    tl.from(shapes, {
      scale: 0, rotation: (i) => (i % 2 ? 1 : -1) * 70 * shift, opacity: 0,
      duration: .8, stagger: .08, ease: "back.out(1.6)",
    }, 0);
    shapes.forEach((shape, i) => {
      gsap.to(shape, {
        y: i % 2 ? -14 : 12, x: i === 2 ? -10 : 6, rotation: `+=${i % 2 ? -8 : 10}`,
        duration: 3 + i * .7, ease: "sine.inOut", yoyo: true, repeat: -1, delay: .8,
      });
    });

    const children = [...node.children];
    const headings = children.filter((child) => child.matches("h2"));
    const others = children.filter((child) => !child.matches("h2"));

    // Everything except headlines slides in from the side we're travelling to.
    tl.from(others, { opacity: 0, x: 28 * shift, duration: .5, stagger: .06, clearProps: "transform,opacity" }, .12);

    // Headlines rise word by word.
    headings.forEach((heading) => {
      const words = splitWords(heading);
      tl.from(words, {
        yPercent: 90, rotation: 6 * shift, opacity: 0, duration: .6, stagger: .07,
        ease: "back.out(1.7)", clearProps: "transform,opacity",
      }, .05);
    });

    // Big numbers and list counts tick up.
    node.querySelectorAll(".stat-number, .track-count, .app-grid dd").forEach((number, i) => {
      const restore = countUp(gsap, number, number.matches(".stat-number") ? 1.3 : .9, .2 + i * .05);
      if (restore) restores.push(restore);
    });
    node.querySelectorAll(".stat-number").forEach((number) => {
      tl.from(number, { scale: .6, duration: .9, ease: "elastic.out(1, .55)", clearProps: "transform" }, .1);
    });

    // Badges pop.
    tl.from(node.querySelectorAll(".badge"), {
      scale: 0, rotation: -8, duration: .55, ease: "back.out(2.2)", clearProps: "transform",
    }, .35);

    // Ranked rows cascade in, then their bars fill.
    const rows = node.querySelectorAll(".track-list li");
    tl.from(rows, { x: 60 * shift, opacity: 0, duration: .5, stagger: .07, clearProps: "transform,opacity" }, .3);
    tl.from(node.querySelectorAll(".track-bar"), {
      scaleX: 0, duration: .7, stagger: .07, ease: "power2.out", clearProps: "transform",
    }, .55);

    // Meters and charts grow.
    tl.from(node.querySelectorAll(".share-meter span"), {
      width: 0, duration: 1.1, ease: "power2.inOut", clearProps: "width",
    }, .45);
    tl.from(node.querySelectorAll(".chart-bars span"), {
      scaleY: 0, duration: .6, stagger: { each: .02, from: "center" },
      ease: "back.out(2)", transformOrigin: "bottom center", clearProps: "transform",
    }, .35);
    tl.from(node.querySelectorAll(".app-grid > div"), {
      y: 24, scale: .9, opacity: 0, duration: .5, stagger: .08, ease: "back.out(1.8)",
      clearProps: "transform,opacity",
    }, .3);
  }, node);
  return {
    revert() {
      context.revert();
      restores.forEach((restore) => restore());
    },
  };
}
