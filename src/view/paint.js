// The paint for rooms and furniture: the colours of the corners under the light of the scene.
// three.js works the light out for every pixel. Here that happens at the corners only, and each
// pixel takes the mix of the corners around it, which on flat faces gives the same picture.
import { MeshLambertMaterial, ShaderLib } from '../../vendor/three/three.module.js';

// For the two lights in scene.js, the sky and the sun.
const LIGHT = `
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vec3 facing = normalize( transformedNormal );
  float toSun = max( dot( facing, directionalLights[ 0 ].direction ), 0.0 );
  vColor.rgb *= ( getHemisphereLightIrradiance( hemisphereLights[ 0 ], facing ) + toSun * directionalLights[ 0 ].color ) * RECIPROCAL_PI;
`;

// The shaders of a material without light, which then gets the light in its corner colours.
function lightAtCorners(shader) {
  shader.vertexShader = ShaderLib.basic.vertexShader
    .replace('#include <common>', '#include <common>\n#include <lights_pars_begin>')
    .replace('#include <color_vertex>', `#include <color_vertex>\n${LIGHT}`);
  shader.fragmentShader = ShaderLib.basic.fragmentShader;
}

// A Lambert material, because three.js hands the lights only to materials that ask for them.
export function createPaint(options) {
  const material = new MeshLambertMaterial({ vertexColors: true, ...options });
  material.onBeforeCompile = lightAtCorners;
  return material;
}
