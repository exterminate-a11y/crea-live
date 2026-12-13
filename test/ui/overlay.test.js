import test from 'node:test';
import assert from 'node:assert/strict';
import { roomButtons, itemButtons, mostVisible, screenRect, BUTTON, GAP, toastGoesLow } from '../../src/ui/overlay.js';

// Clear areas of a small phone upright and on its side, below the top buttons.
const AREAS = [{ x0: 4, y0: 68, x1: 316, y1: 492 }, { x0: 4, y0: 68, x1: 492, y1: 316 }];

function checkSpots(spots, area) {
  const list = Object.values(spots);
  for (const p of list) {
    assert.ok(p.x - BUTTON / 2 >= area.x0 && p.x + BUTTON / 2 <= area.x1, `x ${p.x}`);
    assert.ok(p.y - BUTTON / 2 >= area.y0 && p.y + BUTTON / 2 <= area.y1, `y ${p.y}`);
  }
  for (const a of list) for (const b of list) {
    if (a === b) continue;
    assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= BUTTON + GAP - 0.1, JSON.stringify(spots));
  }
}

test('buttons stay inside the clear area and apart, wherever the thing is and whatever its size', () => {
  let seen = 0;
  for (const area of AREAS) {
    for (let x = -300; x < 600; x += 45) for (let y = -300; y < 600; y += 45) {
      for (const size of [8, 40, 90, 200, 700]) {
        const rect = { x0: x, y0: y, x1: x + size, y1: y + size * 0.9 };
        for (const spots of [roomButtons(rect, area), itemButtons(rect, area)]) {
          checkSpots(spots, area);
          seen += Object.keys(spots).length;
        }
      }
    }
  }
  assert.ok(seen > 1000);
});

test('a room with space around it gets all four handles and a bin, however small it is', () => {
  for (const size of [10, 60, 130]) {
    const rect = { x0: 160 - size / 2, y0: 280 - size / 2, x1: 160 + size / 2, y1: 280 + size / 2 };
    assert.deepEqual(Object.keys(roomButtons(rect, AREAS[0])).sort(), ['bin', 'e', 'n', 's', 'w']);
  }
});

test('a room has all four handles and a bin as long as any of it is in sight', () => {
  let seen = 0;
  for (const area of AREAS) {
    for (let x = -700; x < 600; x += 35) for (let y = -700; y < 600; y += 35) for (const size of [8, 90, 282, 400, 900]) {
      const rect = { x0: x, y0: y, x1: x + size, y1: y + size * 0.88 };
      const spots = roomButtons(rect, area);
      const inSight = rect.x1 > area.x0 && rect.x0 < area.x1 && rect.y1 > area.y0 && rect.y0 < area.y1;
      assert.equal(Object.keys(spots).length, inSight ? 5 : 0, JSON.stringify(rect));
      if (!inSight) continue;
      seen++;
      checkSpots(spots, area);
      assert.ok(spots.w.x < spots.n.x && spots.n.x < spots.e.x && spots.n.y < spots.w.y && spots.w.y < spots.s.y);
    }
  }
  assert.ok(seen > 1000);
});

test('anything in sight can be deleted; out of sight it has no buttons', () => {
  assert.ok(roomButtons({ x0: -500, y0: -500, x1: 900, y1: 900 }, AREAS[0]).bin);
  assert.deepEqual(Object.keys(itemButtons({ x0: 100, y0: 70, x1: 130, y1: 90 }, AREAS[0])), ['turn', 'bin']);
  assert.deepEqual(roomButtons({ x0: 400, y0: 100, x1: 500, y1: 200 }, AREAS[0]), {});
  assert.deepEqual(itemButtons({ x0: 400, y0: 100, x1: 500, y1: 200 }, AREAS[0]), {});
});

test('an item level with the top buttons keeps its own buttons, inside the clear area', () => {
  const rect = { x0: 100, y0: 40, x1: 120, y1: 58 };
  assert.deepEqual(itemButtons(rect, AREAS[1]), {});
  const spots = itemButtons(rect, AREAS[1], { ...AREAS[1], y0: 0 });
  assert.deepEqual(Object.keys(spots), ['turn', 'bin']);
  checkSpots(spots, AREAS[1]);
});

test('the most visible room is the one with the most pixels in the clear area', () => {
  const toScreen = (x, z) => ({ x: x * 10, y: z * 10 });
  const rooms = [{ id: 'a', x: 0, z: 0, w: 4, d: 4 }, { id: 'b', x: 4, z: 0, w: 12, d: 4 }];
  assert.equal(mostVisible(rooms, toScreen, { x0: 0, y0: 0, x1: 160, y1: 100 }).id, 'b');
  assert.equal(mostVisible(rooms, toScreen, { x0: 0, y0: 0, x1: 60, y1: 100 }).id, 'a');
  assert.equal(mostVisible(rooms, toScreen, { x0: 0, y0: 500, x1: 60, y1: 600 }), null);
  assert.deepEqual(screenRect(toScreen, { x0: 1, z0: 2, x1: 3, z1: 4 }), { x0: 10, y0: 20, x1: 30, y1: 40 });
});

test('a message moves down only when buttons are at the top and the bottom is free', () => {
  const bounds = { x0: 4, y0: 68, x1: 371, y1: 591 };
  assert.equal(toastGoesLow([], bounds), false);
  assert.equal(toastGoesLow([{ x: 200, y: 96 }, { x: 200, y: 260 }], bounds), true);
  assert.equal(toastGoesLow([{ x: 200, y: 300 }, { x: 200, y: 560 }], bounds), false);
  assert.equal(toastGoesLow([{ x: 200, y: 96 }, { x: 200, y: 560 }], bounds), false);
});
