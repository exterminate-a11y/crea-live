import test from 'node:test';
import assert from 'node:assert/strict';
import { Color } from '../../vendor/three/three.module.js';
import { PAINTS, PATTERNS } from '../../src/model/catalog.js';
import { patternStyle, patternTexture } from '../../src/view/patterns.js';

const levels = patternTexture().mipmaps;
const brightness = ({ width, height, data }, [u, v]) => data[(Math.floor(v * height) * width + Math.floor(u * width)) * 4] / 255;
const shaped = PATTERNS.map((p) => p.id).filter((id) => id !== 'plain');

// One repeat of a pattern as a list of brightness values.
function sample(style, level, n = 48) {
  const out = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out.push(brightness(levels[level], style.uv((x + 0.5) / n, (y + 0.5) / n)));
  return out;
}

test('every pattern of the catalogue has its own picture, and plain is untouched paint', () => {
  const pictures = PATTERNS.map((p) => sample(patternStyle(p.id, '#ffffff'), 0).map((v) => (v < 0.85 ? 1 : 0)).join(''));
  assert.equal(new Set(pictures).size, PATTERNS.length);
  const plain = patternStyle('plain', '#3d3d66');
  assert.equal(plain.gain, 1);
  for (const level of levels.keys()) assert.equal(brightness(levels[level], plain.uv()), 1);
  for (const bad of ['', 'zigzag', null, undefined, 0]) assert.throws(() => patternStyle(bad, '#ffffff'), { code: 'BAD_INPUT' });
});

test('every pattern shows on every paint: the paint itself plus a clearly different tone', () => {
  const light = (linear) => (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055);
  for (const { id, color } of PAINTS) for (const name of shaped) {
    const style = patternStyle(name, color), values = sample(style, 0), { r, g, b } = new Color(color);
    const tones = [Math.min(...values), Math.max(...values)].map((v) => v * style.gain);
    assert.ok(tones.some((v) => Math.abs(v - 1) < 0.01), `${id} ${name} keeps the paint`);
    const [dark, bright] = tones.map((v) => light(v * (r * 0.2126 + g * 0.7152 + b * 0.0722)));
    assert.ok(bright - dark > 0.06, `${id} ${name}: ${dark} and ${bright}`);
    assert.ok(Math.max(r, g, b) * tones[1] <= 1.001, `${id} ${name} is not washed out`);
    const part = values.filter((v) => v < (Math.min(...values) + Math.max(...values)) / 2).length / values.length;
    assert.ok(part > 0.12 && part < 0.88, `${id} ${name} covers ${part}`);
  }
});

test('repeats join without a seam, in every size of the texture', () => {
  for (const name of shaped) for (const paint of ['#ffffff', '#3d3d66']) {
    const { uv } = patternStyle(name, paint);
    for (const [k, level] of levels.entries()) {
      const pixel = 2 ** k / 192; // in repeats
      for (let i = 0; i < 24; i++) {
        const along = (i + 0.5) / 24;
        // Just outside one edge is the same as just inside the opposite one.
        for (const [a, b] of [[[-pixel / 2, along], [1 - pixel / 2, along]], [[1 + pixel / 2, along], [pixel / 2, along]], [[along, -pixel / 2], [along, 1 - pixel / 2]], [[along, 1 + pixel / 2], [along, pixel / 2]]]) {
          assert.ok(Math.abs(brightness(level, uv(...a)) - brightness(level, uv(...b))) < 0.02, `${name} size ${k}`);
        }
      }
    }
  }
});

test('seen from far away a pattern keeps its average tone', () => {
  const mean = (list) => list.reduce((a, b) => a + b) / list.length;
  for (const name of shaped) {
    const style = patternStyle(name, '#ffffff');
    const first = mean(sample(style, 0));
    for (const level of levels.keys()) assert.ok(Math.abs(mean(sample(style, level)) - first) < 0.02, `${name} size ${level}`);
  }
});
