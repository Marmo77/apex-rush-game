// @ts-check
// Sea and pond: one plane with shallow colours, shore foam and sun glitter from a height map.
import { CircleGeometry, Mesh, ShaderMaterial, Vector2 } from 'three';

const RADIUS = 1900;

const VERTEX = /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`;
const FRAGMENT = /* glsl */ `
      uniform sampler2D uDepth;
      uniform vec2 uOrigin, uSize, uRange;
      uniform vec3 uSun, uHorizon, uZenith;
      uniform float uTime;
      varying vec3 vWorld;
      vec2 wave(vec2 p, vec2 dir, float k, float speed) {
        return dir * cos(dot(p, dir) * k + uTime * speed);
      }
      void main() {
        vec2 p = vWorld.xz;
        vec3 toEye = cameraPosition - vWorld;
        float distance = length(toEye);
        toEye /= distance;
        vec2 bend = p + 1.6 * sin(p.yx * 0.11 + uTime * 0.3);
        vec2 slope = wave(bend, vec2(0.8, 0.6), 0.55, 1.1) * 0.5
          + wave(bend, vec2(-0.45, 0.89), 0.9, 1.5) * 0.35
          + wave(bend, vec2(0.98, -0.2), 1.9, 2.3) * 0.2
          + wave(bend, vec2(0.2, 0.98), 3.4, 3.1) * 0.12;
        slope *= 0.16 / (1.0 + distance * 0.012);
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

        vec2 uv = (p - uOrigin) / uSize;
        float inside = step(0.0, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
        float depth = mix(-uRange.x, -mix(uRange.x, uRange.y, texture2D(uDepth, uv).r), inside);
        vec3 deep = vec3(0.012, 0.13, 0.22);
        vec3 shallow = vec3(0.06, 0.46, 0.45);
        vec3 body = mix(shallow, deep, smoothstep(0.2, 3.8, depth));

        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, toEye), 0.0), 5.0);
        vec3 r = reflect(-toEye, n);
        vec3 sky = mix(uHorizon, uZenith, smoothstep(0.02, 0.55, r.y));
        vec3 color = mix(body, sky, fresnel * 0.85);
        color += vec3(1.0, 0.86, 0.6) * 2.2 * pow(max(dot(r, uSun), 0.0), 420.0);

        float swell = 0.28 * sin(uTime * 0.9 + p.x * 0.05 + p.y * 0.04);
        float wobble = 0.16 * sin(p.x * 0.9 + uTime) * sin(p.y * 0.8 - uTime * 0.7);
        float line = depth + swell + wobble;
        float foam = 1.0 - smoothstep(0.1, 0.42, line);
        foam = max(foam, 0.55 * smoothstep(0.14, 0.0, abs(line - 0.95)));
        color = mix(color, vec3(0.93, 0.97, 0.95), foam * 0.85);
        color = mix(color, uHorizon, smoothstep(350.0, 1500.0, distance) * 0.75);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`;

/**
 * @param {ReturnType<import('./island.js').Island['createDepthMap']>} map
 * @param {{x:number, z:number}} centre @param {number} level @param {any} sun direction @param {any} sky palette
 * @param {{value:number}} time
 */
export function createWater(map, centre, level, sun, sky, time) {
  const material = new ShaderMaterial({
    uniforms: {
      uDepth: { value: map.texture },
      uOrigin: { value: new Vector2(...map.origin) },
      uSize: { value: new Vector2(...map.size) },
      uRange: { value: new Vector2(map.floor - level, map.top - level) },
      uSun: { value: sun },
      uHorizon: { value: sky.horizon },
      uZenith: { value: sky.zenith },
      uTime: time,
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
  const mesh = new Mesh(new CircleGeometry(RADIUS, 48).rotateX(-Math.PI / 2), material);
  mesh.position.set(centre.x, level, centre.z);
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  return mesh;
}
