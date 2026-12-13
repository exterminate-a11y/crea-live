// Joins the furniture models of all groups. Sizes come from the catalogue's w, d, h, so a model
// keeps matching its collision box. Backs are at -z, fronts at +z.
import { Group, Mesh, MeshLambertMaterial } from '../../vendor/three/three.module.js';
import { itemKind } from '../model/catalog.js';
import { ViewError } from './errors.js';
import * as cook from './furniture/cook.js';
import * as fun from './furniture/fun.js';
import * as live from './furniture/live.js';
import { withShapes } from './furniture/shapes.js';
import * as sleep from './furniture/sleep.js';
import * as wash from './furniture/wash.js';
import { createMesher } from './mesh.js';

export const paintedMaterial = new MeshLambertMaterial({ vertexColors: true });

const FURNITURE = [sleep, live, cook, wash, fun];
const MODELS = Object.assign({}, ...FURNITURE.map((file) => file.MODELS));
const GLOW = Object.assign({}, ...FURNITURE.map((file) => file.GLOW));

const geometries = new Map();

// One geometry per kind, made on first use and kept for the life of the page. Do not dispose it.
export function itemGeometry(kind) {
  if (!geometries.has(kind)) {
    const { w, d, h } = itemKind(kind);
    if (!Object.hasOwn(MODELS, kind)) throw new ViewError('NO_MODEL', `No 3D model for "${kind}"`);
    const mesher = withShapes(createMesher());
    MODELS[kind](mesher, w, d, h);
    geometries.set(kind, mesher.build());
  }
  return geometries.get(kind);
}

// Centred on the footprint, standing on y = 0. Geometry and material are shared between calls.
export function buildItem(kind) {
  const group = new Group();
  group.name = kind;
  group.add(new Mesh(itemGeometry(kind), paintedMaterial));
  return group;
}

// Where a lamp, screen or fire shines from in the model's own coordinates, and the colour of its
// light: { x, y, z, color }. null for kinds that do not glow.
export function itemGlow(kind) {
  itemKind(kind); // an unknown kind is an error here too
  return Object.hasOwn(GLOW, kind) ? GLOW[kind] : null;
}
