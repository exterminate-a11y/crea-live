// What the houses are called on the screen. Two houses can have the same name, after a copy was opened or when
// two tabs changed one house; then all but the first get a number. Only what is shown changes, not the house.

import { WORDS } from './words.js';

/** The name a house has itself, for where it is typed and for older copies. */
export const nameOf = ({ name }) => name || WORDS.noNameHouse;

/**
 * `labels(id)` for what `houses()` of the session gives, no two the same. The removed house is counted in its
 * old place, so removing one and bringing it back leaves the other numbers as they were. They can change later,
 * for example when the next removal drops it for good.
 */
export function labelsFor({ houses, removed }) {
  const all = [...houses];
  // One removed in another tab can still be on the screen here; that is the same house.
  if (removed && !houses.some((h) => h.id === removed.id)) all.splice(removed.place, 0, removed);
  const names = new Set(all.map(nameOf));
  const used = new Set();
  const labels = new Map();
  for (const one of all) {
    const name = nameOf(one);
    let label = name;
    for (let n = 2; used.has(label) || (label !== name && names.has(label)); n++) label = WORDS.numbered(name, n);
    used.add(label);
    labels.set(one.id, label);
  }
  return (id) => labels.get(id);
}
