// A browser skips what it cannot read in a stylesheet without saying so. One missing bracket can drop
// every rule after it, so this reads the file the way a browser does and checks that nothing got lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUTTON } from '../../src/ui/overlay.js';
import { WORDS } from '../../src/ui/words.js';

const source = readFileSync(new URL('../../css/app.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const CLOSE = { '(': ')', '[': ']', '{': '}' };

/** The index just after the bracket that closes the one at `at`; an unclosed one swallows the rest. */
function closing(css, at) {
  const open = [CLOSE[css[at]]];
  let i = at + 1;
  for (; i < css.length && open.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") i = css.indexOf(c, i + 1);
    else if (CLOSE[c]) open.push(CLOSE[c]);
    else if (c === open.at(-1)) open.pop();
  }
  return open.length ? css.length + 1 : i;
}

/** Rules as `{ name, body, rules }`; `rules` are the ones inside @media and the like. */
function parse(css) {
  const rules = [];
  let start = 0;
  for (let i = 0; i < css.length; ) {
    if (css[i] === '{') {
      const end = closing(css, i);
      const name = css.slice(start, i).trim();
      const body = css.slice(i + 1, end - 1);
      if (end <= css.length) rules.push({ name, body, rules: name.startsWith('@') ? parse(body) : [] });
      i = start = end;
    } else i = CLOSE[css[i]] ? closing(css, i) : i + 1;
  }
  return rules;
}

const count = (rules) => rules.reduce((n, rule) => n + 1 + count(rule.rules), 0);
const written = (css) => css.split('{').length - 1;

test('every rule in the stylesheet is read, down to the last one', () => {
  const rules = parse(source);
  assert.equal(count(rules), written(source));
  assert.ok(count(rules) > 80, `only ${count(rules)} rules`);
  assert.equal(rules.at(-1).name, '@media (prefers-reduced-motion: reduce)');
  assert.deepEqual(rules.at(-1).rules.map((rule) => rule.name), ['.pulse', '.toast']);
});

test('the check notices a missing bracket', () => {
  for (const broken of [source.replace('rgb(36 50 74 / 45%); }', 'rgb(36 50 74 / 45%; }'), source.replace('.knob {', ':is(.knob, .x {')]) {
    assert.notEqual(broken, source);
    assert.notEqual(count(parse(broken)), written(broken));
  }
});

test('declarations are complete', () => {
  const visit = (rules) => {
    for (const { name, body, rules: inner } of rules) {
      if (inner.length) { visit(inner); continue; }
      for (const line of body.split(';').map((part) => part.trim()).filter(Boolean)) {
        assert.match(line, /^-{0,2}[a-z][a-z-]*\s*:\s*\S[^:{}]*$/, `${name} { ${line} }`);
      }
    }
  };
  visit(parse(source));
});

test('buttons are 56 px, in the stylesheet and where the floating ones are placed', () => {
  const body = (name) => parse(source).filter((rule) => rule.name === name).map((rule) => rule.body).join(';');
  assert.equal(BUTTON, 56);
  assert.deepEqual(source.match(/--btn:[^;]*/g), ['--btn: 56px']);
  for (const size of ['min-width', 'min-height']) assert.match(body('.btn'), new RegExp(`${size}: var\\(--btn\\);`));
  for (const size of ['width', 'height']) assert.match(body('.swatch'), new RegExp(`(^|\\s)${size}: var\\(--btn\\);`));
});

test('the joystick has a size, and phones held sideways get the bar on the right', () => {
  const rules = parse(source);
  const body = (list, name) => list.filter((rule) => rule.name === name).map((rule) => rule.body).join(';');
  assert.match(body(rules, '.stick'), /position: absolute;[\s\S]*width: 128px;\s*height: 128px;/);
  const wide = rules.find((rule) => rule.name === '@media (orientation: landscape) and (max-height: 560px)').rules;
  assert.match(body(wide, '.bar'), /flex-direction: column;/);
  assert.match(body(wide, '.bar'), /left: auto;/);
});

/** Does one part of a media query, such as `(max-width: 399px)`, hold on a screen of this size? */
function holds(condition, width, height) {
  const [, name, value] = /^\(([a-z-]+): ([a-z0-9]+)(?:px)?\)$/.exec(condition) ?? assert.fail(condition);
  if (name === 'orientation') return value === (width > height ? 'landscape' : 'portrait');
  if (name === 'prefers-reduced-motion') return false;
  return { 'max-width': width, 'max-height': height }[name] <= parseInt(value, 10);
}

/** The last value given to a property by rules with exactly one of these selectors. */
function value(property, selectors, width, height) {
  const found = [];
  const visit = (rules) => {
    for (const { name, body, rules: inner } of rules) {
      if (name.startsWith('@media')) {
        const some = name.slice(7).split(', ').some((query) => query.split(' and ').every((c) => holds(c, width, height)));
        if (some) visit(inner);
      } else if (name.split(',').some((s) => selectors.includes(s.trim()))) {
        for (const line of body.split(';')) if (line.split(':')[0].trim() === property) found.push(line.split(':')[1].trim());
      }
    }
  };
  visit(parse(source));
  return found.at(-1);
}

// Wider than measured on a phone, so there is some air.
const ICON = 35;
const WALK_WORD = 48;

test('the top row fits on narrow phones, with and without the warning button, also while painting on its side', () => {
  const screens = [[320, 568], [360, 640], [375, 667], [390, 844], [412, 915], [568, 320], [640, 360], [667, 375]];
  for (const [width, height] of screens) for (const painting of [false, true]) for (const warning of [false, true]) {
    const sideways = width > height;
    const px = (...args) => parseInt(value(...args, width, height), 10);
    const btn = px('--btn', [':root']);
    const edge = px('--gap', [':root']);
    const taken = !sideways ? edge : edge + px('--bar', [':root']) + (painting ? px('--tray', [':root']) : 0);
    const space = width - edge - taken;
    const own = value('gap', ['.top'], width, height);
    const gap = own === 'var(--gap)' ? edge : parseInt(own, 10);
    const padding = value('padding', ['.go', '.top .go', ...(painting ? ['[data-tool="paint"] .top .go'] : [])], width, height).split(' ').map((n) => parseInt(n, 10));
    const hidden = warning && value('display', ['.warn:not([hidden]) ~ .go .words'], width, height) === 'none';
    const walk = Math.max(btn, padding[1] + padding[3] + ICON + (hidden ? 0 : px('gap', ['.btn']) + WALK_WORD));
    const round = warning ? 4 : 3;
    const used = round * btn + round * gap + walk;
    assert.equal(btn, 56);
    assert.ok(gap >= 5);
    assert.ok(used <= space, `${used} of ${space} px on ${width}x${height}${painting ? ', painting' : ''}${warning ? ', warning' : ''}`);
  }
});

test('a name can be typed in Safari: selecting is on, and the text is large enough not to zoom', () => {
  assert.equal(value('-webkit-user-select', ['*', '.name-input'], 320, 568), 'text');
  assert.equal(value('user-select', ['*', '.name-input'], 320, 568), 'text');
  assert.ok(parseInt(value('font-size', ['.name-input'], 320, 568), 10) >= 16);
});

test('what is for the parent is as easy to tap as the rest, and long names stay inside on a narrow phone', () => {
  for (const name of ['.grown-ups', '.copy-open', '.copy-save', '.older']) {
    for (const size of ['min-width', 'min-height']) assert.equal(value(size, ['.btn', name], 320, 568), 'var(--btn)', name);
  }
  for (const name of ['.copy-open', '.copy-save', '.older']) assert.equal(value('width', [name], 320, 568), '100%');
  assert.equal(value('min-width', ['.copy-save .words'], 320, 568), '0');
  assert.equal(value('overflow-wrap', ['.copy-save .words'], 320, 568), 'anywhere');
  assert.equal(value('grid-template-columns', ['.older'], 320, 568), '72px minmax(0, 1fr)');
  assert.equal(value('position', ['.home-first', '.houses-words'], 320, 568), undefined, 'the reminder covers nothing');
});

// docs/ARCHITECTURE.md, "When the app does not start".
test('the words for an app that does not load wait 8 seconds and then show, also for who wants no movement', () => {
  for (const [width, height] of [[320, 568], [568, 320]]) {
    assert.equal(value('visibility', ['#not-yet'], width, height), 'hidden');
    assert.equal(value('animation', ['#not-yet'], width, height), 'show 1ms 8s forwards');
    assert.equal(value('pointer-events', ['#not-yet'], width, height), 'none', 'an older version of the app that does not know it can still be used');
  }
  const docs = readFileSync(new URL('../../docs/ARCHITECTURE.md', import.meta.url), 'utf8');
  assert.match(docs, /The stylesheet shows it after 8 seconds/);
  assert.match(source, /@keyframes show \{ to \{ visibility: visible; \} \}/);
  assert.equal(source.match(/#not-yet/g).length, 1, 'no other rule changes it');
});

const page = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
/** Every text in words.js, those that are made for a house with the longest name that can be typed, and the one in index.html. */
const texts = [...Object.values(WORDS).flatMap((part) => (typeof part === 'object' ? Object.values(part) : [part]))
  .map((text) => (typeof text === 'function' ? text('M'.repeat(24), 12) : text)), /<p id="not-yet">([^<]+)</.exec(page)[1]];

test('every text in words.js is in the list of texts that are checked', () => {
  assert.ok(texts.length > 80, `${texts.length} texts`);
  for (const text of texts) assert.ok(typeof text === 'string' && !/undefined|NaN|\[object/.test(text), String(text));
});

test('every message about a house that could not be opened, saved or kept says what will be gone, or what to do, or that it is safe', () => {
  const built = /\bwhat you build now will be gone( when you close Crea-live)?\.$/i;
  const house = /\b(It will be gone when you close Crea-live|this one will be gone)\.$/;
  const changes = /\bIf I (leave|do), your new changes will be gone\.$/;
  const twice = /\bIs Crea-live open twice\? Close the other one\.$/;
  const again = /\bClose Crea-live and open it again\.$/;
  const says = {
    load: { damaged: /\bI keep it\b.* Tap 🏘️ to see all your houses\.$/, 'newer-save': again, missing: /\bTap 🏘️ to see all your houses\.$/, full: built, unavailable: built },
    save: { damaged: built, 'newer-save': again, removed: twice, missing: built, full: built, fullHelp: built, unavailable: built },
    lost: { full: house, fullHelp: house, unavailable: house },
    stay: { full: changes, fullHelp: /\bRemove a house you don’t need\. Then try again\.$/, unavailable: changes },
    keep: { full: changes, fullHelp: /\bRemove another one first\.$/, unavailable: changes },
    twoTabs: { changed: twice, removed: twice, 'newer-save': again },
  };
  for (const [group, patterns] of Object.entries(says)) {
    assert.deepEqual(Object.keys(WORDS[group]), Object.keys(patterns), group);
    for (const [problem, pattern] of Object.entries(patterns)) assert.match(WORDS[group][problem], pattern, `${group}.${problem}`);
  }
});

test('after a copy the app says where to look and what it means when there is no file, or that it failed', () => {
  assert.match(WORDS.lookForCopy, /look for the file in Files or Downloads\. If it is not there, the copy was not saved\.$/);
  assert.match(WORDS.noCopy.failed, /^I could not save the copy\./);
  assert.match(WORDS.noCopy['too-big'], /too big to save a copy\.$/);
});

test('no message is longer than a child reads: 23 words', () => {
  for (const text of texts) {
    const words = text.split(/\s+/).filter((word) => /\p{L}|\d/u.test(word)).length;
    assert.ok(words <= 23, `${words} words: ${text}`);
  }
});

test('a message on a phone held sideways stays below the top row, and has lines long enough for the longest one', () => {
  for (const [width, height] of [[568, 320], [640, 360], [667, 375], [844, 390]]) {
    const top = value('inset', ['.note'], width, height);
    assert.match(top, /^calc\(var\(--st\) \+ var\(--btn\) \+ 2 \* var\(--gap\)\) /, 'the top row is a gap, a button and a gap high');
    assert.equal(value('transform', ['.note'], width, height), 'none');
    assert.equal(value('margin', ['.note'], width, height), 'auto');
    const space = height - 56 - 3 * 8;
    const box = Math.min(parseInt(value('max-width', ['.note'], width, height), 10), width - 16);
    const letters = Math.floor((box - 40) / 10.5); // a letter is 19 px high and at most about this wide on average
    for (const text of texts) {
      const lines = Math.ceil(text.length / letters) + 1; // one more, as lines break between words
      assert.ok(lines * 23 + 32 + 16 + 56 <= space, `${lines} lines on ${width}x${height}: ${text}`);
    }
  }
  assert.equal(value('top', ['.note'], 320, 568), '50%', 'in the middle on a phone held upright');
});

test('a passing message on My houses is beside the cross, in the head of the page', () => {
  const selector = '#ui .houses:not([hidden]) ~ .toast';
  for (const [width, height] of [[320, 568], [568, 320]]) {
    assert.equal(value('top', [selector], width, height), 'calc(var(--st) + var(--gap) + 5px)');
    assert.equal(value('right', [selector], width, height), 'calc(var(--sr) + var(--gap) + var(--btn) + var(--gap))');
    for (const side of ['left', 'bottom']) assert.equal(value(side, [selector], width, height), 'auto');
    assert.equal(value('transform', [selector], width, height), 'none');
  }
});

test('floor plans have the shape the rooms are worked out for', () => {
  assert.equal(value('aspect-ratio', ['.plan'], 320, 568), '3 / 2');
});
