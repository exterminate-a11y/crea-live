// The 3D view of a house on a canvas. The scene itself is in scene.js; this file owns WebGL.
//
// Who draws: the view does. Every change asks for one animation frame and that frame calls render(),
// so callers never have to. render() is public for a caller that wants the picture right now; it
// draws only when something changed, so calling it in a loop as well costs nothing. Between setBusy(true) and setBusy(false) every frame
// is drawn.
//
// The canvas must get its size from CSS. The view follows size changes by itself where the browser
// has ResizeObserver; resize() does the same on request.
import { WebGLRenderer } from '../../vendor/three/three.module.js';
import { ViewError } from './errors.js';
import { createHouseScene } from './scene.js';

const MAX_PIXEL_RATIO = 2;
// When movement is slow the picture gets coarser, one step at a time, down to one pixel per CSS pixel.
const COARSER = [1.5, 1];
const SLOW_MS = 40; // under 25 frames a second; phones saving battery run at 30 and are left alone
const PAUSE_MS = 1000; // longer than this, the page was in the background
const SAMPLE = 24; // frames looked at before deciding

// Throws a ViewError with code 'NO_WEBGL' when 3D cannot start.
// `makeRenderer` is for tests, which have no WebGL.
export function createView(canvas, makeRenderer = (options) => new WebGLRenderer(options)) {
  if (typeof canvas?.getBoundingClientRect !== 'function') throw new ViewError('BAD_INPUT', 'createView needs a canvas');
  let renderer;
  try {
    renderer = makeRenderer({ canvas, antialias: true, alpha: false, stencil: false });
  } catch (cause) {
    throw new ViewError('NO_WEBGL', '3D graphics could not start on this device', { cause });
  }

  const house = createHouseScene();
  let dirty = false;
  let asked = false;
  let lost = false;
  let busy = false;
  let ratio = 0;
  let sized = false;
  let cap = MAX_PIXEL_RATIO;
  let timing = false;
  let times = [];

  function changed() {
    dirty = true;
    if (asked || lost || typeof requestAnimationFrame !== 'function') return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      if (busy) changed(); // keeps going until setBusy(false)
      render();
    });
  }

  function render() {
    if (!dirty || lost || !sized) return;
    dirty = false;
    const start = performance.now();
    renderer.render(house.scene, house.prepare());
    watchSpeed(start);
  }

  // Times the step from the start of a picture to the next animation frame, which comes late when
  // drawing is slow.
  // The time between pictures would not do: a finger that moves slowly asks for few of them.
  // The middle value of a sample counts, so single hiccups do not matter.
  function watchSpeed(start) {
    if (timing || typeof requestAnimationFrame !== 'function' || !COARSER.some((step) => step < ratio)) return;
    timing = true;
    requestAnimationFrame(() => {
      timing = false;
      const took = performance.now() - start;
      if (took > PAUSE_MS) return;
      times.push(took);
      if (times.length < SAMPLE) return;
      const middle = times.sort((a, b) => a - b)[SAMPLE / 2];
      times = [];
      if (middle <= SLOW_MS) return;
      cap = COARSER.find((step) => step < ratio);
      resize();
    });
  }

  // Resizing clears the canvas, so the new picture is drawn at once instead of a frame later.
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const nextRatio = Math.min(globalThis.devicePixelRatio || 1, cap);
    if (!(width > 0 && height > 0)) return;
    if (!house.setSize(width, height) && nextRatio === ratio) return;
    ratio = nextRatio;
    sized = true;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    changed();
    render();
  }

  // Phones take WebGL away from pages in the background. three.js uploads everything again after a
  // restore; what is left to do here is to stop drawing in between and draw once afterwards.
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    lost = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    changed();
  });
  // Some browsers hand back an empty canvas after a visit to another app.
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (!document.hidden) changed();
  });

  resize();
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(canvas);

  const local = (clientX, clientY) => {
    const box = canvas.getBoundingClientRect();
    return [clientX - box.left, clientY - box.top];
  };

  return {
    setHouse(next) { if (house.setHouse(next)) changed(); },
    setSelection(next) { house.setSelection(next); changed(); },
    setMode(mode) { if (house.setMode(mode)) changed(); },
    setTime(time) { if (house.setTime(time)) changed(); },
    setPets(list) { if (house.setPets(list)) changed(); },
    // Draws every frame while something is dragged. Pictures that come one at a time, with time to
    // spare in between, say little about whether the phone keeps up.
    setBusy(next) {
      if (typeof next !== 'boolean') throw new ViewError('BAD_INPUT', 'setBusy needs true or false');
      if (next === busy) return;
      busy = next;
      if (busy) changed();
    },
    setWalker(walker) { house.setWalker(walker); changed(); },
    preview(next) { if (house.preview(next)) changed(); },
    // pick, toScreen and the camera moves below work on the build-mode camera, in either mode.
    pick: (clientX, clientY) => house.pick(...local(clientX, clientY)),
    toScreen(x, z) {
      const box = canvas.getBoundingClientRect(), p = house.toScreen(x, z);
      return { x: p.x + box.left, y: p.y + box.top };
    },
    panBy(dx, dy) { house.panBy(dx, dy); changed(); },
    zoomBy(factor, clientX, clientY) { house.zoomBy(factor, ...local(clientX, clientY)); changed(); },
    frameHouse() { house.frameHouse(); changed(); },
    resize,
    render,
  };
}
