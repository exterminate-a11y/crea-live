// The 3D view of a house on a canvas. The scene itself is in scene.js; this file owns WebGL.
//
// Who draws: the view does. Every change asks for one animation frame and that frame calls render(),
// so callers never have to. render() is public for a caller that wants the picture right now; it
// draws only when something changed, so calling it in a loop as well costs nothing. Between
// setBusy(true) and setBusy(false) every frame is drawn.
//
// The canvas must get its size from CSS. The view follows size changes by itself where the browser
// has ResizeObserver; resize() does the same on request.
import { WebGLRenderer } from '../../vendor/three/three.module.js';
import { finite, reading, ViewError } from './errors.js';
import { createHouseScene } from './scene.js';

const MAX_PIXEL_RATIO = 2;
// When movement is slow the picture gets coarser, one step at a time, down to one pixel per CSS pixel.
const COARSER = [1.5, 1];
const SLOW_MS = 40; // under 25 frames a second; phones saving battery run at 30 and are left alone
const SAMPLE_MS = 1000; // drawing time looked at before deciding

// Throws a ViewError with code 'NO_WEBGL' when 3D cannot start.
// `makeRenderer` is for tests, which have no WebGL.
export function createView(canvas, makeRenderer = (options) => new WebGLRenderer(options)) {
  if (reading('The canvas', () => typeof canvas?.getBoundingClientRect) !== 'function') throw new ViewError('BAD_INPUT', 'createView needs a canvas');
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
  let timing = false; // a picture is being timed ...
  let start = null; // ... since then; null when its time will not count
  let frames = []; // how long pictures took

  function changed() {
    dirty = true;
    if (asked || lost || typeof requestAnimationFrame !== 'function') return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      render();
      if (busy) changed(); // keeps going until setBusy(false)
    });
  }

  function render() {
    if (!dirty || lost || !sized) return;
    dirty = false;
    watchSpeed();
    renderer.render(house.scene, house.prepare());
  }

  function coarser() {
    cap = COARSER.find((step) => step < ratio);
    resize();
  }

  const coarsest = () => !COARSER.some((step) => step < ratio);

  // Times a picture from its start to the next animation frame, which comes late when drawing is slow.
  // It counts only when the next picture is asked for by then, as in a drag, a walk or while pets move.
  // A picture on its own says little about whether the phone keeps up, and a rest is never timed.
  function watchSpeed() {
    if (timing || typeof requestAnimationFrame !== 'function' || coarsest()) return;
    timing = true;
    start = performance.now();
    requestAnimationFrame(() => {
      timing = false;
      if (start !== null && asked) judge(performance.now() - start);
    });
  }

  // The longest time is left out: it may be a hiccup or a visit to another app. The middle one of the
  // others counts, once they fill a second; of two, that is the shorter one. Short moves add up.
  function judge(took) {
    frames.push(took);
    const rest = [...frames].sort((a, b) => a - b).slice(0, -1);
    if (rest.length < 2 || rest.reduce((sum, ms) => sum + ms, 0) < SAMPLE_MS) return;
    frames = [];
    if (rest[(rest.length - 1) >> 1] > SLOW_MS) coarser();
  }

  function forgetFrames() {
    frames = [];
    start = null;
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
    forgetFrames();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    changed();
  });
  // Some browsers hand back an empty canvas after a visit to another app.
  globalThis.document?.addEventListener('visibilitychange', () => {
    forgetFrames();
    if (!document.hidden) changed();
  });

  resize();
  if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(canvas);

  // Checks before it subtracts, which would make numbers of null, '' and the like.
  const local = (clientX, clientY) => {
    finite(clientX, 'x');
    finite(clientY, 'y');
    const box = canvas.getBoundingClientRect();
    return [clientX - box.left, clientY - box.top];
  };

  return {
    setHouse(next) { if (house.setHouse(next)) changed(); },
    setSelection(next) { house.setSelection(next); changed(); },
    setMode(mode) { if (house.setMode(mode)) changed(); },
    setTime(time) { if (house.setTime(time)) changed(); },
    setPets(list) { if (house.setPets(list)) changed(); },
    // Draws every frame while something is dragged, also when the finger is slow, so that slow drawing
    // is noticed.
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
    frameRoom(roomId) { house.frameRoom(roomId); changed(); },
    buildScale: () => house.buildScale(),
    resize,
    render,
  };
}
