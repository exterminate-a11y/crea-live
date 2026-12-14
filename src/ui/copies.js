// Copies of houses as files on the phone. Nothing leaves the phone here: the browser saves and reads the files.

import { toJSON } from '../model/save.js';
import { el } from './dom.js';
import { WORDS } from './words.js';

const MAX_BYTES = 500 * 1024; // far more than any house somebody builds by hand
const MAX_NAME = 40; // characters of the house's name in the file name; phones allow 255 bytes in all
const END = 10; // of those for the end, where the number of a house is that has the same name as another one

/** A file name from a house name, with only what every phone and computer allows in one, and shortened in the middle. */
function fileName(name) {
  const all = Array.from(name.replace(/[^\p{L}\p{M}\p{N}-]+/gu, ' ').trim());
  const some = all.length > MAX_NAME ? [...all.slice(0, MAX_NAME - END), ...all.slice(-END)] : all;
  return `${WORDS.copyName(some.join(''))}.json`;
}

/**
 * Hands the browser a file with the house, called after `name`. Gives null, 'too-big' when it could not be opened
 * again, or 'failed'. Null does not mean that the file is there: a browser does not tell when it keeps none.
 */
export function saveCopy(house, name = house.name) {
  const file = new Blob([toJSON(house)], { type: 'application/json' });
  if (file.size > MAX_BYTES) return 'too-big';
  const download = fileName(name);
  // The address stays valid until the app closes: the browser can ask first, and nothing tells when it is done.
  try {
    el('a', '', { href: URL.createObjectURL(file), download }).click();
  } catch {
    return 'failed';
  }
  return null;
}

/** `{ text, problem }` of a file somebody picked; `problem` is null, 'too-big' or 'unreadable'. */
export async function readCopy(file) {
  if (file.size > MAX_BYTES) return { text: null, problem: 'too-big' };
  try {
    return { text: await file.text(), problem: null };
  } catch {
    return { text: null, problem: 'unreadable' };
  }
}
