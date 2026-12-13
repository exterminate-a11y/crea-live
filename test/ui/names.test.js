// What houses with the same name are called on the screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { labelsFor } from '../../src/ui/names.js';
import { WORDS } from '../../src/ui/words.js';

/** Labels of houses with these names, in order; their ids are a, b, c and so on. */
function labels(names, removed = null) {
  const houses = names.map((name, n) => ({ id: String.fromCharCode(97 + n), name }));
  const label = labelsFor({ houses, removed });
  return [...houses.map(({ id }) => label(id)), ...(removed ? [label(removed.id)] : [])];
}

test('houses with the same name get a number, and other names stay as they are', () => {
  assert.deepEqual(labels([]), []);
  assert.deepEqual(labels(['My house', 'Blue', 'House 2']), ['My house', 'Blue', 'House 2']);
  assert.deepEqual(labels(['My house', 'Blue', 'My house', 'My house']), ['My house', 'Blue', 'My house 2', 'My house 3']);
  assert.deepEqual(labels([null, null]), [WORDS.noNameHouse, `${WORDS.noNameHouse} 2`]);
});

test('a number never makes the name of another house, wherever that one is in the list', () => {
  assert.deepEqual(labels(['My house', 'My house', 'My house 2']), ['My house', 'My house 3', 'My house 2']);
  assert.deepEqual(labels(['My house 2', 'My house', 'My house', 'My house 2']), ['My house 2', 'My house', 'My house 3', 'My house 2 2']);
  const names = ['A', 'A 2', 'A', 'A 2 2', 'A 2', 'A 3', 'A', 'A'];
  assert.equal(new Set(labels(names)).size, names.length);
});

test('numbers close up when the removed house is gone for good', () => {
  assert.deepEqual(labels(['X'], { id: 'r', name: 'X', place: 1 }), ['X', 'X 2'], 'X, X 2 and X 3 were there; X was removed first and then X 3');
});

test('numbers stay when a house is removed and when it comes back', () => {
  assert.deepEqual(labels(['X', 'X'], { id: 'r', name: 'X', place: 0 }), ['X 2', 'X 3', 'X']);
  assert.deepEqual(labels(['X', 'X'], { id: 'r', name: 'X', place: 1 }), ['X', 'X 3', 'X 2']);
  assert.deepEqual(labels(['X', 'X'], { id: 'r', name: 'X', place: 2 }), ['X', 'X 2', 'X 3']);
  assert.deepEqual(labels(['X', 'X'], { id: 'b', name: 'X', place: 0 }), ['X', 'X 2', 'X 2'], 'a removed house that is still on the screen is one house');
});
