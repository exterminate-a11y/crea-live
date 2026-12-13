// The 3D view of a house on a canvas. The scene itself is in scene.js; this file owns WebGL.
//
// Who draws: the view does. Every change asks for one animation frame and that frame calls render(),
// so callers never have to. render() is public for a caller that wants the picture right now; it
// draws only when something changed, so calling it in a loop as well costs nothing.
//
// The canvas must get its size from CSS. The view follows size changes by itself where the browser
// has ResizeObserver; resize() does the same on request.
import { WebGLRenderer } from '../../vendor/three/three.module.js';
import { ViewError } from './errors.js';
import { createHouseScene } from './scene.js';

const MAX_PIXEL_RATIO = 2;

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
  let ratio = 0;
  let sized = false;

  function changed() {
    dirty = true;
    if (asked || lost || typeof requestAnimationFrame !== 'function') return;
    asked = true;
    requestAnimationFrame(() => {
      asked = false;
      render();
    });
  }

  function render() {
    if (!dirty || lost || !sized) return;
    dirty = false;
    renderer.render(house.scene, house.prepare());
  }

  // Resizing clears the canvas, so the new picture is drawn at once instead of a frame later.
  function resize() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const nextRatio = Math.min(globalThis.devicePixelRatio || 1, MAX_PIXEL_RATIO);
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
