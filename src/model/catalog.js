// What a house can be made of: room types, items and paint.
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

export const ROOM_TYPES = freezeAll([
  { id: 'bedroom', label: 'Bedroom', icon: '🛏️', w: 4, d: 4, wall: 'pink', floor: 'wood' },
  { id: 'kitchen', label: 'Kitchen', icon: '🍳', w: 5, d: 4, wall: 'sunny', floor: 'snow' },
  { id: 'living', label: 'Living room', icon: '🛋️', w: 6, d: 5, wall: 'mint', floor: 'wood' },
  { id: 'bathroom', label: 'Bathroom', icon: '🛁', w: 4, d: 4, wall: 'sky', floor: 'snow' },
  { id: 'gameroom', label: 'Game room', icon: '🎮', w: 5, d: 5, wall: 'purple', floor: 'night' },
]);

// Centres sit on half cells and a wall is 0.2 thick, so a footprint side of 0.5, 1.5 or 2.5
// can stand 0.05 from the wall while a whole-number side stays 0.3 away. Depths use the former,
// which lets the back of an item meet the wall.
export const ITEMS = freezeAll([
  { kind: 'bed', label: 'Bed', icon: '🛏️', w: 1.5, d: 2.5, h: 0.7, solid: true },
  { kind: 'sofa', label: 'Sofa', icon: '🛋️', w: 2.5, d: 1.5, h: 0.9, solid: true },
  { kind: 'table', label: 'Table', icon: '🍽️', w: 1.5, d: 1.5, h: 0.8, solid: true },
  { kind: 'lamp', label: 'Lamp', icon: '💡', w: 0.5, d: 0.5, h: 1.6, solid: true },
  { kind: 'toilet', label: 'Toilet', icon: '🚽', w: 1, d: 1.5, h: 0.9, solid: true },
  { kind: 'arcade', label: 'Arcade', icon: '🕹️', w: 1, d: 1.5, h: 1.9, solid: true },
]);

const index = (list, key) => new Map(list.map((entry) => [entry[key], entry]));
const roomTypes = index(ROOM_TYPES, 'id');
const items = index(ITEMS, 'kind');
const paints = index(PAINTS, 'id');

function lookup(map, key, code, what) {
  return map.get(key) ?? fail(code, typeof key === 'string' ? `Unknown ${what} "${key}"` : `A ${what} must be text`);
}

export const roomType = (id) => lookup(roomTypes, id, 'unknown-type', 'room type');
export const itemKind = (kind) => lookup(items, kind, 'unknown-kind', 'item kind');
export const paint = (id) => lookup(paints, id, 'unknown-paint', 'paint');
