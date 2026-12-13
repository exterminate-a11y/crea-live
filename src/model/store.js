// Keeps the house in browser storage.
import { fail, guard, ModelError } from './errors.js';
import { asHouse } from './core.js';
import { fromJSON, toJSON } from './save.js';

const KEY = 'crea-live.house';
const BACKUP_KEY = 'crea-live.backup';
const MAX_BACKUPS = 100;

/**
 * A store over a localStorage-like object. Problems are reported as
 * 'damaged' (the save cannot be read), 'newer-save' (written by a newer app),
 * 'full' (no room left) or 'unavailable' (storage does not work); null means no problem.
 */
export function createStore(storage) {
  guard('bad-argument', 'The storage', () => {
    if (typeof storage?.getItem !== 'function' || typeof storage?.setItem !== 'function') {
      fail('bad-argument', 'The storage must have getItem and setItem');
    }
  });
  // The text this store last read or wrote as a good house. Anything else found in
  // storage was put there without this store knowing, so it is backed up before a save.
  let trusted = null;

  return Object.freeze({
    /** `{ house, problem }`; both are null when nothing was saved. */
    load() {
      let text;
      try {
        text = storage.getItem(KEY);
      } catch {
        return { house: null, problem: 'unavailable' };
      }
      if (text == null) return { house: null, problem: null };
      try {
        const house = fromJSON(text);
        trusted = text;
        return { house, problem: null };
      } catch (err) {
        if (!(err instanceof ModelError)) throw err;
        return { house: null, problem: err.code === 'newer-save' ? 'newer-save' : 'damaged' };
      }
    },

    /** `{ ok, problem }`. The earlier save is only written over once any backup it needs is in place. */
    save(house) {
      const checked = asHouse(house);
      const text = toJSON(checked);
      try {
        const old = storage.getItem(KEY);
        if (old != null && old !== trusted && old !== text && !sameHouse(old, checked)) backUp(storage, old);
        write(storage, KEY, text);
      } catch (err) {
        return { ok: false, problem: isFull(err) ? 'full' : 'unavailable' };
      }
      trusted = text;
      return { ok: true, problem: null };
    },
  });
}

/** Whether saved text is an earlier state of this very house, such as one saved from another tab. */
function sameHouse(text, house) {
  try {
    return fromJSON(text).id === house.id;
  } catch {
    return false;
  }
}

/** Copies text to the first free backup key, so older backups stay. */
function backUp(storage, text) {
  for (let n = 1; n <= MAX_BACKUPS; n++) {
    const key = n === 1 ? BACKUP_KEY : `${BACKUP_KEY}.${n}`;
    const taken = storage.getItem(key);
    if (taken === text) return;
    if (taken == null) return write(storage, key, text);
  }
  throw new Error('All backup keys are taken');
}

/** Some storage ignores writes without an error, so the text is read back. */
function write(storage, key, text) {
  storage.setItem(key, text);
  if (storage.getItem(key) !== text) throw new Error('The storage did not keep the data');
}

function isFull(err) {
  return err?.name === 'QuotaExceededError' || err?.name === 'NS_ERROR_DOM_QUOTA_REACHED';
}
