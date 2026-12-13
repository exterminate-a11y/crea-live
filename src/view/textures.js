// Small textures made in code, so nothing is downloaded and no 2D canvas is needed.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from '../../vendor/three/three.module.js';

const SIZE = 64;

function make(texel) {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data.set(texel(x, y), (y * SIZE + x) * 4);
  const texture = new DataTexture(data, SIZE, SIZE);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// One grid cell of grass. Mipmaps fade the lines out when zoomed far away.
export function gridTexture() {
  const texture = make((x, y) => {
    const edge = Math.min(x, y, SIZE - 1 - x, SIZE - 1 - y);
    return edge < 2 ? [190, 232, 160, 255] : [166, 219, 136, 255];
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

// A soft rounded patch: solid in the middle, clear at the rim.
export function blobTexture() {
  const fade = (i) => {
    const t = Math.min(1, (1 - Math.abs((i + 0.5) / (SIZE / 2) - 1)) / 0.45);
    return t * t * (3 - 2 * t);
  };
  return make((x, y) => [255, 255, 255, Math.round(255 * fade(x) * fade(y))]);
}
