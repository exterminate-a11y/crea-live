// What a tap means when several things are near the finger, for every state the selection can be in.
// The order is written here step by step, and what is where on the screen comes from the camera that
// draws. Each row also counts how often a step decided the answer, because a row in which it never
// did would not have tested that step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Ray, Vector3 } from '../../vendor/three/three.module.js';
import { ITEMS } from '../../src/model/catalog.js';
import { createHouseScene } from '../../src/view/scene.js';
import { kindOf, random, randomHouse, rectOf } from '../model/helpers.js';

const CLOSE = 1e-9; // rounding
const RUGS = ITEMS.filter((i) => i.flat).map((i) => i.kind);
/** With more rugs than the catalogue has, so that much of the furniture stands on one. */
const KINDS = [...ITEMS.map((i) => i.kind), ...RUGS, ...RUGS, ...RUGS, ...RUGS];

/** How far behind itself, in cells of floor, a thing one cell high hides what is there. */
function leanOf(camera) {
  const up = (y, z) => new Vector3(0, y, z).project(camera).y;
  return (up(1, 0) - up(0, 0)) / (up(0, 0) - up(0, 1));
}

/** The things of a house with their box and the part of the floor they hide, in world cells. */
function thingsOf(house, lean) {
  return house.items.map((item) => {
    const { w, d, h, flat } = kindOf(item);
    const r = rectOf(house, item);
    const box = new Box3(new Vector3(r.x0, 0, r.z0), new Vector3(r.x1, h, r.z1));
    return { id: item.id, kind: item.kind, flat, small: Math.max(w, d) <= 0.5, box, x0: r.x0, x1: r.x1, z0: r.z0 - h * lean, z1: r.z1 };
  });
}

const within = (from, at, to) => Math.min(Math.max(at, from), to);

/** How far along the view a thing is met, looking at the point of it nearest to the finger. Less is in front. */
function depthOf(thing, x, z, look) {
  const edge = 1e-6; // a hair inside, so that rounding does not make the line miss it
  const floor = new Vector3(within(thing.x0 + edge, x, thing.x1 - edge), 0, within(thing.z0 + edge, z, thing.z1 - edge));
  const met = new Ray(floor.addScaledVector(look, -50), look).intersectBox(thing.box, new Vector3());
  assert.ok(met, `the line of sight meets ${thing.id}`);
  return met.dot(look);
}

/** The steps that narrow down what a tap means, in order. A step that leaves nothing is passed over. */
const STEPS = {
  'the chosen one': (near, { chosen }) => near.filter((i) => i.id === chosen),
  'small things under the finger': (near) => near.filter((i) => i.small && i.away === 0),
  'what stands, not a rug': (near, { reach }) => near.filter((i) => !i.flat && i.away <= reach / 2),
  'the nearest': (near) => near.filter((i) => i.away <= Math.min(...near.map((o) => o.away)) + CLOSE),
  'the one in front': (near) => near.filter((i) => i.depth <= Math.min(...near.map((o) => o.depth)) + 1e-5),
};

/** What a tap may mean. That is one thing, unless two are equally near and neither is in front. */
function meant(near, tap, without) {
  return Object.entries(STEPS).filter(([name]) => name !== without).reduce((left, [, step]) => {
    const kept = step(left, tap);
    return kept.length ? kept : left;
  }, near);
}

/** On every thing, just beside it, further off, in the middle between two things, and anywhere. */
function* taps(rng, house, things, reach) {
  for (const i of things) {
    const [x, z] = [rng.between(i.x0, i.x1), rng.between(i.z0, i.z1)];
    yield { x, z };
    for (const far of [0.3, 0.8, 1.2]) {
      yield { x: i.x0 - far * reach, z, side: 'left of', far, beside: i };
      yield { x: i.x1 + far * reach, z, side: 'right of', far, beside: i };
      yield { x, z: i.z0 - far * reach, side: 'behind', far, beside: i };
      yield { x, z: i.z1 + far * reach, side: 'in front of', far, beside: i };
    }
    for (const o of things) {
      const [z0, z1] = [Math.max(i.z0, o.z0), Math.min(i.z1, o.z1)];
      if (o.x0 > i.x1 && o.x0 - i.x1 < 2 * reach && z0 < z1) yield { x: (i.x1 + o.x0) / 2, z: rng.between(z0, z1), between: true };
    }
  }
  for (const r of house.rooms) for (let n = 0; n < 10; n++) yield { x: rng.between(r.x, r.x + r.w), z: rng.between(r.z, r.z + r.d) };
}

// Pixels per cell and a screen on which the house can have that scale. These are powers of two, so that
// the middle between two things is exactly the middle on the screen too.
const SCALES = [[64, 2000, 2000], [32, 2000, 2000], [16, 160, 240]];

const ORDER = {
  'small things under the finger': 20, 'what stands, not a rug': 20, 'the nearest': 20, 'the one in front': 20,
  'left of a thing on a rug': 20, 'right of a thing on a rug': 20, 'behind a thing on a rug': 20, 'in front of a thing on a rug': 20,
  'between two, the one in front': 20, 'between two, the one in front is further back': 5, 'too far away': 20,
};

// What is chosen: given the things near the finger and all others, the selection, or null to leave out this tap.
const ROWS = [
  ['nothing chosen', () => ({}), ORDER],
  ['another thing chosen', (rng, near, others) => others.length && { itemId: rng.pick(others).id }, ORDER],
  ['a thing near the finger chosen', (rng, near) => near.length && { itemId: rng.pick(near).id }, { 'the chosen one': 20 }],
  ['a room chosen', (rng, near, others, house) => ({ roomId: rng.pick(house.rooms).id }), ORDER],
];

for (const [name, choose, atLeast] of ROWS) test(`what a tap means: ${name}`, (t) => {
  const counts = Object.fromEntries(Object.keys(atLeast).map((key) => [key, 0]));
  const count = (key, when) => { if (when && key in counts) counts[key]++; };
  let cases = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const rng = random(seed);
    const house = randomHouse(rng, 2, 40, KINDS);
    const [scale, width, height] = SCALES[seed % SCALES.length];
    const view = createHouseScene();
    view.setSize(width, height);
    view.setHouse(house);
    view.zoomBy(scale / view.buildScale(), width / 2, height / 2);
    assert.equal(view.buildScale(), scale);
    const camera = view.prepare();
    const look = camera.getWorldDirection(new Vector3());
    const things = thingsOf(house, leanOf(camera));
    const reach = Math.min(14 / scale, 0.45); // 14 pixels, but less than the half cell between two spots
    for (const { x, z, side, far, beside, between } of taps(rng, house, things, reach)) {
      const near = [];
      for (const i of things) {
        const away = Math.hypot(Math.max(i.x0 - x, 0, x - i.x1), Math.max(i.z0 - z, 0, z - i.z1));
        if (away <= reach) near.push({ ...i, away, depth: depthOf(i, x, z, look) });
      }
      const selection = choose(rng, near, things.filter((i) => near.every((n) => n.id !== i.id)), house);
      if (!selection) continue;
      view.setSelection(selection);
      const at = view.toScreen(x, z);
      const hit = view.pick(at.x, at.y);
      cases++;
      const tap = { chosen: selection.itemId, reach };
      const right = meant(near, tap);
      const what = `${name}, seed ${seed}, tap at ${x}, ${z}${side ? `, ${side} ${beside.id} (${beside.kind})` : ''}`;
      if (!right.length) assert.equal(hit.itemId, undefined, `${what}: nothing is near`);
      else {
        assert.ok(right.some((i) => i.id === hit.itemId), `${what}: ${hit.itemId}, not ${right.map((i) => `${i.id} (${i.kind})`).join(' or ')}, of ${near.map((i) => i.id)}`);
        assert.equal(hit.roomId, house.items.find((i) => i.id === hit.itemId).roomId, `${what}: the room of the thing`);
      }
      for (const step of Object.keys(STEPS)) count(step, !meant(near, tap, step).some((i) => right.includes(i)));
      const onRug = near.some((i) => i.flat && i.away === 0);
      count(`${side} a thing on a rug`, far === 0.3 && !beside.flat && onRug && hit.itemId === beside.id);
      count('too far away', far === 1.2 && !right.length);
      if (!between || right.length > 1) continue;
      const tied = meant(near, tap, 'the one in front');
      count('between two, the one in front', tied.length > 1 && right[0].away > 0);
      count('between two, the one in front is further back', tied.length > 1 && right[0].away > 0 && tied.some((i) => i.z1 > right[0].z1));
    }
  }
  t.diagnostic(`${cases} cases; ${Object.entries(counts).map(([key, n]) => `${key}: ${n}`).join(', ')}`);
  for (const [key, least] of Object.entries(atLeast)) assert.ok(counts[key] >= least, `only ${counts[key]} cases of "${key}"`);
});
