// Runs `frame(seconds)` on animation frames, and only for as long as it returns true.
// The first frame after a rest gets 0 seconds, so time spent idle or in the background is not replayed.

export function createLoop(frame, {
  request = (fn) => requestAnimationFrame(fn),
  cancel = (id) => cancelAnimationFrame(id),
} = {}) {
  let id = null;
  let last = null;

  function tick(now) {
    id = null;
    const seconds = last === null ? 0 : Math.max(0, (now - last) / 1000);
    last = now;
    if (frame(seconds)) {
      if (id === null) id = request(tick);
    } else if (id === null) last = null;
  }

  return {
    wake() { if (id === null) id = request(tick); },
    stop() {
      if (id !== null) cancel(id);
      id = null;
      last = null;
    },
    get running() { return id !== null; },
  };
}
