// A small floor plan of a house for its card. Pure geometry.
import { paint } from '../model/catalog.js';

const EDGE = 0.06; // part of the picture left free on each side
const BIGGEST = 11; // percent of the height for one cell at most, so one small room does not fill the picture

/**
 * The rooms as rectangles in percent of a picture that is `ratio` times as wide as it is high:
 * `[{ left, top, width, height, color }]`, with the whole house in the middle.
 */
export function planOf(house, ratio) {
  const { rooms } = house;
  if (!rooms.length) return [];
  const x0 = Math.min(...rooms.map((r) => r.x));
  const z0 = Math.min(...rooms.map((r) => r.z));
  const wide = Math.max(...rooms.map((r) => r.x + r.w)) - x0;
  const deep = Math.max(...rooms.map((r) => r.z + r.d)) - z0;
  // Percent of the height that one cell takes.
  const cell = Math.min((100 * ratio * (1 - 2 * EDGE)) / wide, (100 * (1 - 2 * EDGE)) / deep, BIGGEST);
  const left = (100 - (wide * cell) / ratio) / 2;
  const top = (100 - deep * cell) / 2;
  return rooms.map((r) => ({
    left: left + ((r.x - x0) * cell) / ratio,
    top: top + (r.z - z0) * cell,
    width: (r.w * cell) / ratio,
    height: r.d * cell,
    color: paint(r.floor).color,
  }));
}
