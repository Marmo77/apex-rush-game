// @ts-check
// The race scene: sky, light, island, course objects, karts.
import { DirectionalLight, Fog, HemisphereLight, Scene, Vector3 } from 'three';
import { CourseView } from './environment/course-view.js';
import { createGroundMaterial, createRoad } from './environment/ground.js';
import { Island } from './environment/island.js';
import { createScatter } from './environment/scatter.js';
import { createEnvironment, createSky, SKY, sunDirection } from './environment/sky.js';
import { ShowView } from './environment/show-view.js';
import { SkyLife } from './environment/sky-life.js';
import { createWater } from './environment/water.js';
import { Weather } from './environment/weather.js';
import { FxDirector } from './fx/fx-director.js';
import { KartFleet } from './models/kart-fleet.js';
import { createPropMaterial } from './models/prop-material.js';

const SHADOW_RANGE = 34; // m around a point ahead of the player
const SHADOW_AHEAD = 16; // m
const SHADOW_MAP = 1536;
const SUN_DISTANCE = 90;

export class GameScene {
  /**
   * @param {import('../sim/track/spec-compiler.js').Track} track
   * @param {{sunDirDeg:{azimuth:number, elevation:number}, waterLevel:number}} look
   * @param {any} renderer three renderer
   */
  constructor(track, look, renderer) {
    this.scene = new Scene();
    this.scene.fog = new Fog(SKY.haze, 220, 1500);
    this.renderer = renderer;
    this.time = { value: 0 };
    this.sunDir = sunDirection(look.sunDirDeg.azimuth, look.sunDirDeg.elevation);
    this.sky = createSky(this.sunDir);
    this.sun = this.createSun();
    this.fleet = new KartFleet();
    this.buildWorld(track, look.waterLevel);
    const fill = new HemisphereLight(0xcfe4ff, 0x8a8a4e, 1.15);
    this.fx = new FxDirector();
    this.scene.add(this.sun, this.sun.target, fill, this.fleet.group, this.fx.mesh);
    this.scene.environmentIntensity = 0.8;
    this.weather = new Weather(this.scene, this.sun, fill, this.sunDir, this.centre);
    /** @type {any} */
    this.environment = null;
    this.refreshEnvironment();
    // Axes of the shadow map, for moving it in whole texels.
    this.shadowX = new Vector3().crossVectors(new Vector3(0, 1, 0), this.sunDir).normalize();
    this.shadowY = new Vector3().crossVectors(this.sunDir, this.shadowX);
  }

  /** @param {import('../sim/track/spec-compiler.js').Track} track @param {number} waterLevel */
  buildWorld(track, waterLevel) {
    const island = new Island(track, waterLevel);
    const ground = createGroundMaterial(waterLevel, track.startLineS, SKY);
    const props = createPropMaterial(this.time);
    const { group, scatter } = createScatter(track, island, props);
    this.course = new CourseView(track, scatter, props);
    this.scatter = scatter;
    /** @type {{x:number, z:number}} */
    this.centre = island.pond;
    this.show = new ShowView(track, props, this.time);
    this.life = new SkyLife(island.pond, props, this.time);
    this.scene.add(this.show.group, this.life.group);
    const water = createWater(
      island.createDepthMap(),
      island.pond,
      waterLevel,
      this.sunDir,
      SKY,
      this.time
    );
    const surfaces = [createRoad(track, ground), island.createTerrain(ground), water, this.sky];
    // Near to far, after all props: hidden ground and sky pixels are never shaded.
    surfaces.forEach((mesh, i) => (mesh.renderOrder = i + 1));
    this.scene.add(...surfaces);
    this.scene.add(group, this.course.group);
  }

  /** Builds (or rebuilds after a lost GL context) the reflections. */
  refreshEnvironment() {
    this.environment?.dispose();
    this.environment = createEnvironment(this.renderer, this.sunDir);
    this.scene.environment = this.environment.texture;
  }

  createSun() {
    const sun = new DirectionalLight(0xffe9c4, 3.3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = 2;
    Object.assign(sun.shadow.camera, {
      left: -SHADOW_RANGE,
      right: SHADOW_RANGE,
      top: SHADOW_RANGE,
      bottom: -SHADOW_RANGE,
      near: 1,
      far: SUN_DISTANCE * 2,
    });
    return sun;
  }

  /** Moves the shadow box ahead of the player in whole texels, otherwise edges would crawl. @hot @param {any} k @param {any} camera */
  followSun(k, camera) {
    const { target } = this.sun;
    const e = camera.matrixWorld.elements;
    const flat = 1 / (Math.sqrt(e[8] * e[8] + e[10] * e[10]) + 1e-6);
    target.position.set(k.x - e[8] * flat * SHADOW_AHEAD, k.y, k.z - e[10] * flat * SHADOW_AHEAD);
    const texel = (2 * SHADOW_RANGE) / SHADOW_MAP;
    const x = target.position.dot(this.shadowX);
    const y = target.position.dot(this.shadowY);
    target.position.addScaledVector(this.shadowX, Math.round(x / texel) * texel - x);
    target.position.addScaledVector(this.shadowY, Math.round(y / texel) * texel - y);
    this.sun.position.copy(this.sunDir).multiplyScalar(SUN_DISTANCE).add(target.position);
  }

  /** @hot @param {import('../sim/snapshot.js').Snapshot} snapshot @param {number} dt @param {any} camera */
  update(snapshot, dt, camera) {
    this.time.value = (this.time.value + dt) % 3600;
    this.followSun(snapshot.karts[snapshot.playerIdx], camera);
    this.sky.position.copy(camera.position);
    this.scatter?.updateDetail(camera.position);
    this.course?.update(snapshot, dt, camera);
    this.show?.update(snapshot, dt);
    this.life?.update();
    this.weather?.update(snapshot.show.storm, dt);
    this.fleet.update(snapshot, dt, camera);
    this.fx?.update(snapshot, dt, camera, this.fleet.drivers, this.weather?.light ?? 1);
  }
}
