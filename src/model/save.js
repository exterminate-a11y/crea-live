// Houses as text.
import { fail } from './errors.js';
import { asHouse, readHouse, VERSION } from './core.js';

// For each old version, a function that turns its data into the next version's.
// Version 1 is the first, so there is nothing to migrate yet.
const MIGRATIONS = new Map([]);

export const toJSON = (house) => JSON.stringify(asHouse(house));

/**
 * Reads a saved house. Damaged data throws a ModelError with code 'bad-save';
 * data from a newer version of the app throws one with code 'newer-save'.
 */
export function fromJSON(text) {
  if (typeof text !== 'string') fail('bad-argument', 'A save must be text');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    fail('bad-save', 'The save is not valid JSON');
  }
  if (!Number.isInteger(data?.version)) fail('bad-save', 'The save has no version');
  if (data.version > VERSION) fail('newer-save', `The save has version ${data.version}; this app knows up to ${VERSION}`);
  for (let version = data.version; version < VERSION; version++) {
    const migrate = MIGRATIONS.get(version) ?? fail('bad-save', `There was no version ${version}`);
    data = migrate(data);
  }
  return readHouse(data, 'bad-save');
}
