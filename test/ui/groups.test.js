import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFor } from '../../src/ui/groups.js';
import { GROUPS, ITEMS, ROOM_TYPES } from '../../src/model/catalog.js';

test('each room type opens its own group first, and that group has cards', () => {
  const opened = ROOM_TYPES.map(({ id }) => groupFor({ id: 'r1', type: id }, new Map()));
  for (const group of opened) {
    assert.ok(GROUPS.some((g) => g.id === group), group);
    assert.ok(ITEMS.some((it) => it.group === group), group);
  }
  assert.equal(new Set(opened).size, ROOM_TYPES.length);
});

test('a room opens with the group last used for it', () => {
  const used = new Map([['r1', 'fun']]);
  assert.equal(groupFor({ id: 'r1', type: 'bedroom' }, used), 'fun');
  assert.equal(groupFor({ id: 'r2', type: 'bedroom' }, used), groupFor({ id: 'r3', type: 'bedroom' }, new Map()));
});

test('each item is in a group that has a button', () => {
  for (const it of ITEMS) assert.ok(GROUPS.some((g) => g.id === it.group), it.kind);
});
