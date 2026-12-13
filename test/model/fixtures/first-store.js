// The store of the first public version, which phones still run and whose saves this version has to find.
// Only the paths of the imports are changed. Do not edit: the tests run it to see what it writes.
import { fail, guard, ModelError } from '../../../src/model/errors.js';
import { asHouse } from '../../../src/model/core.js';
import { fromJSON, toJSON } from '../../../src/model/save.js';

const KEY = 'crea-live.house';
const BACKUP_KEY = 'crea-live.backup';
const MAX_BACKUPS = 100;
// One place for versions of the same house from other tabs, so that they never use up the backup keys.
const OTHER_TAB_KEY = 'crea-live.backup.other-tab';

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
  // The text this store last read or wrote, readable or not; undefined before the first time.
  let seen;

  return Object.freeze({
    /** `{ house, problem }`; both are null when nothing was saved. */
    load() {
      let text;
      try {
        text = storage.getItem(KEY);
      } catch {
        return { house: null, problem: 'unavailable' };
      }
      const result = read(text);
      seen = text;
      if (result.house) trusted = text;
      return result;
    },

    /**
     * What another tab has stored since this store last read or wrote, in the form `load` gives it, or null
     * when there is nothing new. Only looks: until it is loaded, a save still makes a backup of it.
     */
    news() {
      let text;
      try {
        text = storage.getItem(KEY);
      } catch {
        return null;
      }
      return text === seen ? null : read(text);
    },

    /** `{ ok, problem }`. Copies a house to a backup key and leaves the save alone. */
    setAside(house) {
      const text = toJSON(house);
      return attempt(() => backUp(storage, text));
    },

    /**
     * `{ ok, problem }`. The earlier save is only written over once any backup it needs is in place. Of the
     * versions of this same house that another tab stored unseen, only the last one written over is kept.
     */
    save(house) {
      const checked = asHouse(house);
      const text = toJSON(checked);
      return attempt(() => {
        const old = storage.getItem(KEY);
        if (old != null && old !== trusted && old !== text) {
          if (sameHouse(old, checked)) write(storage, OTHER_TAB_KEY, old);
          else backUp(storage, old);
        }
        write(storage, KEY, text);
        trusted = seen = text;
      });
    },
  });
}

/** `{ house, problem }` for a saved text, or for null when nothing was saved. */
function read(text) {
  if (text == null) return { house: null, problem: null };
  try {
    return { house: fromJSON(text), problem: null };
  } catch (err) {
    if (!(err instanceof ModelError)) throw err;
    return { house: null, problem: err.code === 'newer-save' ? 'newer-save' : 'damaged' };
  }
}

/** Runs `work`, which writes to storage; gives `{ ok, problem }`. */
function attempt(work) {
  try {
    work();
    return { ok: true, problem: null };
  } catch (err) {
    return { ok: false, problem: isFull(err) ? 'full' : 'unavailable' };
  }
}

/** Whether saved text is some version of this very house, such as one saved from another tab. */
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
