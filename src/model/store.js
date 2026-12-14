// Keeps houses in browser storage, each under its own key.
//
//   crea-live.house.<id>   "<made> <removed> <save>": when it was made, which is its place in the list; 0000,
//                          or a higher number for a house removed later; and the text from toJSON, or
//                          "gone" for a removed house that cannot come back
//   crea-live.open         the id of the house that was open last
//   crea-live.house        the one house of the first releases; only read here
//   crea-live.taken        fingerprints of the texts already taken over from that key
//   crea-live.backup...    saves the first releases put aside; only read here, see OLDER
//
// Houses are found by looking through the keys, so there is no index that can get out of step.
// Removing a house only changes its <removed> number, which takes no extra space.
//
// Several tabs can have the same house open. A store only writes over the version of a house that it read or
// wrote last itself; a tab whose house cannot go there keeps it with setAside.
import { checkText, fail, guard, ModelError } from './errors.js';
import { asHouse, MAX_ID, MAX_NAME } from './core.js';
import { copyHouse, renameHouse } from './house.js';
import { fromJSON, toJSON } from './save.js';

const HOUSE = 'crea-live.house.';
const OPEN = 'crea-live.open';
const OLD = 'crea-live.house';
const TAKEN = 'crea-live.taken';
const GONE = 'gone';
// Every key under which the first releases put a save that was in the way of another one.
const OLDER = ['', ...Array.from({ length: 99 }, (_, n) => `.${n + 2}`), '.other-tab'].map((end) => `crea-live.backup${end}`);
const MAX_GONE = 50; // a tab that still shows a house from before these takes it for lost and stores it again

const keyOf = (id) => HOUSE + id;
const checkId = (id) => checkText(id, 'The house id', MAX_ID);

/**
 * A store over a localStorage-like object with getItem, setItem, removeItem, key and length.
 * Problems are reported as 'damaged' (the save cannot be read), 'newer-save' (written by a newer app),
 * 'full' (no room left), 'unavailable' (storage does not work), 'missing', 'removed', or 'changed' (another
 * tab has stored a version that this store has not read); null means no problem.
 */
export function createStore(storage) {
  guard('bad-argument', 'The storage', () => {
    const methods = ['getItem', 'setItem', 'removeItem', 'key'];
    // The value of length is not read yet: blocked storage may throw, which is reported later as a problem.
    if (!methods.every((name) => typeof storage?.[name] === 'function') || !('length' in storage)) {
      fail('bad-argument', 'The storage must have getItem, setItem, removeItem, key and length');
    }
  });

  // The version of a house that this store read for the player or wrote last: { id, made, save, content }.
  let seen = null;
  let tried = null; // { house, save } of a write that failed, until it is known whether it is there all the same

  // ---- Reading ----

  function entryAt(id) {
    const text = storage.getItem(keyOf(id));
    return text == null ? null : unwrap(id, text);
  }

  /** Everything under a house key, removed houses too, in the order the houses were made. */
  function stored() {
    const { length } = storage;
    if (!Number.isInteger(length)) throw new Error('The storage has no length');
    const keys = Array.from({ length }, (_, n) => storage.key(n));
    return keys
      .filter((key) => key?.startsWith(HOUSE) && key.length > HOUSE.length && key.length <= HOUSE.length + MAX_ID)
      .map((key) => entryAt(key.slice(HOUSE.length)))
      .filter((entry) => entry !== null)
      .sort(byAge);
  }

  /**
   * The entry that the house under the old key has to become, or null when there is nothing new there.
   * `stored` tells that the entry is in place and only the fingerprint is missing.
   */
  function pending() {
    const save = storage.getItem(OLD);
    if (save == null) return null;
    const print = fingerprint(save);
    const taken = (storage.getItem(TAKEN) ?? '').split(' ').filter(Boolean);
    if (taken.includes(print)) return null;
    const marks = [...taken, print].join(' ');
    const entries = stored();
    const { house } = read(save);
    // For an unreadable save, or a house that went on differently here. The id follows from the text,
    // so that a second try after a failure does not make a second house.
    const ownId = `house-old-${print}`;
    const done = entries.find((entry) => entry.save === save || entry.id === ownId)
      ?? (house && entries.find((entry) => !entry.removed && holds(entry, contentOf(house))));
    if (done) return { entry: done, stored: true, marks };
    if (house) {
      // A house taken over before and not changed here since: the old key has a later state of it.
      const earlier = entries.findLast((entry) =>
        !entry.removed && taken.includes(fingerprint(entry.save)) && read(entry.save).house?.id === house.id);
      if (earlier) return { entry: { ...earlier, save }, stored: false, marks };
    }
    const id = house && !entries.some((entry) => entry.id === house.id) ? house.id : ownId;
    return { entry: { id, made: nextPlace(entries), removed: 0, save }, stored: false, marks };
  }

  /** Every entry, with the house under the old key even when it cannot be taken over. */
  function everything() {
    takeOver(write); // looking at the houses is no reason to give up the removed one
    const old = pending();
    const entries = stored();
    return old && !old.stored ? [...entries.filter(({ id }) => id !== old.entry.id), old.entry].sort(byAge) : entries;
  }

  const present = () => everything().filter((entry) => !entry.removed);

  function see({ id, made, save }, house) {
    seen = { id, made, save, content: contentOf(house) };
  }

  /** Looks whether a write that failed has worked all the same. Later on the same text can come from another tab. */
  function settle() {
    if (!tried) return;
    const { house, save } = tried;
    const entry = entryAt(house.id);
    tried = null;
    if (entry && !entry.removed && entry.save === save) see(entry, house);
  }

  /** Whether an entry is the version of the house that this store read or wrote last. */
  const isSeen = ({ id, save }) => seen?.id === id && seen.save === save;

  /** What keeps a house from being written over an entry, or null. */
  function obstacle(entry, house) {
    if (entry.removed) return 'removed';
    if (isSeen(entry)) return null;
    const { house: other, problem } = read(entry.save, entry.id);
    return problem ?? (contentOf(other) === contentOf(house) ? null : 'changed');
  }

  // ---- Writing ----

  /** Leaves only a note of a removed house, so that a tab that still shows it can tell. */
  const bury = (entry) => write(keyOf(entry.id), wrap({ ...entry, save: GONE }));

  /** Some storage ignores writes without an error, so the text is read back. */
  function write(key, text) {
    storage.setItem(key, text);
    if (storage.getItem(key) !== text) throw new Error('The storage did not keep the data');
  }

  /** Writes, giving up the removed house when that makes the room needed. `keep` is an id to leave alone. */
  function put(key, text, keep) {
    try {
      write(key, text);
    } catch (err) {
      if (!isFull(err)) throw err;
      const spare = stored().filter((entry) => canReturn(entry) && entry.id !== keep && keyOf(entry.id) !== key);
      if (!spare.length) throw err;
      const back = () => spare.forEach((entry) => storage.setItem(keyOf(entry.id), entry.text));
      back(); // throws when storage takes nothing at all, and then nothing is given up
      try {
        spare.forEach(bury);
        write(key, text);
      } catch (again) {
        quietly(back);
        throw again;
      }
    }
  }

  /**
   * Takes over the house under the old key, if there is a new one. When that fails, gives its id and the
   * problem: until it is done that house must not change, or it could come back or appear twice.
   * `store` is write or put, and `keep` as for put.
   */
  function takeOver(store, keep) {
    const old = pending();
    if (!old) return null;
    const { entry } = old;
    try {
      if (!old.stored) store(keyOf(entry.id), wrap(entry), keep);
      store(TAKEN, old.marks, keep);
      return null;
    } catch (err) {
      return { id: entry.id, problem: problemOf(err) };
    }
  }

  /** Stores a house after the others, under a new id when its own is in use or was used by a removed house. */
  function place(house, entries) {
    const own = entries.some((entry) => entry.id === house.id) ? copyHouse(house) : house;
    const entry = { id: own.id, made: nextPlace(entries), removed: 0, save: toJSON(own) };
    const key = keyOf(own.id);
    try {
      put(key, wrap(entry));
    } catch (err) {
      quietly(() => storage.removeItem(key)); // it can be there in spite of the error
      throw err;
    }
    return entry;
  }

  /** Changes an entry's <removed> number, or leaves it as it was. */
  function setRemoved(entry, removed, keep) {
    try {
      put(keyOf(entry.id), wrap({ ...entry, removed }), keep);
    } catch (err) {
      quietly(() => storage.setItem(keyOf(entry.id), entry.text));
      throw err;
    }
  }

  /** A house that is stored is safe even if this fails, so a failure is not reported. */
  function remember(id) {
    quietly(() => {
      if (storage.getItem(OPEN) !== id) write(OPEN, id);
    });
  }

  const lastRemoved = () => stored().filter(canReturn).sort(byRemoval).at(-1);

  return Object.freeze({
    /**
     * `{ house, problem }`: the house that was open last, or the newest one that can be read when that one
     * is gone. Both are null when there are no houses.
     */
    load() {
      return attempt({ house: null }, () => {
        const entries = present();
        const open = storage.getItem(OPEN);
        const last = entries.find((entry) => entry.id === open);
        const all = (last ? [last] : entries.reverse()).map((entry) => ({ entry, result: read(entry.save, entry.id) }));
        const { entry, result } = all.find((one) => one.result.house) ?? all[0] ?? { result: { house: null, problem: null } };
        if (result.house) see(entry, result.house);
        return result;
      });
    },

    /**
     * Looks whether the store has another version of a house than the one this store read or wrote last. Null
     * when it has not, and for a house it never had. Otherwise `{ house, problem, mine }`: the other version as
     * `load` gives it, or why there is none; `mine` tells that the given house could be in no other place. That
     * goes for every house it had when the storage cannot be read.
     */
    news(house) {
      const checked = asHouse(house);
      const { id } = checked;
      return attempt({ house: null, mine: seen?.id === id }, () => {
        settle();
        const entry = everything().find((other) => other.id === id);
        if (!entry ? seen?.id !== id : !entry.removed && isSeen(entry)) return null;
        const found = entry && !entry.removed ? read(entry.save, id) : { house: null, problem: entry ? 'removed' : 'missing' };
        // Another `made` means that the entry was away in between: what is there now did not follow from this one.
        const lost = !entry || found.problem === 'damaged' || seen?.id !== id || entry.made !== seen.made;
        const content = contentOf(checked);
        const mine = (lost || content !== seen.content) && !(entry && canReturn(entry) && holds(entry, content));
        return { ...found, mine };
      });
    },

    /** `{ houses: [{ id, name, house, problem }], problem }`; `name` is null when it cannot be read. */
    list() {
      return attempt({ houses: [] }, () => ({
        houses: present().map(({ id, save }) => {
          const { house, problem } = read(save, id);
          return { id, name: house ? house.name : nameIn(save), house, problem };
        }),
        problem: null,
      }));
    },

    /**
     * `{ copies: [{ save, name, house, problem }], problem }`: what the first releases put aside, with the text
     * in `save` and the rest as in `list()`. One that is the same as a house in the list or as an earlier one is
     * left out.
     */
    older() {
      return attempt({ copies: [] }, () => {
        const known = new Set(present().map(({ save }) => lookOf(save, read(save).house)));
        const copies = [];
        for (const key of OLDER) {
          const save = storage.getItem(key);
          if (save == null) continue;
          const { house, problem } = read(save);
          const look = lookOf(save, house);
          if (!known.has(look)) copies.push({ save, name: house ? house.name : nameIn(save), house, problem });
          known.add(look);
        }
        return { copies, problem: null };
      });
    },

    /** `{ house, problem }`. A house that can be read is the one `load` gives from now on. */
    open(id) {
      checkId(id);
      return attempt({ house: null }, () => {
        const entry = present().find((other) => other.id === id);
        if (!entry) return { house: null, problem: 'missing' };
        const result = read(entry.save, id);
        if (result.house) {
          see(entry, result.house);
          remember(id);
        }
        return result;
      });
    },

    /**
     * `{ ok, problem }`. Only writes over the version this store read or wrote last, or over the same house;
     * 'changed', 'removed', 'damaged' and 'newer-save' tell that something else is there, and 'missing' that
     * the house disappeared without being removed.
     */
    save(house) {
      const checked = asHouse(house);
      const { id } = checked;
      const save = toJSON(checked);
      return attempt({ ok: false }, () => {
        settle();
        const late = takeOver(put, id);
        const old = entryAt(id);
        // A new house waits as well, because the one that could not be taken over comes before it in the list.
        if (late && (late.id === id || !old)) return { ok: false, problem: late.problem };
        const problem = old ? obstacle(old, checked) : seen?.id === id ? 'missing' : null;
        if (problem) return { ok: false, problem };
        const made = old ? old.made : nextPlace(stored());
        try {
          put(keyOf(id), wrap({ made, removed: 0, save }), late?.id);
        } catch (err) {
          tried = { house: checked, save };
          quietly(settle);
          throw err;
        }
        see({ id, made, save }, checked);
        remember(id);
        return { ok: true, problem: null };
      });
    },

    /**
     * `{ ok, problem, id }`. Keeps a house that `save` refused: under a new id and with the same name when its
     * own place is taken. When the same house is in the list already, that one is used. `id` tells which.
     * 'removed' tells that it is the house that was removed from its place; `restore` brings that one back.
     */
    setAside(house) {
      const checked = asHouse(house);
      return attempt({ ok: false, id: null }, () => {
        const late = takeOver(put);
        if (late) return { ok: false, problem: late.problem, id: null };
        const entries = stored();
        const content = contentOf(checked);
        const own = entries.find((entry) => entry.id === checked.id);
        if (own && canReturn(own) && holds(own, content)) return { ok: false, problem: 'removed', id: null };
        const entry = entries.find((other) => !other.removed && holds(other, content)) ?? place(checked, entries);
        see(entry, checked);
        remember(entry.id);
        return { ok: true, problem: null, id: entry.id };
      });
    },

    /**
     * `{ ok, problem, id }`. Adds a house from somewhere else, such as a file, and makes it the one that is
     * open. It never goes over another house, not even over the same one: then it gets a new id. `id` tells which.
     */
    add(house) {
      const checked = asHouse(house);
      return attempt({ ok: false, id: null }, () => {
        const late = takeOver(put);
        if (late) return { ok: false, problem: late.problem, id: null };
        const entry = place(checked, stored());
        see(entry, checked);
        remember(entry.id);
        return { ok: true, problem: null, id: entry.id };
      });
    },

    /** `{ ok, problem }`. Gives a house another name without making it the one `load` gives. */
    rename(id, name) {
      checkId(id);
      checkText(name, 'The house name', MAX_NAME);
      return attempt({ ok: false }, () => {
        const late = takeOver(put, id);
        if (late?.id === id) return { ok: false, problem: late.problem };
        const entry = entryAt(id);
        if (!entry || entry.removed) return { ok: false, problem: 'missing' };
        const { house, problem } = read(entry.save, id);
        if (problem) return { ok: false, problem };
        put(keyOf(id), wrap({ ...entry, save: toJSON(renameHouse(house, name)) }), late?.id);
        return { ok: true, problem: null };
      });
    },

    /** `{ ok, problem }`. The house stays stored as the last removed one; the one before it is dropped. */
    remove(id) {
      checkId(id);
      return attempt({ ok: false }, () => {
        const late = takeOver(put, id);
        if (late?.id === id) return { ok: false, problem: late.problem };
        const entries = stored();
        const entry = entries.find((other) => other.id === id && !other.removed);
        if (!entry) return { ok: false, problem: 'missing' };
        setRemoved(entry, 1 + Math.max(...entries.map((other) => other.removed)), late?.id);
        // One that stays, here or because storage fails, is dropped with the next removal.
        const dropped = entries.filter((other) => other.removed && !(late && canReturn(other))).sort(byRemoval);
        for (const other of dropped.slice(0, -MAX_GONE)) quietly(() => storage.removeItem(keyOf(other.id)));
        for (const other of dropped.slice(-MAX_GONE).filter(canReturn)) quietly(() => bury(other));
        return { ok: true, problem: null };
      });
    },

    /** `{ id, name, house, place }` of the last removed house, or null. `place` is how many of `list()` come before it. */
    removed() {
      return attempt(null, () => {
        const entry = lastRemoved();
        if (!entry) return null;
        const { house } = read(entry.save, entry.id);
        const place = present().filter((other) => byAge(other, entry) < 0).length;
        return { id: entry.id, name: house ? house.name : nameIn(entry.save), house, place };
      });
    },

    /** `{ ok, problem, id }`: puts the last removed house back in its old place in the list. */
    restore() {
      return attempt({ ok: false, id: null }, () => {
        const late = takeOver(put, lastRemoved()?.id);
        const entry = lastRemoved();
        if (!entry) return { ok: false, problem: 'missing', id: null };
        // The waiting house may be a later state of this one, and would then be written over it.
        if (late) return { ok: false, problem: late.problem, id: null };
        setRemoved(entry, 0);
        return { ok: true, problem: null, id: entry.id };
      });
    },
  });
}

/** Runs `work`; when storage fails, gives `failed` with the problem added, or just null. */
function attempt(failed, work) {
  try {
    return work();
  } catch (err) {
    return failed && { ...failed, problem: problemOf(err) };
  }
}

function quietly(work) {
  try {
    work();
  } catch {
    // The caller has nothing better to do.
  }
}

const isFull = (err) => err?.name === 'QuotaExceededError' || err?.name === 'NS_ERROR_DOM_QUOTA_REACHED';
const problemOf = (err) => (isFull(err) ? 'full' : 'unavailable');

// ---- Entries ----

const byAge = (a, b) => a.made - b.made || (a.id < b.id ? -1 : 1);
const byRemoval = (a, b) => a.removed - b.removed;
/** After all others. With the time and chance in it, a house stored again after it disappeared gets another one. */
const nextPlace = (entries) => Math.max(Date.now() * 1000, ...entries.map((entry) => entry.made + 1)) + Math.floor(Math.random() * 1000);

const canReturn = (entry) => entry.removed > 0 && entry.save !== GONE;

/** What makes two houses the same for a player: everything but the id and the number for the next part. */
const contentOf = ({ name, rooms, items }) => JSON.stringify([name, rooms, items]);

/** What makes two saves the same for a player; for one that cannot be read that is its text. */
const lookOf = (save, house) => (house ? contentOf(house) : save);

function holds(entry, content) {
  const { house } = read(entry.save);
  return house !== null && contentOf(house) === content;
}

// <removed> has at least four digits, so that the first 9,999 removals do not make a text longer.
const wrap = ({ made, removed, save }) => `${made} ${String(removed).padStart(4, '0')} ${save}`;

/** Text without the two numbers in front is taken as a save, so that it is still found. */
function unwrap(id, text) {
  const [front, made, removed] = /^(\d{1,16}) (\d{4,15}) /.exec(text) ?? ['', 0, 0];
  return { id, text, made: Number(made), removed: Number(removed), save: text.slice(front.length) };
}

/** `{ house, problem }`. With an id, the house gets that one: the key decides, not the text. */
function read(save, id) {
  try {
    const house = fromJSON(save);
    return { house: id == null || house.id === id ? house : asHouse({ ...house, id }), problem: null };
  } catch (err) {
    if (!(err instanceof ModelError)) throw err;
    return { house: null, problem: err.code === 'newer-save' ? 'newer-save' : 'damaged' };
  }
}

/** The name in a save that cannot be read as a house, if that much can be made out. */
function nameIn(save) {
  try {
    return checkText(JSON.parse(save).name, 'The house name', MAX_NAME);
  } catch {
    return null;
  }
}

/** A short text that differs for different saves: its length and a 53-bit hash (cyrb53). */
function fingerprint(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    a = Math.imul(a ^ unit, 2654435761);
    b = Math.imul(b ^ unit, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${text.length.toString(36)}-${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}`;
}
