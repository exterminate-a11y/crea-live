// Holding the button of the page for grown-ups, without waiting for it. Node's own mock timers get confused by a
// timer from an earlier time they were on, and the screen clears the one it had last.

/** `during` gets the function that lets time go by. `send` gives a button an event of a finger. */
export function withFinger(send, during) {
  const real = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
  const timers = new Set();
  let now = 0;
  globalThis.setTimeout = (act, ms) => {
    const timer = { act, at: now + ms };
    timers.add(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => { if (!timers.delete(timer)) real.clearTimeout(timer); };
  try {
    send('pointerdown');
    during((ms) => {
      now += ms;
      for (const timer of [...timers].sort((a, b) => a.at - b.at)) {
        if (timer.at <= now && timers.delete(timer)) timer.act();
      }
    });
  } finally {
    Object.assign(globalThis, real);
  }
}

/** Holds a button for as long as it takes. */
export const hold = (send) => withFinger(send, (wait) => wait(2000));
