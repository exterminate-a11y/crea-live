// The "My houses" screen: the list, the question before a house is removed, and typing a name.
// Names are typed by players, so they go into the page as text only.

import { el, button } from './dom.js';
import { planOf } from './plan.js';
import { WORDS } from './words.js';

const PLAN_RATIO = 1.5; // as in the stylesheet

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

const nameOf = ({ name }) => name || WORDS.noNameHouse;

/**
 * @param {object} o
 * @param {() => object} o.session the app state
 * @param {(act: () => void) => () => void} o.press wraps what a button does
 * @param {() => void} o.lock ignores taps for a moment, for when other buttons appear under the finger
 */
export function createHousesScreen({ session, press, lock }) {
  const title = el('h2', 'houses-title');
  const content = el('div', 'houses-body scroll');
  let leave = close; // what the cross does
  const node = el('section', 'houses', { hidden: '', 'aria-label': WORDS.houses },
    el('div', 'houses-head', {}, title, button('round', '✕', 'Go back', press(() => leave()))), content);

  function show(words, back, ...parts) {
    title.textContent = words;
    leave = back;
    content.replaceChildren(...parts);
    content.scrollTop = 0;
    node.hidden = false;
    lock();
  }

  function close() {
    node.hidden = true;
    content.replaceChildren();
    lock();
  }

  function showList() {
    const { houses, problem, removed } = session().houses();
    const parts = [];
    if (removed) {
      parts.push(el('button', 'btn bring-back', { type: 'button', click: press(() => { session().bringBack(); showList(); }) },
        el('span', 'icon', { text: '↩\uFE0E', 'aria-hidden': 'true' }),
        el('span', 'words', { text: `${WORDS.bringBack} ${nameOf(removed)}` })));
    }
    if (problem) parts.push(el('p', 'houses-words', { text: WORDS.list[problem] ?? WORDS.list.unavailable }));
    parts.push(el('div', 'house-cards', {},
      button('house-new', '➕', WORDS.newHouse, press(() => { if (session().newHouse()) close(); }), WORDS.newHouse),
      ...houses.map(card)));
    show(WORDS.houses, close, ...parts);
  }

  function card(entry) {
    const { id, house, problem, open, kept } = entry;
    const main = el('button', 'btn house-main', { type: 'button', click: press(() => { if (session().openHouse(id)) close(); }) },
      house ? plan(house) : el('span', 'plan', { 'aria-hidden': 'true' }, el('span', 'icon', { text: problem === 'newer-save' ? '🎁' : '🩹' })),
      el('span', 'house-name', { text: nameOf(entry) }));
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
    const tools = el('div', 'house-tools', {}, button('round', '✏️', 'Change the name', press(() => showName(entry))));
    if (kept) tools.append(button('round', '🗑️', WORDS.remove, press(() => showRemove(entry))));
    box.append(tools);
    return box;
  }

  function showRemove(entry) {
    const { removed, full } = session().houses();
    const warnings = [];
    if (full && !entry.open) warnings.push(WORDS.forGood);
    if (removed) warnings.push(WORDS.lastChance(nameOf(removed)));
    show(WORDS.removing, showList, el('div', 'ask', {},
      plan(entry.house),
      el('p', 'house-name', { text: nameOf(entry) }),
      ...warnings.map((text) => el('p', 'houses-words', { text })),
      button('keep', '👍', WORDS.keepIt, press(showList), WORDS.keepIt),
      button('really', '🗑️', WORDS.remove, press(() => { session().removeHouse(entry.id); showList(); }), WORDS.remove)));
  }

  function showName(entry) {
    const input = el('input', 'name-input', {
      type: 'text', maxlength: '24', 'aria-label': WORDS.naming,
      autocomplete: 'off', autocorrect: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done',
    });
    input.value = nameOf(entry);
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
        if (session().renameHouse(entry.id, input.value)) done();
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
  };
}
