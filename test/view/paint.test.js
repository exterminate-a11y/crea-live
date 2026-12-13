import test from 'node:test';
import assert from 'node:assert/strict';
import { ShaderChunk, ShaderLib } from '../../vendor/three/three.module.js';
import { PATTERNS } from '../../src/model/catalog.js';
import { paintRoom } from '../../src/model/house.js';
import { createPaint } from '../../src/view/paint.js';
import { createHouseScene } from '../../src/view/scene.js';
import { bigHouse, triangles, visibleMeshes } from './helpers.js';

const house = bigHouse(3, 6);
function open(h = house, mode = 'build') {
  const view = createHouseScene();
  view.setSize(375, 667);
  view.setHouse(h);
  view.setMode(mode);
  return view;
}
const roomMesh = (view, id) => visibleMeshes(view.scene).find((m) => m.name === `room ${id}`);
const whole = (source) => source.replace(/#include <(\w+)>/g, (_, name) => whole(ShaderChunk[name]));

test('rooms and furniture work out their light at the corners, not for every pixel', () => {
  let h = house;
  h = paintRoom(h, h.rooms[0].id, { wallPattern: 'stars' });
  const seen = visibleMeshes(open(h).scene).filter((m) => /^(room|item) /.test(m.name));
  assert.ok(seen.length > 3 && new Set(seen.map((m) => m.material)).size === 3);
  for (const { material } of seen) {
    assert.ok(material.isMeshLambertMaterial, 'three.js gives it the lights');
    const shader = { vertexShader: ShaderLib.lambert.vertexShader, fragmentShader: ShaderLib.lambert.fragmentShader };
    material.onBeforeCompile(shader);
    const corner = whole(shader.vertexShader);
    for (const light of ['hemisphereLights', 'directionalLights']) {
      const used = (source) => whole(source).split('void main()')[1].includes(`${light}[`);
      assert.ok(used(ShaderLib.lambert.fragmentShader), `${light}: three.js reads it for every pixel`);
      assert.ok(used(shader.vertexShader) && !used(shader.fragmentShader), light);
    }
    // The colour is there before it is lit, and nothing sets it afterwards.
    const main = corner.slice(corner.indexOf('void main()'));
    assert.ok(main.lastIndexOf('instanceColor') < main.indexOf('toSun') && main.indexOf('vColor = ') < main.indexOf('vColor.rgb *= ( getHemi'));
  }
});

// Runs the lines that light a corner as plain numbers: a facing is the cosine of its angle to the sun.
function brightness(facing, { sky, sun }) {
  const shader = {};
  createPaint().onBeforeCompile(shader);
  const [lines] = shader.vertexShader.match(/vec3 facing = [\s\S]*?vColor\.rgb \*= [^;]*;/);
  const run = new Function('transformedNormal', 'hemisphereLights', 'directionalLights', `
    const normalize = (v) => v, dot = (a, b) => a * b, { max } = Math, RECIPROCAL_PI = 1 / Math.PI, vColor = { rgb: 1 };
    const getHemisphereLightIrradiance = (light) => light;
    ${lines.replace(/\b(vec3|float) /g, 'const ')}
    return vColor.rgb;`);
  return run(facing, [sky], [{ direction: 1, color: sun }]) * Math.PI;
}

test('a corner gets the light of the sky, and that of the sun by how much it faces it', () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} and ${b}`);
  close(brightness(1, { sky: 2, sun: 3 }), 5);
  close(brightness(0.5, { sky: 2, sun: 3 }), 3.5);
  close(brightness(-0.5, { sky: 2, sun: 3 }), 2);
  close(brightness(1, { sky: 0, sun: 3 }), 3);
});

test('the scene has the two lights the paint knows about', () => {
  const lights = open().scene.children.filter((o) => o.isLight);
  assert.deepEqual(lights.map((l) => l.type).sort(), ['DirectionalLight', 'HemisphereLight']);
});

test('only rooms with a pattern read a texture, also after painting back and forth', () => {
  const view = open(), { id } = house.rooms[0];
  assert.equal(roomMesh(view, id).material.map, null);
  for (const { id: pattern } of PATTERNS) for (const part of ['wallPattern', 'floorPattern']) {
    view.setHouse(paintRoom(house, id, { [part]: pattern }));
    assert.equal(!!roomMesh(view, id).material.map, pattern !== 'plain', `${part} ${pattern}`);
    assert.equal(roomMesh(view, house.rooms[1].id).material.map, null);
    view.setHouse(house);
    assert.equal(roomMesh(view, id).material.map, null);
  }
});

test('plain walls are cut into far fewer pieces than patterned ones, but only by day', () => {
  const { id } = house.rooms[0], patterned = paintRoom(house, id, { wallPattern: 'dots' });
  const count = (h, time = 'day') => {
    const view = open(h, 'walk');
    view.setTime(time);
    return triangles([roomMesh(view, id)]);
  };
  assert.ok(count(house) < count(patterned) * 0.6, `${count(house)} and ${count(patterned)}`);
  assert.equal(count(house, 'night'), count(patterned, 'night'), 'lamps need the pieces');
});
