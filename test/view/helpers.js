import { Raycaster, Vector3 } from '../../vendor/three/three.module.js';
import { ITEMS, ROOM_TYPES } from '../../src/model/catalog.js';
import { addItem, addRoom, createHouse } from '../../src/model/house.js';

export const emptyHouse = () => createHouse({ id: 'test', name: 'Test' });

// A house with the given number of rooms and items, using every room type and item kind in turn.
// With enough items there is at least one of each kind; the biggest are placed first.
export function bigHouse(roomCount, itemCount) {
  let house = emptyHouse();
  for (let i = 0; i < roomCount; i++) house = addRoom(house, ROOM_TYPES[i % ROOM_TYPES.length].id).house;
  if (itemCount >= ITEMS.length) {
    for (const { kind } of ITEMS.toSorted((a, b) => b.w * b.d - a.w * a.d)) {
      const i = house.items.length;
      for (let k = 0; k < roomCount && house.items.length === i; k++) house = addItem(house, kind, house.rooms[(i + k) % roomCount].id).house;
    }
  }
  for (let i = 0, misses = 0; house.items.length < itemCount; i++) {
    const kind = ITEMS[(i + Math.floor(i / roomCount)) % ITEMS.length].kind;
    const added = addItem(house, kind, house.rooms[i % roomCount].id);
    if (added.id) house = added.house;
    else if (++misses > 2000) throw new Error('the test house is too full');
  }
  return house;
}

export function visibleMeshes(scene) {
  const found = [];
  scene.traverseVisible((o) => { if (o.isMesh) found.push(o); });
  return found;
}

export const triangles = (meshes) => meshes.reduce((sum, m) => sum + (m.geometry.index.count / 3) * (m.isInstancedMesh ? m.count : 1), 0);

// Distance to the first room surface, or Infinity.
export function cast(meshes, from, to, far) {
  const origin = new Vector3(...from), way = new Vector3(...to).sub(origin);
  const ray = new Raycaster(origin, way.clone().normalize(), 0, far ?? way.length());
  return ray.intersectObjects(meshes, false)[0]?.distance ?? Infinity;
}
