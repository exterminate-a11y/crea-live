// The 3D scene for a house: what is in it, where the cameras are and what a finger points at.
// It needs no WebGL and no page, so all of it can be tested in Node. Positions on the screen are
// CSS pixels from the canvas' top-left corner; view.js adds the canvas' place on the page.
//
// Draw calls: one per room, one per furniture kind in use, one for the soft shadows of furniture and
// one for those of pets, one each for the ground, the markers and (walk mode) the sky. The time of
// day and the number of lamps make no difference.
import {
  BackSide, BufferAttribute, Color, DirectionalLight, DynamicDrawUsage, Euler, HemisphereLight, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Quaternion,
  Scene, SphereGeometry, Vector3,
} from '../../vendor/three/three.module.js';
import { itemKind, paint } from '../model/catalog.js';
import { itemRect } from '../model/house.js';
import { doors, walls } from '../model/layout.js';
import { clampCamera, COS, createBuildCamera, EYE, frame, pan, SIN, toCanvas, toGround, walkFov, zoom } from './camera.js';
import { fieldsOf, finite, idOrNone, named, reading, ViewError } from './errors.js';
import { itemGeometry, paintedMaterial } from './items.js';
import { DUSK, lightAt, lightsByRoom, SELF_LIT } from './night.js';
import { BUILD_WALL_H, roomGeometry, roomMaterial, solidsOf } from './rooms.js';
import { blobTexture, gridTexture } from './textures.js';

const NEAR = 0.05; // the corners of the near plane stay within 0.1 of the eye, well short of a wall
const GRASS = '#a6db88';
const SKY = '#8fd3ff';
const GROUND_SIZE = 1000;
const DAYLIGHT = [1, 1, 1];
const NIGHT = new Color('#33417f'); // what is left of the colours outside
// Soft shadows lie just above rugs, which are 0.04 thick, so furniture on a rug has one too.
const SHADOW_Y = 0.05;
const DUSK_COLOR = new Color().setRGB(DUSK.r, DUSK.g, DUSK.b);
const STEPS = 9; // walking pets take about three steps a cell

const SELECT = '#ffe14a', GOOD = '#19c45b', BAD = '#ff3131', INK = '#33265c';

// Draw order for solid things, front to back where possible so hidden pixels are skipped.
const ORDER = { room: -1, item: -1, ground: 0, sky: 1 };

// Build mode stacks things by pulling them towards the camera. Without perspective that does not
// move them on the screen; it only decides what covers what. Furniture is at most 2 cells
// high, which reaches about 2.3 cells towards the camera, so the first layer already clears it.
const LAYER = { shadow: 2.5, marker: 3, held: 6, top: 9 };

const UP = new Vector3(0, 1, 0);
const TOWARDS_CAMERA = new Vector3(0, SIN, COS);
const lifted = (x, y, z, layer) => new Vector3(x, y, z).addScaledVector(TOWARDS_CAMERA, layer);

// Copies of one shape in one draw call. Grows by doubling; a replaced mesh is disposed.
// `tints` are [r, g, b] factors for the colours of each copy.
function createPool(scene, name, geometry, material, renderOrder) {
  let mesh = null;
  return (matrices, tints) => {
    if (!mesh || matrices.length > mesh.instanceMatrix.count) {
      if (!matrices.length) return;
      if (mesh) {
        scene.remove(mesh);
        mesh.dispose();
      }
      mesh = new InstancedMesh(geometry, material, Math.max(8, 2 ** Math.ceil(Math.log2(matrices.length))));
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = renderOrder;
      mesh.setColorAt(0, new Color()); // makes room for the tints
      scene.add(mesh);
    }
    matrices.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.instanceColor.array.set(tints?.[i] ?? DAYLIGHT, i * 3);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.count = matrices.length;
    mesh.visible = matrices.length > 0;
  };
}

function createSky() {
  const geometry = new SphereGeometry(150, 16, 12);
  const shade = new Float32Array(geometry.attributes.position.count * 3);
  const low = new Color('#e3f6ff'), high = new Color('#5db7f5'), grass = new Color(GRASS), c = new Color();
  for (let i = 0; i < geometry.attributes.position.count; i++) {
    const y = geometry.attributes.position.getY(i) / 150;
    (y < -0.01 ? c.copy(grass) : c.lerpColors(low, high, Math.min(1, y * 1.6))).toArray(shade, i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(shade, 3));
  const sky = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide, depthWrite: false }));
  sky.renderOrder = ORDER.sky;
  return sky;
}

export function createHouseScene() {
  const scene = new Scene();
  scene.background = new Color(GRASS);
  const sun = new DirectionalLight('#fff4dd');
  sun.position.set(-3, 8, 5);
  const daylight = new HemisphereLight('#ffffff');
  scene.add(daylight, sun);

  const ground = new Mesh(new PlaneGeometry(GROUND_SIZE, GROUND_SIZE).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: gridTexture() }));
  ground.geometry.attributes.uv.array.forEach((v, i, uv) => { uv[i] = v * GROUND_SIZE; });
  ground.position.y = -0.04;
  ground.renderOrder = ORDER.ground;
  const sky = createSky();
  scene.add(ground, sky);

  const flat = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const soft = new MeshBasicMaterial({ map: blobTexture(), color: '#2a1d4a', transparent: true, opacity: 0.38, depthWrite: false });
  const placeBlobs = createPool(scene, 'shadows', flat, soft, 0), placePetBlobs = createPool(scene, 'pet shadows', flat, soft, 0);
  const itemPools = new Map();

  const marker = new InstancedMesh(flat, new MeshBasicMaterial(), 12);
  marker.instanceMatrix.setUsage(DynamicDrawUsage);
  marker.name = 'marker';
  marker.frustumCulled = false;
  marker.setColorAt(0, new Color());
  scene.add(marker);

  const buildCamera = new OrthographicCamera(-1, 1, 1, -1, 1, 1200);
  const walkCamera = new PerspectiveCamera(60, 1, NEAR, 300);
  walkCamera.rotation.order = 'YXZ';
  walkCamera.position.y = EYE;

  const cam = createBuildCamera();
  let house = null;
  let mode = 'build';
  let time = 'day';
  let pets = null; // item id -> { x, z, yaw, moving, walked } while the caller says where pets are
  let lights = new Map(); // room id -> the glowing things that reach it, at night
  let selection = null;
  let dragged = null;
  let untouched = true; // the camera is where framing put it, so a new screen size may frame again
  let framedRoom = null; // the id of the room that was framed, or null for the whole house
  const roomMeshes = new Map(); // room id -> { mesh, key }

  const rooms = () => house?.rooms ?? [];
  const items = () => house?.items ?? [];
  const find = (list, id) => list.find((x) => x.id === id);

  function syncRooms() {
    const segments = house ? walls(house) : [];
    const night = mode === 'walk' && time === 'night';
    lights = night && house ? lightsByRoom(house) : new Map();
    const alive = new Set();
    for (const room of rooms()) {
      alive.add(room.id);
      const solids = solidsOf(room, segments);
      const wall = paint(room.wall).color, floor = paint(room.floor).color;
      const look = { wall, floor, wallPattern: room.wallPattern ?? 'plain', floorPattern: room.floorPattern ?? 'plain' };
      const near = lights.get(room.id) ?? null;
      const key = JSON.stringify([mode, room.w, room.d, look, solids, near]);
      const old = roomMeshes.get(room.id);
      if (old?.key === key) continue;
      const geometry = roomGeometry(room, solids, look, mode, near && ((x, y, z, n) => lightAt(near, x, y, z, n)));
      if (old) {
        old.mesh.geometry.dispose();
        old.mesh.geometry = geometry;
        old.mesh.material = roomMaterial(look);
        old.key = key;
      } else {
        const mesh = new Mesh(geometry, roomMaterial(look));
        mesh.name = `room ${room.id}`;
        mesh.renderOrder = ORDER.room;
        scene.add(mesh);
        roomMeshes.set(room.id, { mesh, key });
      }
    }
    for (const [id, { mesh }] of roomMeshes) {
      if (alive.has(id)) continue;
      scene.remove(mesh);
      mesh.geometry.dispose();
      roomMeshes.delete(id);
    }
  }

  // How bright a thing is drawn. At night glowing things show their full colours and the rest takes
  // on the light around it, measured at its middle.
  function tintOf(item, x, z) {
    if (!lights.size) return DAYLIGHT;
    const kind = itemKind(item.kind);
    if (kind.glow) return SELF_LIT;
    const room = rooms().find((r) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d) ?? find(rooms(), item.roomId);
    return lightAt(lights.get(room.id), x - room.x, kind.h / 2, z - room.z);
  }

  function fillPools(byKind, pet) {
    for (const kind of byKind.keys()) {
      if (!itemPools.has(kind)) itemPools.set(kind, { pet, fill: createPool(scene, `item ${kind}`, itemGeometry(kind), paintedMaterial, ORDER.item) });
    }
    for (const [kind, pool] of itemPools) {
      if (pool.pet !== pet) continue;
      const { matrices = [], tints } = byKind.get(kind) ?? {};
      pool.fill(matrices, tints);
    }
  }

  const gather = (byKind, kind, matrix, tint) => {
    if (!byKind.has(kind)) byKind.set(kind, { matrices: [], tints: [] });
    byKind.get(kind).matrices.push(matrix);
    byKind.get(kind).tints.push(tint);
  };

  // Cheap enough to run on every drag step: it only moves things.
  function place() {
    const drag = mode === 'build' ? dragged : null;
    const heldItem = mode === 'build' ? (dragged ?? selection)?.itemId : null;
    const corners = new Map();
    for (const room of rooms()) {
      const moving = drag?.roomId === room.id;
      const corner = moving ? { x: drag.x, z: drag.z, layer: LAYER.held } : { x: room.x, z: room.z, layer: 0 };
      roomMeshes.get(room.id).mesh.position.copy(lifted(corner.x, 0, corner.z, corner.layer));
      corners.set(room.id, corner);
    }

    const byKind = new Map(), blobs = [];
    const turned = new Quaternion(), one = new Vector3(1, 1, 1);
    for (const item of items()) {
      const { w, d, flat: lies, pet } = itemKind(item.kind);
      if (pet && mode === 'walk') continue; // see placePets
      const corner = corners.get(item.roomId), moving = drag?.itemId === item.id;
      const x = moving ? drag.x : corner.x + item.x, z = moving ? drag.z : corner.z + item.z;
      // A chosen thing comes to the front, except a rug: the furniture on it stays on it.
      const layer = item.id === heldItem && !lies ? LAYER.held : corner.layer;
      turned.setFromAxisAngle(UP, (-item.rot * Math.PI) / 2);
      gather(byKind, item.kind, new Matrix4().compose(lifted(x, 0, z, layer), turned, one), tintOf(item, x, z));
      if (lies) continue;
      blobs.push(new Matrix4().compose(lifted(x, SHADOW_Y, z, moving ? LAYER.shadow : corner.layer), turned, new Vector3(w + 0.36, 1, d + 0.36)));
    }
    // In build mode pets are placed above like everything else.
    const petKinds = new Map();
    for (const kind of [...byKind.keys()]) {
      if (!itemKind(kind).pet) continue;
      petKinds.set(kind, byKind.get(kind));
      byKind.delete(kind);
    }
    fillPools(byKind, false);
    placeBlobs(blobs);
    if (mode === 'walk') placePets();
    else {
      fillPools(petKinds, true);
      placePetBlobs([]);
    }
  }

  // Walk mode only, and the only thing that moves there, so it has its own small pools.
  function placePets() {
    const byKind = new Map(), blobs = [], one = new Vector3(1, 1, 1);
    for (const item of items()) {
      const { w, d, h, pet } = itemKind(item.kind);
      if (!pet) continue;
      const room = find(rooms(), item.roomId), at = pets?.get(item.id);
      const x = at ? at.x : room.x + item.x, z = at ? at.z : room.z + item.z;
      // Models face +z and yaw 0 faces -z, hence the half turn.
      const turn = at ? at.yaw + Math.PI : (-item.rot * Math.PI) / 2;
      // A little hop and sway in step with the distance walked.
      const beat = at?.moving ? Math.sin(at.walked * STEPS) : 0;
      const pose = new Quaternion().setFromEuler(new Euler(0, turn, beat * 0.09, 'YXZ'));
      gather(byKind, item.kind, new Matrix4().compose(new Vector3(x, Math.abs(beat) * h * 0.08, z), pose, one), tintOf(item, x, z));
      blobs.push(new Matrix4().compose(new Vector3(x, SHADOW_Y, z), new Quaternion().setFromAxisAngle(UP, turn), new Vector3(w + 0.2, 1, d + 0.2)));
    }
    fillPools(byKind, true);
    placePetBlobs(blobs);
  }

  function markedArea() {
    if (mode !== 'build') return null;
    const target = dragged ?? selection;
    if (!target) return null;
    const item = target.itemId != null ? find(items(), target.itemId) : null;
    const room = item ? null : find(rooms(), target.roomId);
    if (!item && !room) return null;
    const r = item ? { ...itemRect(house, item) } : { x0: room.x, z0: room.z, x1: room.x + room.w, z1: room.z + room.d };
    if (dragged) {
      const dx = dragged.x - (item ? (r.x0 + r.x1) / 2 : r.x0), dz = dragged.z - (item ? (r.z0 + r.z1) / 2 : r.z0);
      r.x0 += dx; r.x1 += dx; r.z0 += dz; r.z1 += dz;
    }
    return { ...r, isItem: !!item, state: !dragged ? 'selected' : dragged.ok ? 'good' : 'bad' };
  }

  // A frame around the chosen thing, as bars of a fixed width on the screen. A spot that does not
  // fit also gets a cross, so the difference does not depend on seeing red and green.
  function drawMarker() {
    const area = markedArea();
    marker.visible = !!area;
    if (!area) return;
    const { x0, z0, x1, z1, isItem, state } = area;
    const y = isItem ? 0.02 : BUILD_WALL_H;
    const layer = isItem && state !== 'bad' ? LAYER.marker : LAYER.top; // furniture stands in its frame
    const px = 1 / cam.scale, wide = state === 'selected' ? 4 : 6;
    const middle = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    const turned = new Quaternion(), hex = { selected: SELECT, good: GOOD, bad: BAD }[state];
    let n = 0;
    const bar = (x, z, long, thick, angle, paintHex) => {
      marker.setMatrixAt(n, new Matrix4().compose(lifted(x, y, z, layer + (paintHex === INK ? 0 : 0.05)), turned.setFromAxisAngle(UP, angle), new Vector3(long, 1, thick)));
      marker.setColorAt(n++, new Color(paintHex));
    };
    for (const [thick, paintHex] of [[(wide + 4) * px, INK], [wide * px, hex]]) {
      const out = (wide / 2) * px, w = x1 - x0 + out * 2, d = z1 - z0 + out * 2;
      for (const s of [-1, 1]) {
        bar(middle.x, middle.z + (s * d) / 2, w + thick, thick, 0, paintHex);
        bar(middle.x + (s * w) / 2, middle.z, d + thick, thick, Math.PI / 2, paintHex);
      }
      if (state === 'bad') for (const s of [-1, 1]) bar(middle.x, middle.z, Math.hypot(w, d), thick, s * Math.atan2(d, w), paintHex);
    }
    marker.count = n;
    marker.instanceMatrix.needsUpdate = true;
    marker.instanceColor.needsUpdate = true;
  }

  // Brings cameras and markers up to date and returns the camera to draw with.
  function prepare() {
    const walking = mode === 'walk', night = walking && time === 'night';
    sky.visible = walking;
    // Indoors, more light comes from below so the ceiling stays bright.
    daylight.intensity = walking ? 2.75 : 2.3;
    daylight.color.set('#ffffff');
    daylight.groundColor.set(walking ? '#f4ece4' : '#e2d6cc');
    sun.intensity = walking ? 0.6 : 1.1;
    scene.background.set(walking ? SKY : GRASS);
    sky.material.color.set('#ffffff');
    ground.material.color.set('#ffffff');
    if (night) {
      for (const c of [daylight.color, daylight.groundColor]) c.multiply(DUSK_COLOR);
      sun.intensity = 0;
      for (const c of [scene.background, sky.material.color, ground.material.color]) c.multiply(NIGHT);
    }
    const camera = walking ? walkCamera : buildCamera;
    const width = cam.width || 1, height = cam.height || 1;
    if (walking) {
      camera.aspect = width / height;
      camera.fov = walkFov(camera.aspect);
      sky.position.copy(camera.position);
      ground.position.set(Math.round(camera.position.x), ground.position.y, Math.round(camera.position.z));
    } else {
      camera.right = width / 2 / cam.scale;
      camera.left = -camera.right;
      camera.top = height / 2 / cam.scale;
      camera.bottom = -camera.top;
      camera.position.set(cam.x, 0, cam.z).addScaledVector(TOWARDS_CAMERA, 600);
      camera.lookAt(cam.x, 0, cam.z);
      ground.position.set(Math.round(cam.x), ground.position.y, Math.round(cam.z));
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    drawMarker();
    return camera;
  }

  function frameHouse() {
    frame(cam, rooms());
    untouched = true;
    framedRoom = null;
  }

  // Same margins and largest scale as the house.
  function frameRoom(roomId) {
    const room = find(rooms(), roomId);
    if (!room) throw new ViewError('BAD_INPUT', `There is no room ${named(roomId)} to frame`);
    frame(cam, [room]);
    untouched = true;
    framedRoom = roomId;
  }

  function setHouse(next) {
    if (next === house) return false;
    reading('The house', () => doors(next)); // the model checks a house before it looks for doorways
    const first = !rooms().length && next.rooms.length > 0;
    house = next;
    syncRooms();
    place();
    if (first) frameHouse();
    return true;
  }

  function setMode(next) {
    if (next !== 'build' && next !== 'walk') throw new ViewError('BAD_INPUT', `There is no mode ${named(next)}`);
    if (next === mode) return false;
    mode = next;
    syncRooms();
    place();
    return true;
  }

  function setTime(next) {
    if (next !== 'day' && next !== 'night') throw new ViewError('BAD_INPUT', `There is no time ${named(next)}`);
    if (next === time) return false;
    time = next;
    if (mode !== 'walk') return false;
    syncRooms();
    place();
    return true;
  }

  // Returns whether the picture changed, so nothing is drawn while all pets rest. Ids that are not
  // in the house are skipped; pets that are not in the list stay at their item's spot.
  function setPets(list) {
    const next = list == null ? null : reading('The list of pets', () => {
      if (!Array.isArray(list)) throw new ViewError('BAD_INPUT', 'setPets needs a list or null');
      return new Map(list.map((pet) => {
        const { itemId, x, z, yaw, moving } = fieldsOf(pet, 'a pet');
        if (idOrNone(itemId, 'itemId') == null || typeof moving !== 'boolean') throw new ViewError('BAD_INPUT', 'a pet needs an itemId and moving as true or false');
        const at = { x: finite(x, 'x'), z: finite(z, 'z'), yaw: finite(yaw, 'yaw'), moving };
        const was = pets?.get(itemId);
        return [itemId, { ...at, walked: was ? (was.walked + Math.hypot(x - was.x, z - was.z)) % ((Math.PI * 2) / STEPS) : 0 }];
      }));
    });
    const same = next?.size === pets?.size
      && [...(next ?? [])].every(([id, a]) => { const b = pets.get(id); return b && a.x === b.x && a.z === b.z && a.yaw === b.yaw && a.moving === b.moving; });
    pets = next;
    if (same || mode !== 'walk') return false;
    placePets();
    return true;
  }

  function setSelection(next) {
    selection = next == null ? null : reading('The selection', () => {
      const { roomId, itemId } = fieldsOf(next, 'setSelection');
      return { roomId: idOrNone(roomId, 'roomId'), itemId: idOrNone(itemId, 'itemId') };
    });
    place();
  }

  function preview(next) {
    if (next == null) {
      if (!dragged) return false;
      dragged = null;
    } else {
      dragged = reading('The preview', () => {
        const { roomId, itemId, x, z, ok } = fieldsOf(next, 'preview');
        if ((roomId == null) === (itemId == null)) throw new ViewError('BAD_INPUT', 'preview needs a roomId or an itemId');
        if (typeof ok !== 'boolean') throw new ViewError('BAD_INPUT', 'preview needs ok to be true or false');
        return { roomId: idOrNone(roomId, 'roomId'), itemId: idOrNone(itemId, 'itemId'), x: finite(x, 'x'), z: finite(z, 'z'), ok };
      });
    }
    place();
    return true;
  }

  function setWalker(walker) {
    const at = reading('The walker', () => {
      const { x, z, yaw, pitch } = fieldsOf(walker, 'setWalker');
      return { x: finite(x, 'x'), z: finite(z, 'z'), yaw: finite(yaw, 'yaw'), pitch: pitch == null ? 0 : finite(pitch, 'pitch') };
    });
    walkCamera.position.set(at.x, EYE, at.z);
    walkCamera.rotation.set(Math.min(Math.max(at.pitch, -1.5), 1.5), at.yaw, 0);
  }

  // A thing of height h standing on z0..z1 covers the ground from z0 - h * LEAN to z1 on the screen.
  const LEAN = COS / SIN;
  const SMALL = 0.5; // cells

  // All things under the finger, the best one first, and the one that was meant.
  function pickItems(x, z) {
    const slack = Math.min(14 / cam.scale, 0.45); // about half a fingertip, less than a step in the house
    // Where several things are under the finger, small things come first, which have no other place to
    // be touched, then other things that stand, then rugs. A finger just beside a thing that stands on
    // a rug still means that thing.
    const rank = (item, distance) => {
      const { w, d, flat: lies } = itemKind(item.kind);
      if (lies) return 0;
      return distance === 0 && Math.max(w, d) <= SMALL ? 2 : distance <= slack / 2 ? 1 : 0;
    };
    const hits = [];
    for (const item of items()) {
      const r = itemRect(house, item), h = itemKind(item.kind).h;
      const dx = Math.max(r.x0 - x, x - r.x1, 0), dz = Math.max(r.z0 - h * LEAN - z, z - r.z1, 0);
      const distance = Math.hypot(dx, dz);
      if (distance > slack) continue;
      const height = Math.min(h, (r.z1 - z) / LEAN); // where the view line meets the item; higher is in front
      hits.push({ item, distance, height, first: rank(item, distance) });
    }
    hits.sort((a, b) => b.first - a.first || a.distance - b.distance || b.height - a.height);
    // The chosen thing is meant before any other, but that does not change the order.
    const meant = hits.find(({ item }) => item.id === selection?.itemId) ?? hits[0];
    const touched = hits.some(({ distance }) => distance === 0);
    const stack = hits.filter((hit, i) => !touched || hit.distance === 0 || i === 0 || hit === meant);
    return { item: meant?.item, stack: stack.map(({ item }) => item.id) };
  }

  function pickRoom(x, z) {
    const within = (r, lean) => x >= r.x && x < r.x + r.w && z >= r.z - lean && z < r.z + r.d;
    return rooms().find((r) => within(r, 0)) ?? rooms().find((r) => within(r, BUILD_WALL_H * LEAN));
  }

  // An item hit also names the item's room and, in `stack`, everything else at that point. Without an
  // item there is no `stack`.
  function pick(px, py) {
    const at = toGround(cam, finite(px, 'x'), finite(py, 'y'));
    const { item, stack } = pickItems(at.x, at.z);
    if (item) return { itemId: item.id, roomId: item.roomId, stack, ...at };
    const room = pickRoom(at.x, at.z);
    return room ? { roomId: room.id, ...at } : at;
  }

  // Returns whether the size changed. A canvas without a size keeps the last one that worked.
  function setSize(width, height) {
    if (!(width > 0 && height > 0) || (width === cam.width && height === cam.height)) return false;
    cam.width = width;
    cam.height = height;
    if (untouched && find(rooms(), framedRoom)) frameRoom(framedRoom);
    else if (untouched) frameHouse();
    else clampCamera(cam, rooms());
    return true;
  }

  return {
    scene, prepare, setHouse, setMode, setTime, setPets, setSelection, preview, setWalker, pick, frameHouse, frameRoom, setSize,
    buildScale: () => cam.scale, // pixels per cell
    toScreen: (x, z) => toCanvas(cam, finite(x, 'x'), finite(z, 'z')),
    panBy(dx, dy) {
      finite(dx, 'dx');
      finite(dy, 'dy');
      untouched = false;
      pan(cam, rooms(), dx, dy);
    },
    zoomBy(factor, px, py) {
      if (!(finite(factor, 'factor') > 0)) throw new ViewError('BAD_INPUT', 'factor must be above 0');
      finite(px, 'x');
      finite(py, 'y');
      untouched = false;
      zoom(cam, rooms(), factor, px, py);
    },
  };
}
