// A browser skips what it cannot read in a stylesheet without saying so. One missing bracket can drop
// every rule after it, so this reads the file the way a browser does and checks that nothing got lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUTTON } from '../../src/ui/overlay.js';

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
  const wide = rules.find((rule) => rule.name.includes('orientation: landscape')).rules;
  assert.match(body(wide, '.bar'), /flex-direction: column;/);
  assert.match(body(wide, '.bar'), /left: auto;/);
});
