// The "My houses" screen: the list, the question before a house is removed, typing a name, and the page
// where a parent saves and opens copies.
// Names are typed by players, so they go into the page as text only.

import { el, button } from './dom.js';
import { readCopy, saveCopy } from './copies.js';
import { labelsFor, nameOf } from './names.js';
import { planOf } from './plan.js';
import { WORDS } from './words.js';

const PLAN_RATIO = 1.5; // as in the stylesheet
const HOLD_MS = 2000; // for the page for grown-ups, so that a child does not get there with a tap; words.js says it too

function plan(house) {
  const box = el('span', 'plan', { 'aria-hidden': 'true' });
  for (const { color, ...place } of planOf(house, PLAN_RATIO)) {
    const room = el('span', 'plan-room');
    for (const [side, percent] of Object.entries(place)) room.style[side] = `${percent}%`;
    room.style.backgroundColor = color;
    box.append(room);
  }
  if (!house.rooms.length) box.append(el('span', 'icon', { text: '🌱' }));
  return box;
}

/** Nothing of it was ever stored, so it keeps its id; when it is gone, another house took its place. */
const untouched = ({ kept, house }) => !kept && !house?.rooms.length;

/** The same house in a newer list. The open one can have got another id. */
const same = (houses, entry) => houses.find((h) => (entry.open && !untouched(entry) ? h.open : h.id === entry.id));

/** All that a page shows about the houses, to see whether it has to be drawn again. */
const traceOf = ({ houses, problem, removed, full, older }) => JSON.stringify([houses, problem, removed && [removed.id, removed.name, removed.place], full, older]);

/**
 * @param {object} o
 * @param {() => object} o.session the app state
 * @param {(act: () => void) => () => void} o.press wraps what a button does
 * @param {() => void} o.lock ignores taps for a moment, for when other buttons appear under the finger
 * @param {(text: string) => void} o.tell shows a message that waits to be dismissed
 * @param {(text: string) => void} o.untell takes such a message back
 */
export function createHousesScreen({ session, press, lock, tell, untell }) {
  const title = el('h2', 'houses-title');
  const content = el('div', 'houses-body scroll');
  let leave = close; // what the cross does
  let trace = null; // of the houses this page shows
  let redraw = null; // draws this page with the houses as they are now; null when it shows none
  let holding = null; // the timer while the button for grown-ups is held
  // Not part of the page it is used on: that can be drawn again while the phone shows its files.
  const picker = el('input', 'picker', { type: 'file', accept: '.json,application/json', hidden: '' });
  const node = el('section', 'houses', { hidden: '', 'aria-label': WORDS.houses },
    el('div', 'houses-head', {}, title, button('round', '✕', 'Go back', press(() => leave()))), content, picker);

  /** The houses as they are now, also when another tab has changed them. */
  function look() {
    session().catchUp();
    return session().houses();
  }

  /** The same for the parent's page, which also has the older copies. */
  const lookAtCopies = () => ({ ...look(), older: session().olderCopies() });

  function letGo() {
    clearTimeout(holding);
    holding = null;
  }

  function show(words, back, ...parts) {
    letGo(); // the button that was held is gone
    title.textContent = words;
    leave = back;
    content.replaceChildren(...parts);
    content.scrollTop = 0;
    node.hidden = false;
    lock();
  }

  function close() {
    letGo();
    node.hidden = true;
    redraw = null;
    content.replaceChildren();
    lock();
  }

  /** Draws the page again when the houses on it have changed. Gives whether it did. */
  function refresh() {
    if (!redraw || traceOf(redraw === showCopies ? lookAtCopies() : look()) === trace) return false;
    const { scrollTop } = content;
    redraw();
    content.scrollTop = scrollTop;
    return true;
  }

  /** What a button on a page with houses does. A tap meant for something that has changed only shows the change. */
  const pressHere = (act) => press(() => { if (!refresh()) act(); });

  function showList() {
    const now = look();
    const { houses, problem, removed } = now;
    const label = labelsFor(now);
    trace = traceOf(now);
    redraw = showList;
    const parts = [];
    if (removed) {
      parts.push(el('button', 'btn bring-back', { type: 'button', click: pressHere(() => { session().bringBack(removed.id); showList(); }) },
        el('span', 'icon', { text: '↩\uFE0E', 'aria-hidden': 'true' }),
        el('span', 'words', { text: `${WORDS.bringBack} ${label(removed.id)}` })));
    }
    if (problem) parts.push(el('p', 'houses-words', { text: WORDS.list[problem] ?? WORDS.list.unavailable }));
    parts.push(el('div', 'house-cards', {},
      button('house-new', '➕', WORDS.newHouse, pressHere(() => { if (session().newHouse()) close(); }), WORDS.newHouse),
      ...houses.map((entry) => card(entry, label(entry.id)))));
    // Only Safari on an iPhone or iPad has this: false on a page, true in an app on the home screen.
    if (navigator.standalone === false) parts.push(el('p', 'houses-words home-first', { text: WORDS.homeFirst }));
    parts.push(grownUps());
    show(WORDS.houses, close, ...parts);
  }

  /** Opens the parent's page when it is held. A tap only tells that. */
  function grownUps() {
    const explain = press(() => tell(WORDS.holdIt));
    const b = button('grown-ups', '💾', WORDS.grownUps, explain, WORDS.grownUps);
    const open = pressHere(() => {
      untell(WORDS.holdIt);
      showCopies();
      lockAtUp(b);
    });
    b.addEventListener('pointerdown', () => {
      letGo();
      holding = setTimeout(open, HOLD_MS);
    });
    b.addEventListener('pointerup', () => {
      if (holding === null) return;
      letGo();
      explain(); // after a long touch there can be no click
    });
    // The browser cancels the touch when it becomes scrolling.
    for (const type of ['pointercancel', 'pointerleave']) b.addEventListener(type, letGo);
    return b;
  }

  /** The finger is still down on a page that has changed, and what is under it now must not get a click from it. */
  function lockAtUp(b) {
    const ends = ['pointerup', 'pointercancel', 'pointerdown']; // a next finger means that the end of this one got lost
    const end = ({ type }) => {
      for (const at of [b, window]) for (const name of ends) at.removeEventListener(name, end, true);
      if (type === 'pointerup') lock();
    };
    // The button is no longer in the page, so browsers differ in which of the two hears it.
    for (const at of [b, window]) for (const name of ends) at.addEventListener(name, end, true);
  }

  function showCopies() {
    const now = lookAtCopies();
    const label = labelsFor(now);
    trace = traceOf(now);
    redraw = showCopies;
    const pick = () => {
      picker.value = ''; // so that the same file can be picked again
      picker.click();
    };
    show(WORDS.grownUps, showList, el('div', 'copies', {},
      el('p', 'houses-words', { text: WORDS.aboutCopies }),
      button('copy-open', '📂', WORDS.openCopy, pressHere(pick), WORDS.openCopy),
      ...now.houses.filter((entry) => entry.house).map((entry) => {
        const name = label(entry.id);
        const words = WORDS.saveCopy(name);
        const save = () => {
          const problem = saveCopy(entry.house, name);
          if (!problem) lock(); // a double tap makes one file
          tell(problem ? WORDS.noCopy[problem] : WORDS.lookForCopy);
        };
        return button('copy-save', '💾', words, pressHere(save), words);
      }),
      ...olderParts(now.older),
      el('p', 'version', { text: WORDS.version })));
  }

  /** What an earlier version put aside. Only shown when there is something, and nothing opens by itself. */
  function olderParts({ copies, problem }) {
    if (problem) return [el('p', 'houses-words', { text: WORDS.list[problem] ?? WORDS.list.unavailable })];
    if (!copies.length) return [];
    return [
      el('h3', 'older-title', { text: WORDS.older }),
      el('p', 'houses-words', { text: WORDS.aboutOlder }),
      ...copies.map((copy) => {
        const { save, house } = copy;
        if (!house) return el('p', 'houses-words', { text: `${nameOf(copy)}: ${WORDS.card[copy.problem]}` });
        return el('button', 'btn older', { type: 'button', click: pressHere(() => { if (session().openCopy(save)) close(); }) },
          plan(house),
          el('span', 'words', { text: WORDS.openOlder(nameOf(copy)) }),
          el('span', 'older-size', { text: WORDS.inHouse(house.rooms.length, house.items.length) }));
      }),
    ];
  }

  let picked = null; // the file that was picked last
  picker.addEventListener('change', async () => {
    const [file] = picker.files;
    if (!file) return;
    picked = file;
    const { text, problem } = await readCopy(file);
    if (picked !== file || redraw !== showCopies) return; // another one was picked, or the page is gone
    if (problem) tell(WORDS.copy[problem]);
    else if (session().openCopy(text)) close();
  });

  function card(entry, label) {
    const { id, house, problem, open, kept } = entry;
    const main = el('button', 'btn house-main', { type: 'button', click: pressHere(() => { if (session().openHouse(id)) close(); }) },
      house ? plan(house) : el('span', 'plan', { 'aria-hidden': 'true' }, el('span', 'icon', { text: problem === 'newer-save' ? '🎁' : '🩹' })),
      el('span', 'house-name', { text: label }));
    const box = el('div', 'house', {}, main);
    if (open) {
      box.className = 'house open';
      main.setAttribute('aria-current', 'true');
      main.append(el('span', 'house-here', { text: WORDS.openNow }));
    }
    if (!house) {
      main.append(el('span', 'house-problem', { text: WORDS.card[problem] ?? WORDS.card.unavailable }));
      return box; // it cannot be drawn or asked about, so it stays
    }
    const tools = el('div', 'house-tools', {}, button('round', '✏️', 'Change the name', pressHere(() => showName(entry))));
    if (kept) tools.append(button('round', '🗑️', WORDS.remove, pressHere(() => showRemove(entry))));
    box.append(tools);
    return box;
  }

  function showRemove(asked) {
    const now = look();
    const entry = same(now.houses, asked);
    if (!entry?.house || !entry.kept) {
      showList(); // it is gone
      return;
    }
    const { removed, full } = now;
    const label = labelsFor(now);
    trace = traceOf(now);
    redraw = () => showRemove(entry);
    const warnings = [];
    if (full && !entry.open) warnings.push(WORDS.forGood);
    if (removed) warnings.push(WORDS.lastChance(label(removed.id)));
    show(WORDS.removing, showList, el('div', 'ask', {},
      plan(entry.house),
      el('p', 'house-name', { text: label(entry.id) }),
      ...warnings.map((text) => el('p', 'houses-words', { text })),
      button('keep', '👍', WORDS.keepIt, press(showList), WORDS.keepIt),
      button('really', '🗑️', WORDS.remove, pressHere(() => { session().removeHouse(entry.id); showList(); }), WORDS.remove)));
  }

  function showName(entry) {
    redraw = null; // what is typed stays
    const input = el('input', 'name-input', {
      type: 'text', maxlength: '24', 'aria-label': WORDS.naming,
      autocomplete: 'off', autocorrect: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done',
    });
    input.value = nameOf(entry); // not the label, or OK would make its number part of the name
    const done = () => {
      input.blur(); // closes the keyboard
      showList();
    };
    // Safari moves the page up for the keyboard and can leave it there.
    input.addEventListener('blur', () => window.scrollTo(0, 0));
    const ok = button('name-ok', '👍', 'OK', () => {}, 'OK');
    ok.setAttribute('type', 'submit');
    const form = el('form', 'name-form', {}, input, ok);
    // The key on the keyboard and the button both end up here.
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      press(() => {
        const { id } = same(session().houses().houses, entry) ?? entry;
        if (session().renameHouse(id, input.value)) done();
        else if (input.value.trim()) input.blur(); // the keyboard could cover the message
      })();
    });
    show(WORDS.naming, done, form);
    // Safari only opens the keyboard while it handles the tap, so this cannot wait.
    input.focus();
    input.select();
  }

  return {
    node,
    open: showList,
    /** To be called when another tab can have changed the houses. */
    refresh,
  };
}
