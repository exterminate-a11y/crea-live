// Builds the buttons and connects the browser to the app state.

import { ROOM_TYPES, ITEMS, GROUPS, PAINTS, PATTERNS } from '../model/catalog.js';
import { createStore } from '../model/store.js';
import { createView } from '../view/view.js';
import { createSession } from './session.js';
import { createGestures, TAP_SLOP } from './gestures.js';
import { createWalkInput } from './walkinput.js';
import { createLoop } from './loop.js';
import { createHousesScreen } from './houses.js';
import { el, button } from './dom.js';
import { groupFor } from './groups.js';
import { roomButtons, itemButtons, toastGoesLow } from './overlay.js';
import { WORDS } from './words.js';

const LOCK_MS = 350; // ignores the second half of an excited double tap after the screen changes
const REPEAT_MS = 700; // a swatch tapped again within this time stays chosen
const TEXT = '︎'; // asks for a plain arrow instead of an emoji one

const MOTIFS = { stars: '★' + TEXT, hearts: '♥' + TEXT }; // patterns drawn with a letter; the others are in the stylesheet

const body = document.body;
const canvas = document.getElementById('view');
const ui = document.getElementById('ui');

/** Is a #rrggbb color so dark that marks on it have to be lighter? */
function isDark(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.6 + b * 0.1 < 90;
}

/**
 * Like a click, but also while another finger is on the glass: browsers make no click then, and the
 * walk buttons have to work with a thumb on the joystick. With `slide`, a finger that moves away does
 * what it would do beside the button, through `slide.down`, `move` and `up`.
 */
function onTap(node, act, slide = null) {
  let from = null; // { id, x, y, slid }
  let doneAt = -Infinity;
  const end = () => {
    if (from?.slid) {
      slide.up(from.id);
      doneAt = performance.now(); // a click that follows is part of the slide
    }
    from = null;
  };
  node.addEventListener('pointerdown', (e) => {
    end(); // an earlier finger whose end got lost, or a second one
    from = { id: e.pointerId, x: e.clientX, y: e.clientY, slid: false };
  });
  node.addEventListener('pointermove', (e) => {
    if (!slide || from?.id !== e.pointerId) return;
    if (!from.slid) {
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) <= TAP_SLOP) return;
      from.slid = true;
      slide.down(from.id, from.x, from.y);
    }
    slide.move(from.id, e.clientX, e.clientY);
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    node.addEventListener(type, (e) => { if (from?.id === e.pointerId) end(); });
  }
  node.addEventListener('pointerup', (e) => {
    if (from?.id !== e.pointerId) return;
    const tapped = !from.slid && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 28;
    end();
    if (!tapped) return;
    doneAt = performance.now();
    act();
  });
  node.addEventListener('click', () => {
    if (performance.now() - doneAt > REPEAT_MS) act();
  });
}

// --- messages ---

const toast = el('div', 'toast', { role: 'status', 'aria-live': 'polite' });
const noteText = el('p', 'note-text');
const note = el('div', 'note', { role: 'alert', hidden: '' }, noteText,
  button('note-ok', '👍', 'OK', () => {
    if (performance.now() - noteAt < LOCK_MS) return; // a double tap does not dismiss the next message unread
    waiting.shift();
    showNote();
  }, 'OK'));
const waiting = []; // messages not dismissed yet; the first one is shown
let noteAt = -Infinity; // when the one shown now appeared
let toastTimer = null;

function say(text) {
  toast.textContent = text;
  toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('on'), 2800);
}

/** A message that stays until it is dismissed. */
function tell(text) {
  if (waiting.includes(text)) return;
  waiting.push(text);
  if (waiting.length === 1) showNote();
}

/** Takes a message back that has done its work. */
function untell(text) {
  if (!waiting.includes(text)) return;
  waiting.splice(waiting.indexOf(text), 1);
  showNote();
}

function showNote() {
  note.hidden = waiting.length === 0;
  if (!waiting.length) return;
  noteText.textContent = waiting[0];
  noteAt = performance.now();
}

// --- storage ---

/**
 * The browser's storage, asked for at every call: a browser can refuse even to hand it over, and may do so only
 * for a while. The store takes the error for storage that does not work.
 */
const storage = {
  get length() { return window.localStorage.length; },
  key: (n) => window.localStorage.key(n),
  getItem: (key) => window.localStorage.getItem(key),
  setItem: (key, text) => window.localStorage.setItem(key, text),
  removeItem: (key) => window.localStorage.removeItem(key),
};

// --- start ---

export function startApp(view) {
  let session = null;
  let lockUntil = 0;
  let area = null;
  let shown = '';
  let sweep = null;
  let width = innerWidth;
  let houseId = null;
  let toastPlaced = true;

  const lock = () => { lockUntil = performance.now() + LOCK_MS; };
  const press = (fn) => () => {
    if (performance.now() < lockUntil) return;
    letGo();
    fn();
  };

  // Top row
  const undo = button('round', '↩' + TEXT, 'Undo', press(() => session.undo()));
  const redo = button('round', '↪' + TEXT, 'Redo', press(() => session.redo()));
  const warn = button('round warn', '⚠️', 'Not saved. Tap to try again.', press(() => session.retrySave()));
  const walkBtn = button('go', '🚶', 'Walk in my house', press(() => {
    closeSheet();
    const ok = session.enterWalk();
    if (ok) lock();
    else openSheet('rooms');
  }), 'Walk');
  const housesBtn = button('round', '🏘️', WORDS.houses, press(() => { closeSheet(); housesScreen.open(); }));
  const top = el('div', 'top', {}, housesBtn, undo, redo, warn, walkBtn);

  // Bottom bar
  const tools = {
    rooms: button('tool', '🏠', 'Rooms', press(() => pickTool('rooms')), 'Rooms'),
    stuff: button('tool', '🪑', 'Stuff', press(() => pickTool('stuff')), 'Stuff'),
    paint: button('tool', '🎨', 'Paint', press(() => pickTool('paint')), 'Paint'),
  };
  const add = button('add', '➕', 'Add a room', press(() => openSheet(session.state.tool)), 'Add');
  const bar = el('nav', 'bar', { 'aria-label': 'Tools' }, tools.rooms, tools.stuff, tools.paint, add);

  // Paint tray. Tapping a chosen swatch again puts it back; a quick double tap does not count as that.
  let pickedAt = -Infinity;
  const toggler = (key, set, id) => press(() => {
    const again = session.state[key] === id;
    if (again && performance.now() - pickedAt < REPEAT_MS) return;
    pickedAt = performance.now();
    set(again ? null : id);
  });
  const parts = {
    wall: button('part', '🧱', 'Paint walls', press(() => session.setPart('wall')), 'Walls'),
    floor: button('part', '🟫', 'Paint floor', press(() => session.setPart('floor')), 'Floor'),
  };
  const swatches = new Map();
  const row = el('div', 'swatches scroll', { role: 'group', 'aria-label': 'Colors' });
  for (const p of PAINTS) {
    const b = el('button', 'swatch', { type: 'button', 'aria-label': p.label, click: toggler('paintId', (id) => session.setPaint(id), p.id) });
    b.style.backgroundColor = p.color;
    swatches.set(p.id, b);
    row.append(b);
  }
  const chips = new Map();
  const patternRow = el('div', 'patterns scroll', { role: 'group', 'aria-label': 'Patterns' });
  for (const p of PATTERNS) {
    const b = el('button', `swatch chip pattern-${p.id}`, {
      type: 'button', 'aria-label': p.label, click: toggler('patternId', (id) => session.setPattern(id), p.id),
    }, el('span', 'motif', { text: (MOTIFS[p.id] ?? '').repeat(4), 'aria-hidden': 'true' }));
    chips.set(p.id, b);
    patternRow.append(b);
  }
  const tray = el('div', 'tray', { role: 'group', 'aria-label': 'Painting' },
    el('div', 'parts', {}, parts.wall, parts.floor), row, patternRow);

  // Buttons that float around the selection
  const bin = button('float bin', '🗑️', 'Delete', press(() => session.removeSelected()));
  const turnBtn = button('float turn', '↻' + TEXT, 'Turn', press(() => session.rotateSelected()));
  const handle = (side, icon, label) => {
    const b = button('float handle', icon + TEXT, label, () => {});
    b.addEventListener('pointerdown', (e) => pointerDown(e, { handle: side }));
    b.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    return b;
  };
  const floats = {
    bin, turn: turnBtn,
    n: handle('n', '▲', 'Stretch the top side'), s: handle('s', '▼', 'Stretch the bottom side'),
    w: handle('w', '◀', 'Stretch the left side'), e: handle('e', '▶', 'Stretch the right side'),
  };
  for (const f of Object.values(floats)) f.hidden = true;

  // Card sheets
  const cards = el('div', 'cards scroll');
  const roomGroups = new Map(); // room id -> the group last used for it
  const tabs = new Map(GROUPS.map((g) => [g.id, button('tab', g.icon, `${g.label} stuff`, press(() => showGroup(g.id)), g.label)]));
  const tabRow = el('div', 'tabs scroll', { role: 'group', 'aria-label': 'Kinds of stuff' }, ...tabs.values());
  const sheet = el('section', 'sheet', { 'aria-label': 'Pick one' },
    el('div', 'head', {}, tabRow, button('round close', '✕', 'Close', () => closeSheet())), cards);
  const shade = el('div', 'shade', { hidden: '', click: () => closeSheet() });
  sheet.hidden = true;

  const housesScreen = createHousesScreen({ session: () => session, press, lock, tell, untell });

  // Walk controls
  const back = button('go back', '🔨', 'Back to building', () => {}, 'Build');
  onTap(back, press(() => { session.exitWalk(); lock(); }));
  const timeBtn = button('time', '🌙', 'Make it night', () => {});
  const knob = el('div', 'knob');
  const stick = el('div', 'stick', { 'aria-hidden': 'true' }, knob);

  const startHint = el('div', 'start', { text: WORDS.start });
  const safe = el('div', 'safe', { 'aria-hidden': 'true' });

  ui.append(safe, ...Object.values(floats), top, startHint, tray, bar, shade, sheet, stick, timeBtn, back, housesScreen.node, toast, note);

  function sayInView(text) {
    toastPlaced = false;
    say(text);
    loop.wake();
  }

  // --- gestures ---

  const loop = createLoop(frame);
  const gestures = createGestures({
    hitTest: (x, y) => session.hitTest(x, y),
    canDrag: (t) => session.canDrag(t),
    canHold: (t) => session.canHold(t),
    on: Object.fromEntries(
      ['tap', 'hold', 'dragStart', 'dragMove', 'dragEnd', 'dragCancel', 'pan', 'pinch']
        .map((name) => [name, (arg) => session.gestures[name](arg)]),
    ),
  });
  const walkInput = createWalkInput({
    inStickZone: (x, y) => x < innerWidth * 0.45 && y > innerHeight * 0.4,
    onLook: (dx, dy) => { session.look(dx, dy); loop.wake(); },
    onStick: (s) => {
      stick.classList.toggle('on', !!s);
      stick.style.left = s ? `${s.x}px` : '';
      stick.style.top = s ? `${s.y}px` : '';
      knob.style.transform = s ? `translate(${s.dx}px, ${s.dy}px)` : '';
      loop.wake();
    },
  });
  // A swipe that starts on this button looks around like any other.
  onTap(timeBtn, () => { if (performance.now() >= lockUntil) session.toggleTime(); }, walkInput);
  const input = () => (session.state.mode === 'walk' ? walkInput : gestures);

  /** Ends every gesture without an edit; the joystick springs back. */
  function letGo() {
    gestures.cancelAll();
    walkInput.cancelAll();
  }

  function sweepUp() {
    clearTimeout(sweep);
    sweep = null;
    letGo();
  }

  function pointerDown(e, target) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (sweep !== null) sweepUp();
    if (performance.now() < lockUntil) return;
    // The canvas captures handle drags too, because a handle moves or hides while it is dragged.
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the finger is already up */ }
    input().down(e.pointerId, e.clientX, e.clientY, target);
  }
  canvas.addEventListener('pointerdown', (e) => pointerDown(e));
  canvas.addEventListener('pointermove', (e) => input().move(e.pointerId, e.clientX, e.clientY));
  canvas.addEventListener('pointerup', (e) => input().up(e.pointerId, e.clientX, e.clientY));
  for (const type of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => input().cancel(e.pointerId));
  }
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (session.state.mode === 'build') {
      session.gestures.pinch({ factor: Math.exp(-e.deltaY * 0.002), x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
    }
  }, { passive: false });
  // With no finger left on the glass, any gesture still running has lost its "up" event.
  // The short wait leaves time for an "up" that arrives after the touch event.
  for (const type of ['touchend', 'touchcancel']) {
    window.addEventListener(type, (e) => {
      if (e.touches.length > 0) return;
      clearTimeout(sweep);
      sweep = setTimeout(sweepUp, 50);
    });
  }

  // --- drawing ---

  function clearArea() {
    if (!area) {
      const c = canvas.getBoundingClientRect();
      const s = safe.getBoundingClientRect();
      area = {
        x0: Math.max(c.left, s.left) + 4, x1: Math.min(c.right, s.right) - 4,
        y0: top.getBoundingClientRect().bottom + 4, y1: Math.min(c.bottom, s.bottom) - 4,
      };
    }
    return area;
  }

  function frame(seconds) {
    const walking = session.state.mode === 'walk';
    if (walking && walkInput.moving) session.walk(walkInput.vector, seconds);
    if (walking) session.movePets(seconds);
    if (!walking) placeFloats();
    view.render();
    return walking && !document.hidden && (walkInput.moving || session.state.hasPets);
  }

  function placeFloats() {
    const rect = session.selectionRect();
    const { sel } = session.state;
    // Things level with the top buttons can be seen between them.
    const sight = { ...clearArea(), y0: 0 };
    const spots = !rect ? {} : sel.itemId ? itemButtons(rect, clearArea(), sight) : session.state.tool === 'rooms' ? roomButtons(rect, clearArea()) : {};
    for (const [name, node] of Object.entries(floats)) {
      const p = spots[name];
      node.hidden = !p;
      if (p) node.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
    }
    if (!toastPlaced) {
      toastPlaced = true;
      toast.classList.toggle('low', toastGoesLow(Object.values(spots), clearArea()));
    }
  }

  function refresh() {
    loop.wake();
    if (!session) return;
    const s = session.state;
    if (session.house.id !== houseId) {
      houseId = session.house.id;
      roomGroups.clear(); // room ids start again in every house
    }
    const key = JSON.stringify([s.mode, s.tool, s.paintId, s.patternId, s.part, s.time, s.saveOk, s.canUndo, s.canRedo, s.empty]);
    if (key === shown) return;
    shown = key;
    body.dataset.mode = s.mode;
    body.dataset.tool = s.tool;
    area = null;
    // Done with `hidden` and not in the stylesheet, so that build buttons are gone while walking in any case.
    const walking = s.mode === 'walk';
    for (const node of [top, bar, tray]) node.hidden = walking;
    for (const node of [stick, timeBtn, back]) node.hidden = !walking;
    if (walking) for (const node of Object.values(floats)) node.hidden = true;
    undo.disabled = !s.canUndo;
    redo.disabled = !s.canRedo;
    warn.hidden = s.saveOk;
    for (const [name, b] of Object.entries(tools)) b.setAttribute('aria-pressed', String(name === s.tool));
    for (const [name, b] of Object.entries(parts)) b.setAttribute('aria-pressed', String(name === s.part));
    for (const [id, b] of swatches) b.setAttribute('aria-pressed', String(id === s.paintId));
    for (const [id, b] of chips) b.setAttribute('aria-pressed', String(id === s.patternId));
    // The pattern chips wear the chosen color, so they show what a tap on a room will give.
    const { color } = PAINTS.find((p) => p.id === s.paintId) ?? { color: '#fffdf7' };
    tray.style.setProperty('--paint', color);
    tray.style.setProperty('--mark', isDark(color) ? 'rgb(255 255 255 / 45%)' : 'rgb(0 0 0 / 32%)');
    const night = s.time === 'night';
    timeBtn.setAttribute('aria-label', night ? 'Make it day' : 'Make it night');
    timeBtn.children[0].textContent = night ? '☀️' : '🌙';
    timeBtn.classList.toggle('night', night);
    add.setAttribute('aria-label', s.tool === 'stuff' ? 'Add stuff' : 'Add a room');
    add.classList.toggle('pulse', s.empty);
    startHint.hidden = walking || !s.empty;
  }

  // --- sheets ---

  function pickTool(tool) {
    closeSheet();
    session.setTool(tool);
  }

  function openSheet(kind) {
    const room = kind === 'stuff' ? session.targetRoom() : null;
    tabRow.hidden = !room;
    if (room) showGroup(groupFor(room, roomGroups));
    else {
      cards.replaceChildren();
      if (kind === 'stuff') sayInView(WORDS.roomFirst);
      for (const r of ROOM_TYPES) cards.append(card(r, () => session.addRoom(r.id)));
    }
    sheet.hidden = false;
    shade.hidden = false;
    cards.scrollTop = 0;
  }

  function showGroup(id) {
    roomGroups.set(session.targetRoom().id, id);
    for (const [name, b] of tabs) b.setAttribute('aria-pressed', String(name === id));
    cards.replaceChildren(...ITEMS.filter((it) => it.group === id).map((it) => card(it, () => session.addItem(it.kind))));
    cards.scrollTop = 0;
  }

  function card({ icon, label }, choose) {
    return button('card', icon, label, press(() => {
      closeSheet();
      choose();
    }), label);
  }

  function closeSheet() {
    if (sheet.hidden) return;
    sheet.hidden = true;
    shade.hidden = true;
    lock();
  }

  // --- page events ---

  function resized() {
    letGo();
    area = null;
    view.resize();
    // After turning the phone, the old zoom and position rarely suit the new shape. Only turning changes
    // the width; a keyboard or a browser bar takes height.
    if (innerWidth !== width) {
      width = innerWidth;
      session.reframe();
    }
    refresh();
    frame(0);
  }

  session = createSession({
    view, store: createStore(storage), clearArea, onChange: refresh, say: sayInView, tell,
    letGo: () => { letGo(); closeSheet(); },
  });
  refresh();
  view.resize();
  session.start();

  new ResizeObserver(resized).observe(canvas);
  window.addEventListener('resize', resized);
  window.addEventListener('orientationchange', letGo);
  window.addEventListener('blur', letGo);
  window.addEventListener('pagehide', leave);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) leave();
    else comeBack();
  });
  window.addEventListener('pageshow', comeBack); // also when the browser brings back a page it had put away
  // Another tab has saved. A hidden page waits until it is shown.
  window.addEventListener('storage', () => { if (!document.hidden) catchUp(); });
  canvas.addEventListener('webglcontextrestored', () => resized());

  function catchUp() {
    session.catchUp();
    housesScreen.refresh();
  }

  function comeBack() {
    catchUp();
    loop.wake();
  }

  function leave() {
    letGo();
    session.flush();
    loop.stop();
  }

  started();
}

/** Takes away the words in index.html about an app that is still loading. They stay when the app does not get this far. */
function started() {
  document.getElementById('not-yet')?.remove();
}

/** Turns off browser gestures that would fight with building. */
function calmBrowser() {
  const stop = (e) => { if (e.cancelable) e.preventDefault(); };
  const within = (e, selector) => e.target instanceof Element && e.target.closest(selector);
  const firm = { passive: false };
  // Safari's own pinch events; it zooms the page in spite of user-scalable=no.
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(type, stop, firm);
  for (const type of ['contextmenu', 'selectstart', 'dragstart', 'dblclick']) {
    // A name being typed can be selected and pasted into.
    document.addEventListener(type, (e) => { if (!within(e, 'input')) stop(e); });
  }
  document.addEventListener('touchmove', (e) => {
    // In a name, a moving finger moves the cursor.
    if (!within(e, '.scroll, input') || e.touches.length > 1) stop(e);
  }, firm);
  document.addEventListener('wheel', (e) => { if (e.ctrlKey) stop(e); }, firm);
}

calmBrowser();
let view = null;
try {
  view = createView(canvas);
} catch (e) {
  console.error(e);
  body.dataset.mode = 'broken';
  started();
  ui.append(el('div', 'broken', { role: 'alert' },
    el('div', 'broken-icon', { text: '🧊', 'aria-hidden': 'true' }), el('p', '', { text: WORDS.no3d })));
}
if (view) startApp(view);
