// Undo and redo as a list of houses.
import { asHouse } from './core.js';

const MAX_STEPS = 100;

/** Starts a history. `push` drops the redo steps; pushing the current house again adds no step. */
export function createHistory(house) {
  let houses = [asHouse(house)];
  let at = 0;
  return Object.freeze({
    get current() {
      return houses[at];
    },
    get canUndo() {
      return at > 0;
    },
    get canRedo() {
      return at < houses.length - 1;
    },
    push(next) {
      const checked = asHouse(next);
      if (checked !== houses[at]) {
        houses = [...houses.slice(0, at + 1), checked].slice(-(MAX_STEPS + 1));
        at = houses.length - 1;
      }
      return houses[at];
    },
    undo() {
      if (at > 0) at--;
      return houses[at];
    },
    redo() {
      if (at < houses.length - 1) at++;
      return houses[at];
    },
  });
}
