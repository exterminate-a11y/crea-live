// App state: mode, tool, selection, undo history and saving. No DOM.
// Changes the house only through model functions, and tells the view what to draw.

import * as model from '../model/house.js';
import { groups } from '../model/layout.js';
import { createHistory } from '../model/history.js';
import { fromJSON } from '../model/save.js';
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

// The house cannot be written to its place any more, so the store finds it one.
const DISPLACED = ['changed', 'removed', 'damaged', 'newer-save', 'missing'];
// Trouble without a failed save: the house on the screen is stored no more, but nothing is lost by that.
const NOTICES = ['removed', 'newer-save'];

const byId = (list, id) => list.find((x) => x.id === id);

const NAME_LENGTH = 24; // the most the model takes, in characters as they look on the screen

/** A typed name without the spaces around it, cut to the longest one allowed. */
const tidyName = (text) => Array.from(new Intl.Segmenter().segment(text.trim()), (c) => c.segment)
  .slice(0, NAME_LENGTH).join('').trim();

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
  let steered = false; // the player moved the camera last, not the app
  let drag = null; // { kind, id, dx, dz, next, ... }
  let walker = null;
  let world = null;
  let pets = null; // state for stepPets while walking, when the house has pets
  let time = 'day'; // day | night
  let unsaved = false; // the store does not have the latest changes, and no other house has them
  let trouble = null; // why the last save failed, or one of NOTICES
  let unseen = false; // the storage could not be read at the start, so there can be houses nobody has seen yet
  const hints = new Map();

  let history; // of the open house
  let id; // its id and its name, which undo and redo leave alone
  let name;
  let marked = {}; // { from, to }: a house from the history, and the same one with that id and name
  begin(loadHouse() ?? freshHouse());

  function house() {
    const from = history.current;
    if (from.id === id && from.name === name) return from;
    if (marked.from !== from || marked.to.id !== id || marked.to.name !== name) {
      marked = { from, to: model.copyHouse(from.name === name ? from : model.renameHouse(from, name), id) };
    }
    return marked.to;
  }

  function begin(next) {
    history = createHistory(next);
    ({ id, name } = next);
  }

  // --- saving ---

  /** Runs a store function. One that throws counts as storage that does not work. */
  function ask(fn) {
    try {
      return fn();
    } catch (e) {
      report(e);
      return { ok: false, house: null, problem: 'unavailable' };
    }
  }

  function loadHouse() {
    const { house: last, problem } = ask(() => store.load());
    if (problem) {
      explain(WORDS.load, problem);
      // A house that cannot be read stays where it is. What is built now gets its own place.
      if (['full', 'unavailable'].includes(problem)) trouble = problem;
      unseen = problem === 'unavailable';
      unsaved = !!last && trouble !== null;
    }
    return last;
  }

  /** News about the open house from the store, or null. */
  function getNews() {
    try {
      return store.news(house());
    } catch (e) {
      report(e);
      return null;
    }
  }

  /** Whether the house would be lost, or its last changes, if the app closed now. */
  function atRisk() {
    const news = getNews();
    return news && news.problem !== 'unavailable' ? news.mine : unsaved || !!news?.mine;
  }

  /**
   * Stores the open house. When something else is in its place, it goes on as a house of its own, which is
   * told with one of `words`. Returns null when that worked, else the problem.
   */
  function put(words = WORDS.twoTabs) {
    let result = ask(() => store.save(house()));
    const taken = DISPLACED.includes(result.problem) ? result.problem : null;
    if (taken) result = ask(() => store.setAside(house()));
    trouble = result.ok ? null : result.problem ?? 'unavailable';
    unsaved = !result.ok && trouble !== 'removed'; // the house that was removed is this very one
    if (taken && result.ok) {
      ({ id } = result);
      if (words[taken]) tell(words[taken]);
    }
    if (result.ok && unseen) {
      unseen = false;
      if (stored().houses.some((h) => h.id !== id)) tell(WORDS.othersHere);
    }
    return trouble;
  }

  /**
   * Looks again for the houses after a start without storage. With nothing changed yet, the house from last
   * time takes the place of the empty one. Otherwise what was built stays on the screen and becomes a house of
   * its own. Nothing happens as long as the storage does not work.
   */
  function lookAgain() {
    if (unsaved) {
      save();
      return;
    }
    const { house: last, problem } = ask(() => store.load());
    if (problem === 'unavailable') return;
    unseen = false;
    letGo();
    if (problem) explain(WORDS.load, problem);
    else if (last) say(WORDS.isBack);
    change(last ?? freshHouse());
  }

  /** The words for a house that could not be stored; other ones when there is no good copy of it either. */
  const orLost = (words) => (['missing', 'damaged'].includes(getNews()?.problem) ? WORDS.lost : words);

  /** Tells why something did not work, with words from one of the lists in WORDS. */
  function explain(words, problem) {
    const other = (h) => h.house && h.id !== house().id;
    const helps = problem === 'full' && words.fullHelp && stored().houses.some(other);
    tell(helps ? words.fullHelp : words[problem] ?? words.unavailable);
  }

  /** True when the house is safely stored. The first failure after a success is told. */
  function save() {
    const before = trouble;
    const problem = put();
    const told = before === problem || (before && ![before, problem].some((one) => NOTICES.includes(one)));
    if (problem && !told) explain(orLost(WORDS.save), problem);
    return !problem;
  }

  /** A second try, asked for by the player. It also brings back a house that was removed in another tab. */
  function retrySave() {
    const before = trouble;
    const blank = unseen && !unsaved;
    catchUp();
    if (blank) {
      // The house from last time is there, or else there is nothing to save yet.
      if (unseen) explain(WORDS.load, trouble);
      return !unseen;
    }
    let ok = !trouble;
    if (NOTICES.includes(trouble) && !unsaved) {
      if (trouble !== before) return false; // only just told
      if (trouble === 'newer-save') explain(WORDS.save, trouble);
      else if (lastRemoved()?.id === id) return bringBack(id);
      else {
        ok = !put({});
        if (!ok) explain(WORDS.save, trouble);
      }
    } else if (!ok) {
      trouble = null; // so a new failure is told again
      ok = save();
    }
    if (ok) say(WORDS.saved);
    onChange();
    return ok;
  }

  /**
   * Looks what other tabs have done with the open house, and takes over a later version. To be called when
   * this tab is shown again and when another tab saves. After a start without storage it looks for all houses
   * instead. During a walk the house stays as it is; exitWalk
   * looks again.
   */
  function catchUp() {
    if (mode !== 'build') return;
    if (unseen) {
      lookAgain();
      onChange();
      return;
    }
    const news = getNews();
    if (news?.problem === 'unavailable') return; // there may be nothing wrong; it counts when the house is left
    if (news?.mine) save(); // nobody else has this one
    else if (news?.house) takeOver();
    else if (news) {
      const before = trouble;
      trouble = news.problem;
      unsaved = false;
      if (trouble !== before) explain(WORDS.save, trouble);
    } else if (NOTICES.includes(trouble) && !unsaved) trouble = null; // it is back as it was
    else return;
    onChange();
  }

  function takeOver() {
    const { house: next } = ask(() => store.open(id));
    if (!next) return;
    letGo();
    dragCancel();
    // A new history: undo would put the house from before back over the work from the other tab.
    begin(next);
    sel = null;
    unsaved = false;
    trouble = null;
    show();
    showAll();
  }

  /**
   * Saves what is in no other place. To be called when this tab is left. What another tab has done with the
   * house stays as it is, and is looked at when this tab is shown again.
   */
  function flush() {
    if (!atRisk()) return;
    save();
    onChange();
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
    steered = false;
    view.frameHouse();
  }

  function zoomTo(roomId) {
    closeUp = roomId;
    steered = false;
    view.frameRoom(roomId);
  }

  function drawnSmall(room) {
    const r = onScreen(roomRect(room));
    const a = clearArea();
    const share = Math.max((r.x1 - r.x0) / (a.x1 - a.x0), (r.y1 - r.y0) / (a.y1 - a.y0));
    return share < CLOSE_SHARE && view.buildScale() < CLOSE_SCALE;
  }

  /** Zooms to the room of the selected thing, unless the thing is in sight and either close already or `small` will do. */
  function comeClose(small = false) {
    const room = targetRoom();
    // A room may be larger than the screen, so seeing a part of it is enough.
    const seen = sel.itemId
      ? inSight(model.itemRect(house(), byId(house().items, sel.itemId)))
      : overlapArea(onScreen(roomRect(room)), clearArea()) > 0;
    if (!seen || (!small && drawnSmall(room))) zoomTo(room.id);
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
    return { itemId: item?.id ?? null, roomId: item?.roomId ?? hit.roomId ?? null, stack: hit.stack ?? [] };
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

  /** The thing to choose for a tap on an item: the next one at that spot when this one is chosen already. */
  function nextInStack({ itemId, stack = [] }) {
    const at = itemId === sel?.itemId ? stack.indexOf(itemId) : -1;
    return at < 0 ? itemId : stack[(at + 1) % stack.length];
  }

  function tap({ target, held }) {
    if (mode !== 'build' || target.handle) return;
    const { itemId, roomId } = target;
    if (tool === 'paint') {
      paint(roomId);
    } else if (tool === 'stuff') {
      select(itemId ? { itemId: nextInStack(target) } : roomId ? { roomId } : null);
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
    steered = true;
    view.panBy(dx, dy);
    if (first && tool === 'rooms' && target?.roomId) hint(WORDS.tapThenDrag);
    onChange();
  }

  function pinch({ factor, x, y, dx, dy }) {
    closeUp = null;
    steered = true;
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
    // A player who moved the camera chose how large things are drawn.
    if (tool === 'stuff' && sel) comeClose(steered);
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

  // --- all houses ---

  function stored() {
    const { houses = [], problem } = ask(() => store.list());
    return { houses, problem };
  }

  function lastRemoved() {
    try {
      return store.removed();
    } catch (e) {
      report(e);
      return null;
    }
  }

  /**
   * Every house for the list, the open one as it is now. `kept` is false for an open house that is not in
   * the store: a new one nobody has changed, one that could not be saved, or one that was removed or saved by
   * a newer app in another tab. `full` tells that a house waits for space; it takes the place of the next one
   * that is removed, which then cannot come back.
   */
  function houses() {
    const { houses: found, problem } = stored();
    const now = { id: house().id, name, house: house(), problem: null, open: true };
    const list = found.map((h) => (h.id === now.id ? { ...now, kept: trouble !== 'newer-save' } : { ...h, open: false, kept: true }));
    if (!list.some((h) => h.open)) list.push({ ...now, kept: false });
    return { houses: list, problem, removed: lastRemoved(), full: unsaved && trouble === 'full' };
  }

  /** An empty house with a name that is not in the list. */
  function freshHouse() {
    const names = new Set(stored().houses.map((h) => h.name));
    if (names.size === 0) return model.createHouse();
    let n = names.size + 1;
    while (names.has(WORDS.houseName(n))) n++;
    return model.createHouse({ name: WORDS.houseName(n) });
  }

  /** Puts another house on the screen. The old one has to be safe, or gone, by now. */
  function change(next) {
    begin(next);
    sel = null;
    tool = 'rooms';
    unsaved = false;
    trouble = null;
    show();
    showAll();
    onChange();
  }

  /** Saves what is in no other place before the open house goes. A failure is told with `words`. */
  function secured(words) {
    const problem = atRisk() ? put() : null;
    if (problem) {
      explain(orLost(words), problem);
      onChange();
    }
    return !problem;
  }

  function newHouse() {
    dragCancel();
    if (mode !== 'build' || !secured(WORDS.stay)) return false;
    change(freshHouse());
    return true;
  }

  /** True when that house is open afterwards. */
  function openHouse(wanted) {
    dragCancel();
    if (mode !== 'build') return false;
    if (wanted === id) return true;
    if (!secured(WORDS.stay)) return false;
    const { house: next, problem } = ask(() => store.open(wanted));
    if (!next) {
      explain(WORDS.open, problem);
      return false;
    }
    unseen = false;
    change(next);
    return true;
  }

  /** What the first releases of the app put aside, as `older()` of the store gives it. */
  function olderCopies() {
    const { copies = [], problem } = ask(() => store.older());
    return { copies, problem };
  }

  /** Adds the house in the text of a file or of an older copy to the others and opens it. True when that worked. */
  function openCopy(text) {
    dragCancel();
    if (mode !== 'build') return false;
    let copy;
    try {
      copy = fromJSON(text);
    } catch (e) {
      if (!(e instanceof ModelError)) report(e);
      explain(WORDS.copy, e.code === 'newer-save' ? 'newer-save' : 'damaged');
      return false;
    }
    if (!secured(WORDS.stay)) return false;
    const { ok, problem, id: place } = ask(() => store.add(copy));
    if (!ok) {
      explain(WORDS.copy, problem);
      return false;
    }
    unseen = false;
    change(model.copyHouse(copy, place));
    return true;
  }

  /** True when the house has the new name, stored or not. */
  function renameHouse(which, text) {
    dragCancel();
    if (mode !== 'build') return false;
    const wanted = tidyName(text);
    if (!wanted) {
      say(WORDS.noName);
      return false;
    }
    if (which !== id) return renameOther(which, wanted);
    if (!unseen) catchUp(); // the name is for the latest version
    if (wanted === name) return true;
    const next = attempt(() => model.renameHouse(house(), wanted), WORDS.oops);
    if (!next) return false;
    name = next.name;
    unsaved = true;
    show();
    trouble = null; // so a failure is told, also after an earlier one
    save();
    onChange();
    return true;
  }

  function renameOther(which, wanted) {
    const { ok, problem } = ask(() => store.rename(which, wanted));
    if (!ok) explain(WORDS.rename, problem);
    return ok;
  }

  /** True when the house is gone. When it was the open one, the next in the list opens, or a new one. */
  function removeHouse(which) {
    dragCancel();
    if (mode !== 'build') return false;
    const wasOpen = which === id;
    if (wasOpen && !secured(WORDS.keep)) return false;
    const news = wasOpen ? getNews() : null;
    if (news && news.problem !== 'removed') {
      // The player has not seen what would go.
      if (news.house) catchUp();
      else explain(WORDS.notRemoved, news.problem);
      return false;
    }
    const going = wasOpen ? id : which; // the open one can have got a new place just now
    const list = stored().houses;
    const { ok, problem } = news ? { ok: true } : ask(() => store.remove(going));
    if (!ok) {
      explain(WORDS.notRemoved, problem);
      return false;
    }
    if (wasOpen) {
      const at = list.findIndex((h) => h.id === going);
      change(firstToOpen([...list.slice(at + 1), ...list.slice(0, Math.max(at, 0)).reverse()]) ?? freshHouse());
    } else if (unsaved && atRisk() && !put()) {
      say(WORDS.saved); // there is space again
      onChange();
    }
    return true;
  }

  function firstToOpen(list) {
    for (const one of list) {
      const next = ask(() => store.open(one.id)).house;
      if (next) return next;
    }
    return null;
  }

  /** Puts a removed house back in the list, if it is still the last one that was removed. */
  function bringBack(which) {
    const last = lastRemoved();
    const { ok, problem } = last && last.id !== which ? { ok: false, problem: 'missing' } : ask(() => store.restore());
    if (ok) {
      say(WORDS.isBack);
      catchUp(); // it can be the open one
    } else explain(WORDS.restore, problem);
    return ok;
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
    enterWalk, exitWalk, look, walk, movePets, toggleTime, retrySave, targetRoom, reframe,
    houses, newHouse, openHouse, olderCopies, openCopy, renameHouse, removeHouse, bringBack,
    catchUp, flush,
    /** Screen rectangle of the selected thing while its buttons may show, else null. */
    selectionRect() {
      if (mode !== 'build' || !sel || (drag && drag.kind !== 'size')) return null;
      const h = drag?.next ?? house();
      const rect = sel.itemId ? model.itemRect(h, byId(h.items, sel.itemId)) : roomRect(byId(h.rooms, sel.roomId));
      return screenRect(view.toScreen, rect);
    },
    get state() {
      return {
        mode, tool, sel, paintId, patternId, part, time, saveOk: !trouble,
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
