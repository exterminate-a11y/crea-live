// Which group of furniture cards to open first.
import { roomType } from '../model/catalog.js';

/** The group last used for this room, or the one that suits its type the first time. */
export function groupFor(room, used) {
  return used.get(room.id) ?? roomType(room.type).group;
}
