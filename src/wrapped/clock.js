// Installed before the player's scripts in ?render=video. Time stands still until the renderer moves
// it: timers, animation frames, Date.now/performance.now (GSAP's clock) and CSS animations all run
// on __clock, so frame n always shows exactly what the story looks like n/fps seconds in.
(() => {
  if (!/[?&]render=video(&|$)/.test(location.search)) return;
  const epoch = Date.now();
  let now = 0;
  let seq = 0;
  const timers = new Map();
  const frames = new Map();
  const css = new WeakMap();
  Date.now = () => epoch + now;
  performance.now = () => now;
  const call = (fn, args) => {
    if (typeof fn !== "function") return;
    try { fn(...args); } catch (error) { console.error(error); }
  };
  const later = (fn, ms, args, repeat) => {
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(++seq, { at: now + delay, every: repeat ? Math.max(1, delay) : 0, fn, args, seq });
    return seq;
  };
  window.setTimeout = (fn, ms, ...args) => later(fn, ms, args, false);
  window.setInterval = (fn, ms, ...args) => later(fn, ms, args, true);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (fn) => { frames.set(++seq, fn); return seq; };
  window.cancelAnimationFrame = (id) => { frames.delete(id); };

  function advance(until) {
    for (;;) {  // timers in due order, each seeing its own due time
      let due;
      for (const [id, timer] of timers) {
        if (timer.at <= until && (!due || timer.at < due[1].at || (timer.at === due[1].at && timer.seq < due[1].seq))) due = [id, timer];
      }
      if (!due) break;
      const [id, timer] = due;
      now = Math.max(now, timer.at);
      if (timer.every) timer.at += timer.every; else timers.delete(id);
      call(timer.fn, timer.args);
    }
    now = until;
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) call(callback, [now]);
    for (const animation of document.getAnimations()) {
      if (!css.has(animation)) { animation.pause(); css.set(animation, now - (animation.currentTime || 0)); }
      animation.currentTime = now - css.get(animation);
    }
  }

  let origin = 0;
  let frame = -1;
  let fps = 30;
  Object.defineProperty(window, "__clock", {
    value: {
      // Frame 0 is now. Called once, when the story is on screen and its fonts have loaded.
      begin(rate) { fps = rate; origin = now; frame = -1; },
      // Plays every frame up to n (as if the story had run in real time) and leaves n on screen.
      to(n) { while (frame < n) { frame += 1; advance(origin + (frame * 1000) / fps); } return frame; },
    },
  });
})();
