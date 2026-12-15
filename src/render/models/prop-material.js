// @ts-check
// One diffuse material for all scenery. Colour, glow and wind come from vertices.
import { MeshLambertMaterial } from 'three';

/** @param {{value:number}} time */
export function createPropMaterial(time) {
  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (/** @type {any} */ shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 aColor;
attribute vec4 aSurface;
uniform float uTime;
varying vec3 vPaint;
varying float vGlow;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vPaint = aColor;
vGlow = aSurface.z;
#ifdef USE_INSTANCING
if (aSurface.w > 0.5) {
  vec2 seed = instanceMatrix[3].xz * 0.13;
  float gust = sin(uTime * 1.4 + seed.x + seed.y) + 0.5 * sin(uTime * 3.1 + seed.x * 2.0 + position.y);
  float lift = max(position.y, 0.0);
  transformed.xz += vec2(0.8, 0.5) * gust * lift * (aSurface.w > 1.5 ? 0.05 : 0.014);
}
#endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaint;\nvarying float vGlow;')
      .replace(
        '#include <color_fragment>',
        'diffuseColor.rgb *= vPaint;\n#include <color_fragment>'
      )
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += vPaint * 0.8 * step(0.5, vGlow);'
      );
  };
  return material;
}
