// @ts-check
// Sky dome and the reflection environment rendered from it.
import {
  BackSide,
  Color,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';

const SKY_RADIUS = 1200;

/** Sunny late afternoon. */
export const SKY = {
  horizon: new Color(0xffe3b8),
  middle: new Color(0x9fd3f2),
  zenith: new Color(0x2f7fd6),
  ground: new Color(0xe3dcc4),
  haze: new Color(0xd9e6e2),
};

/** Unit vector towards the sun. @param {number} azimuthDeg clockwise from north (-Z) @param {number} elevationDeg */
export function sunDirection(azimuthDeg, elevationDeg) {
  const a = (azimuthDeg * Math.PI) / 180;
  const e = (elevationDeg * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** @param {any} sun direction */
export function createSky(sun) {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      uSun: { value: sun },
      uHorizon: { value: SKY.horizon },
      uMiddle: { value: SKY.middle },
      uZenith: { value: SKY.zenith },
      uGround: { value: SKY.ground },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun, uHorizon, uMiddle, uZenith, uGround;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 color = mix(uHorizon, uMiddle, smoothstep(0.0, 0.2, d.y));
        color = mix(color, uZenith, smoothstep(0.14, 0.62, d.y));
        color = mix(color, uGround, smoothstep(0.0, -0.06, d.y));
        float s = max(dot(d, uSun), 0.0);
        color += vec3(1.0, 0.62, 0.3) * (0.35 * pow(s, 12.0) + 0.9 * pow(s, 220.0));
        color += vec3(1.0, 0.85, 0.6) * 6.0 * smoothstep(0.9993, 0.9997, s);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(SKY_RADIUS, 32, 20), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

/**
 * Prefiltered reflections: the sky plus long soft boxes that draw highlights along the bodywork.
 * Render-target contents are lost with the GL context, so call again after a restore.
 * @param {any} renderer three renderer @param {any} sun
 */
export function createEnvironment(renderer, sun) {
  const scene = new Scene();
  const sky = createSky(sun);
  sky.scale.setScalar(50 / SKY_RADIUS);
  sky.material.uniforms.uGround.value = new Color(0x5f7340); // meadow seen from below
  scene.add(sky);
  const panel = (
    /** @type {number[]} */ at,
    /** @type {number} */ w,
    /** @type {number} */ h,
    /** @type {number} */ power,
    /** @type {number} */ hex
  ) => {
    const material = new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(power) });
    const mesh = new Mesh(new PlaneGeometry(w, h), material);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel([0, 20, 0.01], 5, 34, 3.2, 0xfff1e0);
  panel([-18, 9, 0], 26, 2.5, 2.2, 0xbfd0ff);
  panel([18, 9, 0], 26, 2.5, 2.2, 0xffc890);
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.03);
  generator.dispose();
  scene.traverse((/** @type {any} */ o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return target;
}
