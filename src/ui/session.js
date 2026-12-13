// App state: mode, tool, selection, undo history and saving. No DOM.
// Changes the house only through model functions, and tells the view what to draw.

import * as model from '../model/house.js';
import { groups } from '../model/layout.js';
import { createHistory } from '../model/history.js';
import { startWalk, buildWorld, step } from '../model/walk.js';
import { createPets, stepPets } from '../model/pets.js';
import { itemKind } from '../model/catalog.js';
import { ModelError } from '../model/errors.js';
import { screenRect, mostVisible, overlapArea } from './overlay.js';
import { walkDelta, turn, capped } from './walkinput.js';
import { WORDS } from './words.js';

const HINT_LIMIT = 2;
const REACH = 12; // cells an edge can travel in one drag; the model allows no bigger room

// A room is close enough to furnish when it fills this share of the clear area, across or down, or when
// its cells are this many pixels wide. Framing a room fills more than that, or reaches bigger cells.
const CLOSE_SHARE = 0.7;
const CLOSE_SCALE = 48;

/** The model said no to this edit, as opposed to something being broken. */
const refused = (e) => e instanceof ModelError && !e.code.startsWith('bad-');

const byId = (list, id) => list.find((x) => x.id === id);

/**
 * @param {object} o
 * @param {object} o.view the 3D view, or anything with the same methods
 * @param {object} o.store from createStore()
 * @param {() => {x0:number,y0:number,x1:number,y1:number}} o.clearArea screen area not covered by buttons
 * @param {() => void} [o.onChange] something the buttons show has changed
 * @param {(text: string) => void} [o.say] show a passing message
 * @param {(text: string) => void} [o.tell] show a message that waits to be dismissed
 * @param {(error: unknown) => void} [o.report] record an unexpected error
 * @param {() => void} [o.letGo] end every touch; called before a house from another tab comes in
 */
export function createSession({
  view, store, clearArea,
  onChange = () => {}, say = () => {}, tell = say, report = (e) => console.error(e), letGo = () => {},
}) {
  let mode = 'build';
  let tool = 'rooms'; // rooms | stuff | paint
  let sel = null; // { roomId } | { itemId } | null
  let paintId = null; // null: leave the color as it is
  let patternId = null; // null: leave the pattern as it is
  let part = 'wall'; // wall | floor
  let closeUp = null; // id of the room the app zoomed to, until the camera is moved again
  let drag = null; // { kind, id, dx, dz, next, ... }
  let walker = null;
  let world = null;
  let pets = null; // state for stepPets while walking, when the house has pets
  let time = 'day'; // day | night
  let unsaved = false;
  let lost = false; // the stored copy of the house on the screen is gone or broken
  let warned = false; // the player knows that another tab changed the house too
  let saveOk = true;
  let untold = false; // saveOk is false, but no save has failed yet; the first that does is told
  let frozen = false; // true: leave the stored house alone
  const hints = new Map();

  const loaded = loadHouse();
  let history = createHistory(loaded ?? model.createHouse());
  const house = () => history.current;

  // --- saving ---

  function loadHouse() {
    let result;
    try {
      result = store.load();
    } catch (e) {
      report(e);
      result = { house: null, problem: 'damaged' };
    }
    if (result.problem) {
      // The store copies a damaged save aside before replacing it. A save from a newer app is
      // healthy and worth more than anything built on top of it, so it is left alone.
      frozen = result.problem === 'newer-save';
      saveOk = result.problem === 'damaged';
      tell(WORDS.load[result.problem] ?? WORDS.load.unavailable);
    }
    return result.house;
  }

  /** True when the house is safely stored. */
  function save() {
    if (frozen) return false;
    let result;
    try {
      result = store.save(house());
    } catch (e) {
      report(e);
      result = { ok: false, problem: 'unavailable' };
    }
    if (result.ok) unsaved = lost = warned = false;
    else if (saveOk || untold) tell(WORDS.save[result.problem] ?? WORDS.save.unavailable);
    saveOk = result.ok;
    untold = false;
    return result.ok;
  }

  /** A second try, asked for by the player. */
  function retrySave() {
    const before = saveOk;
    saveOk = true; // so a new failure is told again
    const ok = save();
    if (frozen) {
      saveOk = before;
      tell(WORDS.load['newer-save']);
    } else if (ok) say(WORDS.saved);
    onChange();
    return ok;
  }

  /**
   * Takes over the house when another tab has stored a later one. To be called when this tab is shown again
   * and when another tab saves.
   */
  function catchUp() {
    try {
      const news = store.news();
      if (news) takeIn(news);
    } catch (e) {
      report(e);
    }
  }

  /**
   * Saves what is not in the store, or not any more. To be called when this tab is left. What another tab has
   * stored in the meantime stays; a house that is only on the screen is then set aside.
   */
  function flush() {
    try {
      const news = store.news();
      if (news?.house || news?.problem === 'newer-save') {
        if ((unsaved || lost) && !frozen) store.setAside(house());
        return;
      }
      if (news && house().rooms.length > 0) lost = true;
    } catch (e) {
      report(e);
    }
    if (unsaved || lost) { save(); onChange(); }
  }

  function takeIn({ house: stored, problem }) {
    if (problem === 'newer-save') {
      if (frozen) return;
      frozen = true;
      saveOk = false;
      tell(WORDS.load['newer-save']);
      onChange();
      return;
    }
    if (mode !== 'build') return; // the house has to stay as it is during a walk; exitWalk looks again
    const now = house();
    if (!stored) {
      lost = now.rooms.length > 0;
      return;
    }
    const other = stored.id !== now.id && now.rooms.length > 0;
    // What is only on the screen stays there. The store keeps a copy of the other one if it is saved after all.
    if (unsaved || (other && !store.setAside(now).ok)) {
      if (!warned && !frozen) tell(WORDS.twoTabs.changed);
      warned = true;
      untold ||= saveOk;
      saveOk = false; // shows the button the message names
      onChange();
      return;
    }
    const { house: next } = store.load();
    if (!next) return;
    letGo();
    dragCancel();
    // A new history: undo would put the house from before back over the work from the other tab.
    history = createHistory(next);
    sel = null;
    lost = warned = frozen = false;
    saveOk = true;
    show();
    showAll();
    if (other) tell(WORDS.twoTabs.other);
  }

  // --- drawing ---

  function show() {
    if (sel?.roomId && !byId(house().rooms, sel.roomId)) sel = null;
    if (sel?.itemId && !byId(house().items, sel.itemId)) sel = null;
    view.setHouse(house());
    showSelection();
  }

  function showSelection() {
    view.setSelection(mode === 'build' ? sel : null);
    onChange();
  }

  function select(next) {
    sel = next;
    showSelection();
  }

  function commit(next) {
    // The walls a walker bumps into are worked out on entry, so the house has to stay as it is.
    if (mode !== 'build') return;
    const cutOff = groups(next).length > Math.max(1, groups(house()).length);
    history.push(next);
    unsaved = true;
    show();
    save();
    if (cutOff) say(WORDS.apart);
    onChange();
  }

  /** Runs an edit; a refusal from the model becomes a message instead of an error. */
  function attempt(fn, words = WORDS.noFit) {
    try {
      return fn();
    } catch (e) {
      if (!refused(e)) report(e);
      say(words);
      return null;
    }
  }

  function hint(words) {
    const n = hints.get(words) ?? 0;
    hints.set(words, n + 1);
    if (n < HINT_LIMIT) say(words);
  }

  const roomRect = (r) => ({ x0: r.x, z0: r.z, x1: r.x + r.w, z1: r.z + r.d });

  function itemCentre(h, id) {
    const item = byId(h.items, id);
    const room = byId(h.rooms, item.roomId);
    return { x: room.x + item.x, z: room.z + item.z };
  }

  // --- camera moves made by the app ---

  const onScreen = (rect) => screenRect(view.toScreen, rect);

  function inSight(rect) {
    const r = onScreen(rect);
    const a = clearArea();
    return r.x0 >= a.x0 && r.x1 <= a.x1 && r.y0 >= a.y0 && r.y1 <= a.y1;
  }

  function showAll() {
    closeUp = null;
    view.frameHouse();
  }

  function zoomTo(roomId) {
    closeUp = roomId;
    view.frameRoom(roomId);
  }

  function drawnSmall(room) {
    const r = onScreen(roomRect(room));
    const a = clearArea();
    const share = Math.max((r.x1 - r.x0) / (a.x1 - a.x0), (r.y1 - r.y0) / (a.y1 - a.y0));
    return share < CLOSE_SHARE && view.buildScale() < CLOSE_SCALE;
  }

  /** Zooms to the room of the selected thing, unless it is close already and the thing is in sight. */
  function comeClose() {
    const room = targetRoom();
    // A room may be larger than the screen, so seeing a part of it is enough.
    const seen = sel.itemId
      ? inSight(model.itemRect(house(), byId(house().items, sel.itemId)))
      : overlapArea(onScreen(roomRect(room)), clearArea()) > 0;
    if (!seen || drawnSmall(room)) zoomTo(room.id);
  }

  /** Suits the camera to a new screen shape. */
  function reframe() {
    if (closeUp && byId(house().rooms, closeUp)) zoomTo(closeUp);
    else showAll();
  }

  // --- dragging ---

  function hitTest(x, y) {
    const hit = view.pick(x, y) ?? {};
    const item = hit.itemId ? byId(house().items, hit.itemId) : null;
    return { itemId: item?.id ?? null, roomId: item?.roomId ?? hit.roomId ?? null };
  }

  function canDrag(t) {
    if (mode !== 'build') return false;
    if (t.handle) return true;
    if (tool === 'rooms') return !!t.roomId && t.roomId === sel?.roomId;
    if (tool === 'stuff') return !!t.itemId;
    return false;
  }

  const canHold = (t) => mode === 'build' && tool === 'rooms' && !t.handle && !!t.roomId && t.roomId !== sel?.roomId;

  /** Starts or ends a drag; the view draws every frame in between. */
  function setDrag(next) {
    if (!drag !== !next) view.setBusy(!!next);
    drag = next;
  }

  function dragStart({ target, x, y }) {
    dragCancel();
    if (mode !== 'build') return;
    const at = view.pick(x, y);
    if (target.handle) {
      const room = byId(house().rooms, sel?.roomId);
      if (!room) return;
      const { handle } = target;
      const ends = { n: room.z, s: room.z + room.d, w: room.x, e: room.x + room.w };
      const edge = ends[handle];
      const far = ends[{ n: 's', s: 'n', w: 'e', e: 'w' }[handle]];
      const sideways = handle === 'w' || handle === 'e';
      setDrag({ kind: 'size', id: room.id, sideways, edge, far, off: edge - (sideways ? at.x : at.z), to: edge, next: null });
    } else if (tool === 'stuff') {
      const c = itemCentre(house(), target.itemId);
      setDrag({ kind: 'item', id: target.itemId, dx: c.x - at.x, dz: c.z - at.z, next: null });
      select({ itemId: target.itemId });
    } else {
      const room = byId(house().rooms, target.roomId);
      if (!room) return;
      setDrag({ kind: 'room', id: room.id, dx: room.x - at.x, dz: room.z - at.z, next: null });
    }
    onChange();
  }

  function dragMove({ x, y }) {
    if (!drag) return;
    const at = view.pick(x, y);
    try {
      if (drag.kind === 'size') sizeTo(drag.sideways ? at.x : at.z);
      else if (drag.kind === 'room') roomTo(at.x + drag.dx, at.z + drag.dz);
      else itemTo(at.x + drag.dx, at.z + drag.dz);
    } catch (e) {
      // Refused spots keep the last good preview.
      if (!refused(e)) report(e);
    }
    onChange();
  }

  function roomTo(x, z) {
    const now = byId(house().rooms, drag.id);
    const spot = model.snapRoom(house(), drag.id, x, z);
    const next = model.moveRoom(house(), drag.id, x, z);
    // The same house for a different spot means the furniture does not allow the move.
    drag.blocked = next === house() && (spot.x !== now.x || spot.z !== now.z);
    drag.next = next === house() ? null : next;
    view.preview({ roomId: drag.id, x: spot.x, z: spot.z, ok: !drag.blocked });
  }

  function itemTo(x, z) {
    const next = model.moveItem(house(), drag.id, x, z);
    drag.next = next === house() ? null : next;
    view.preview({ itemId: drag.id, ...itemCentre(next, drag.id), ok: true });
  }

  // The model stops an edge at the next room. Furniture in the way makes it refuse instead,
  // so this steps back towards the old edge until the furniture fits.
  function sizeTo(pos) {
    const { edge, far, off } = drag;
    let want = Math.round(Math.max(edge - REACH, Math.min(edge + REACH, pos + off)));
    want = edge > far ? Math.max(want, far + 1) : Math.min(want, far - 1);
    if (want === drag.to) return;
    drag.to = want;
    drag.next = null;
    const back = Math.sign(edge - want);
    for (let at = want; at !== edge && !drag.next; at += back) {
      const size = { [drag.sideways ? 'x' : 'z']: Math.min(at, far), [drag.sideways ? 'w' : 'd']: Math.abs(at - far) };
      const next = model.resizeRoom(house(), drag.id, size);
      if (next !== house()) drag.next = next;
    }
    drag.blocked = !drag.next && want !== edge;
    view.setHouse(drag.next ?? house());
  }

  function dragEnd() {
    if (!drag) return;
    const { next, blocked } = drag;
    setDrag(null);
    view.preview(null);
    if (next) commit(next);
    else {
      show();
      if (blocked) say(WORDS.noFit);
    }
  }

  function dragCancel() {
    if (!drag) return;
    setDrag(null);
    view.preview(null);
    show();
  }

  // --- taps and camera ---

  function tap({ target, held }) {
    if (mode !== 'build' || target.handle) return;
    const { itemId, roomId } = target;
    if (tool === 'paint') {
      paint(roomId);
    } else if (tool === 'stuff') {
      select(itemId ? { itemId } : roomId ? { roomId } : null);
    } else if (itemId && roomId === sel?.roomId && !held) {
      // A second tap reaches through the chosen room to the thing inside it.
      tool = 'stuff';
      select({ itemId });
    } else {
      select(roomId ? { roomId } : null);
    }
  }

  function pan({ dx, dy, target, first }) {
    closeUp = null;
    view.panBy(dx, dy);
    if (first && tool === 'rooms' && target?.roomId) hint(WORDS.tapThenDrag);
    onChange();
  }

  function pinch({ factor, x, y, dx, dy }) {
    closeUp = null;
    if (dx || dy) view.panBy(dx, dy);
    if (factor !== 1) view.zoomBy(factor, x, y);
    onChange();
  }

  // --- edits from buttons; each one drops a drag that is still going on ---

  function addRoom(type) {
    dragCancel();
    if (mode !== 'build') return;
    const near = targetRoom()?.id;
    const r = attempt(() => model.addRoom(house(), type, near));
    if (!r) return;
    tool = 'rooms';
    sel = { roomId: r.id };
    commit(r.house);
    if (closeUp || !inSight(roomRect(byId(house().rooms, r.id)))) showAll();
    onChange();
  }

  /** The selected room, the room of the selected item, or the one filling most of the screen. */
  function targetRoom() {
    const h = house();
    const id = sel?.roomId ?? (sel?.itemId && byId(h.items, sel.itemId)?.roomId);
    return (id && byId(h.rooms, id)) || mostVisible(h.rooms, view.toScreen, clearArea()) || h.rooms[0] || null;
  }

  function addItem(kind) {
    dragCancel();
    if (mode !== 'build') return;
    const room = targetRoom();
    if (!room) {
      say(WORDS.roomFirst);
      return;
    }
    const r = attempt(() => model.addItem(house(), kind, room.id));
    if (!r) return;
    if (r.id == null) {
      say(WORDS.full);
      return;
    }
    tool = 'stuff';
    sel = { itemId: r.id };
    commit(r.house);
    comeClose();
    onChange();
  }

  function removeSelected() {
    dragCancel();
    if (mode !== 'build' || !sel) return;
    const s = sel;
    const next = attempt(() => (s.itemId ? model.removeItem(house(), s.itemId) : model.removeRoom(house(), s.roomId)));
    if (!next) return;
    sel = null;
    commit(next);
  }

  function rotateSelected() {
    dragCancel();
    if (mode !== 'build' || !sel?.itemId) return;
    const { itemId } = sel;
    const next = attempt(() => model.rotateItem(house(), itemId), WORDS.noTurn);
    if (!next) return;
    if (next === house()) say(WORDS.noTurn);
    else commit(next);
  }

  function paint(roomId) {
    if (!roomId) {
      if (house().rooms.length === 0) say(WORDS.roomFirst);
      return;
    }
    if (paintId == null && patternId == null) {
      say(WORDS.pickPaint);
      return;
    }
    const next = attempt(() => model.paintRoom(house(), roomId, { [part]: paintId, [`${part}Pattern`]: patternId }));
    if (next && next !== house()) commit(next);
  }

  function travel(way) {
    dragCancel();
    if (mode !== 'build' || !history[way === 'undo' ? 'canUndo' : 'canRedo']) return;
    history[way]();
    unsaved = true;
    show();
    save();
    onChange();
  }

  function setTool(next) {
    dragCancel();
    if (mode !== 'build') return;
    if (next !== tool) {
      tool = next;
      if (tool === 'paint' || (tool === 'rooms' && sel?.itemId)) sel = null;
      showSelection();
    }
    // Also when the tool was on already: a tap on an item switches to it without moving the camera.
    if (tool === 'stuff' && sel) comeClose();
    else if (tool === 'rooms' && closeUp) showAll();
    onChange();
  }

  // --- walking ---

  function enterWalk() {
    dragCancel();
    if (mode === 'walk') return true;
    if (house().rooms.length === 0) {
      tool = 'rooms';
      say(WORDS.roomFirst);
      onChange();
      return false;
    }
    const roomId = sel?.roomId ?? (sel?.itemId && byId(house().items, sel.itemId).roomId) ?? house().rooms[0].id;
    const started = attempt(() => ({ at: startWalk(house(), roomId), world: buildWorld(house()), pets: startPets() }), WORDS.oops);
    if (!started) return false;
    world = started.world;
    pets = started.pets;
    walker = { x: started.at.x, z: started.at.z, yaw: started.at.yaw, pitch: 0 };
    mode = 'walk';
    view.setMode('walk');
    view.setWalker(walker);
    movePets(0);
    showSelection();
    return true;
  }

  const startPets = () => (house().items.some((it) => itemKind(it.kind).pet) ? createPets(house()) : null);

  function movePets(seconds) {
    if (!pets) return;
    try {
      view.setPets(stepPets(pets, capped(seconds)));
    } catch (e) {
      // The walk goes on without them; they sit where they were put.
      report(e);
      pets = null;
      view.setPets(null);
    }
  }

  function toggleTime() {
    if (mode !== 'walk') return;
    time = time === 'day' ? 'night' : 'day';
    view.setTime(time);
    onChange();
  }

  function exitWalk() {
    if (mode !== 'walk') return;
    mode = 'build';
    walker = null;
    world = null;
    pets = null;
    view.setMode('build');
    view.setPets(null);
    showSelection();
    catchUp();
  }

  function look(dx, dy) {
    if (!walker) return;
    walker = { ...walker, ...turn(walker, dx, dy) };
    view.setWalker(walker);
  }

  function walk(vec, seconds) {
    if (!walker || (vec.x === 0 && vec.y === 0)) return;
    const { dx, dz } = walkDelta(vec, walker.yaw, seconds);
    walker = { ...walker, ...step(world, { x: walker.x, z: walker.z }, dx, dz) };
    view.setWalker(walker);
  }

  function start() {
    view.setMode('build');
    show();
    if (house().rooms.length) showAll();
    showSelection();
  }

  return {
    start,
    gestures: {
      tap, hold: ({ roomId }) => { if (mode === 'build') select({ roomId }); },
      dragStart, dragMove, dragEnd, dragCancel, pan, pinch,
    },
    hitTest, canDrag, canHold,
    addRoom, addItem, removeSelected, rotateSelected, setTool,
    undo: () => travel('undo'),
    redo: () => travel('redo'),
    /** null leaves that part of the paint alone, so a color, a pattern or both can be put on. */
    setPaint(id) { paintId = id; onChange(); },
    setPattern(id) { patternId = id; onChange(); },
    setPart(p) { part = p; onChange(); },
    enterWalk, exitWalk, look, walk, movePets, toggleTime, retrySave, catchUp, targetRoom, reframe,
    flush,
    /** Screen rectangle of the selected thing while its buttons may show, else null. */
    selectionRect() {
      if (mode !== 'build' || !sel || (drag && drag.kind !== 'size')) return null;
      const h = drag?.next ?? house();
      const rect = sel.itemId ? model.itemRect(h, byId(h.items, sel.itemId)) : roomRect(byId(h.rooms, sel.roomId));
      return screenRect(view.toScreen, rect);
    },
    get state() {
      return {
        mode, tool, sel, paintId, patternId, part, time, saveOk,
        hasPets: !!pets,
        dragging: drag?.kind ?? null,
        canUndo: history.canUndo, canRedo: history.canRedo,
        empty: house().rooms.length === 0,
      };
    },
    get house() { return house(); },
    get walker() { return walker; },
  };
}
