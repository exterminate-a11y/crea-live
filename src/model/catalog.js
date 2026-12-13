// What a house can be made of: room types, items, paint and patterns.
import { fail } from './errors.js';

const freezeAll = (list) => Object.freeze(list.map(Object.freeze));

export const PAINTS = freezeAll([
  { id: 'snow', label: 'Snow', color: '#f7f3ea' },
  { id: 'sunny', label: 'Sunny', color: '#ffd84d' },
  { id: 'orange', label: 'Orange', color: '#ff9f45' },
  { id: 'red', label: 'Red', color: '#f25f5c' },
  { id: 'pink', label: 'Pink', color: '#ff9ecb' },
  { id: 'purple', label: 'Purple', color: '#a98bff' },
  { id: 'sky', label: 'Sky', color: '#7cc8ff' },
  { id: 'mint', label: 'Mint', color: '#8fe3c0' },
  { id: 'grass', label: 'Grass', color: '#6cc04a' },
  { id: 'wood', label: 'Wood', color: '#c98f5a' },
  { id: 'night', label: 'Night', color: '#3d3d66' },
]);

/** Drawn over a paint colour, on walls and floors. */
export const PATTERNS = freezeAll([
  { id: 'plain', label: 'Plain' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'dots', label: 'Dots' },
  { id: 'checks', label: 'Checks' },
  { id: 'stars', label: 'Stars' },
  { id: 'hearts', label: 'Hearts' },
]);

// Each size leaves space beside two doorways for one of each standing item that suits the room,
// and also for a bed, table, toilet, arcade, sofa and two lamps. Saved rooms have their own size.
// group: the furniture that suits the room.
export const ROOM_TYPES = freezeAll([
  { id: 'bedroom', label: 'Bedroom', icon: '🌙', w: 6, d: 6, group: 'sleep', wall: 'pink', floor: 'wood' },
  { id: 'kitchen', label: 'Kitchen', icon: '🍳', w: 7, d: 5, group: 'cook', wall: 'sunny', floor: 'snow' },
  { id: 'living', label: 'Living room', icon: '📺', w: 7, d: 6, group: 'live', wall: 'mint', floor: 'wood' },
  { id: 'bathroom', label: 'Bathroom', icon: '🛁', w: 7, d: 5, group: 'wash', wall: 'sky', floor: 'snow' },
  { id: 'gameroom', label: 'Game room', icon: '🎮', w: 6, d: 7, group: 'fun', wall: 'purple', floor: 'night' },
]);

// How the furniture cards are grouped.
export const GROUPS = freezeAll([
  { id: 'sleep', label: 'Bedroom', icon: '🌙' },
  { id: 'live', label: 'Living', icon: '📺' },
  { id: 'cook', label: 'Kitchen', icon: '🧁' },
  { id: 'wash', label: 'Bath', icon: '🫧' },
  { id: 'fun', label: 'Fun', icon: '🎉' },
]);

// flat: lies on the floor; other things can stand on it. glow: shines at night. pet: walks around.
const item = (kind, label, icon, w, d, h, group, ...traits) => ({
  kind, label, icon, w, d, h, group,
  flat: traits.includes('flat'), glow: traits.includes('glow'), pet: traits.includes('pet'),
  solid: !traits.includes('flat') && !traits.includes('pet'),
});

// Centres sit on half cells and a wall is 0.2 thick, so a footprint side of 0.5, 1.5 or 2.5
// can stand 0.05 from the wall while a whole-number side stays 0.3 away. Depths use the former,
// which lets the back of an item meet the wall.
// Saved houses rely on every kind, w and d here: do not rename, remove or enlarge one.
export const ITEMS = freezeAll([
  item('bed', 'Bed', '🛏️', 1.5, 2.5, 0.7, 'sleep'),
  item('bunk', 'Bunk bed', '🪜', 1.5, 2.5, 1.9, 'sleep'),
  item('wardrobe', 'Closet', '👕', 1.5, 0.5, 1.9, 'sleep'),
  item('dresser', 'Drawers', '🧦', 1.5, 0.5, 0.9, 'sleep'),
  item('desk', 'Desk', '✏️', 1.5, 1.5, 0.9, 'sleep'),
  item('beanbag', 'Beanbag', '🟣', 1, 1, 0.6, 'sleep'),
  item('teddy', 'Teddy', '🧸', 0.5, 0.5, 0.6, 'sleep'),
  item('sofa', 'Sofa', '🛋️', 2.5, 1.5, 0.9, 'live'),
  item('armchair', 'Armchair', '💺', 1.5, 1.5, 0.9, 'live'),
  item('tv', 'TV', '🖥️', 1.5, 0.5, 1.2, 'live', 'glow'),
  item('bookshelf', 'Books', '📚', 1.5, 0.5, 1.8, 'live'),
  item('lamp', 'Lamp', '💡', 0.5, 0.5, 1.6, 'live', 'glow'),
  item('rug', 'Rug', '🟦', 2.5, 1.5, 0.04, 'live', 'flat'),
  item('roundrug', 'Round rug', '🔴', 1.5, 1.5, 0.04, 'live', 'flat'),
  item('plant', 'Plant', '🌵', 0.5, 0.5, 1.1, 'live'),
  item('fireplace', 'Fireplace', '🔥', 1.5, 0.5, 1.3, 'live', 'glow'),
  item('fishtank', 'Fish tank', '🐠', 1.5, 0.5, 1.1, 'live', 'glow'),
  item('piano', 'Piano', '🎹', 1.5, 1.5, 1.1, 'live'),
  item('table', 'Table', '🍽️', 1.5, 1.5, 0.8, 'cook'),
  item('chair', 'Chair', '🪑', 0.5, 0.5, 0.9, 'cook'),
  item('fridge', 'Fridge', '🧊', 1, 0.5, 1.8, 'cook'),
  item('stove', 'Stove', '🍳', 1, 0.5, 0.9, 'cook'),
  item('sink', 'Sink', '🚰', 1, 0.5, 0.9, 'cook'),
  item('counter', 'Counter', '🔪', 1, 0.5, 0.9, 'cook'),
  item('popcorn', 'Popcorn', '🍿', 0.5, 0.5, 1.5, 'cook', 'glow'),
  item('toilet', 'Toilet', '🚽', 1, 1.5, 0.9, 'wash'),
  item('bathtub', 'Bathtub', '🛁', 2, 1.5, 0.7, 'wash'),
  item('shower', 'Shower', '🚿', 1.5, 1.5, 2, 'wash'),
  item('basin', 'Wash sink', '🧼', 1, 0.5, 0.9, 'wash'),
  item('towels', 'Towels', '🧺', 1, 0.5, 1, 'wash'),
  item('duck', 'Duck', '🦆', 0.5, 0.5, 0.5, 'wash'),
  item('arcade', 'Arcade', '🕹️', 1, 1.5, 1.9, 'fun', 'glow'),
  item('pool', 'Pool', '🏊', 3.5, 2.5, 0.5, 'fun'),
  item('hottub', 'Hot tub', '♨️', 2.5, 2.5, 0.8, 'fun', 'glow'),
  item('pooltable', 'Pool table', '🎱', 2.5, 1.5, 0.9, 'fun'),
  item('drums', 'Drums', '🥁', 1.5, 1.5, 1.1, 'fun'),
  item('jukebox', 'Jukebox', '🎵', 1, 0.5, 1.5, 'fun', 'glow'),
  item('dance', 'Dance floor', '🕺', 2.5, 2.5, 0.04, 'fun', 'flat', 'glow'),
  item('dog', 'Dog', '🐶', 0.5, 0.5, 0.6, 'fun', 'pet'),
  item('cat', 'Cat', '🐱', 0.5, 0.5, 0.5, 'fun', 'pet'),
]);

const index = (list, key) => new Map(list.map((entry) => [entry[key], entry]));
const roomTypes = index(ROOM_TYPES, 'id');
const items = index(ITEMS, 'kind');
const paints = index(PAINTS, 'id');
const patterns = index(PATTERNS, 'id');

function lookup(map, key, code, what) {
  return map.get(key) ?? fail(code, typeof key === 'string' ? `Unknown ${what} "${key}"` : `A ${what} must be text`);
}

export const roomType = (id) => lookup(roomTypes, id, 'unknown-type', 'room type');
export const itemKind = (kind) => lookup(items, kind, 'unknown-kind', 'item kind');
export const paint = (id) => lookup(paints, id, 'unknown-paint', 'paint');
export const pattern = (id) => lookup(patterns, id, 'unknown-pattern', 'pattern');
