// Which group of furniture cards to open first.
import { GROUPS } from '../model/catalog.js';

const SUITS = { bedroom: 'sleep', kitchen: 'cook', living: 'live', bathroom: 'wash', gameroom: 'fun' };

/** The group last used for this room, or the one that suits its type the first time. */
export function groupFor(room, used) {
  return used.get(room.id) ?? SUITS[room.type] ?? GROUPS[0].id;
}
