// The sky over the archipelago: a gradient dome with a sun glow, matching fog, sun and sky light,
// and fair-weather cumulus built from low-poly puffs so they share the terrain's faceted style.
import * as THREE from '../vendor/three.module.min.js';
import { COLORS, WORLD } from './config.js';
import { createRandom } from './noise.js';

/** Direction toward the sun (afternoon, from the south-west). */
export const SUN_DIRECTION = new THREE.Vector3(-0.55, 0.52, 0.65).normalize();

const SKY_VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = normalize(position);
  vec4 world = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * world;
  gl_Position.z = gl_Position.w;
}`;

const SKY_FRAGMENT = /* glsl */ `
uniform vec3 topColour;
uniform vec3 horizonColour;
uniform vec3 sunColour;
uniform vec3 sunDirection;
varying vec3 vDirection;
void main() {
  float height = max(vDirection.y, 0.0);
  vec3 colour = mix(horizonColour, topColour, pow(height, 0.55));
  float sunAmount = max(dot(normalize(vDirection), sunDirection), 0.0);
  colour += sunColour * (pow(sunAmount, 900.0) * 1.6 + pow(sunAmount, 12.0) * 0.28);
  if (vDirection.y < 0.0) colour = horizonColour;
  gl_FragColor = vec4(colour, 1.0);
}`;

/**
 * Times of day. Each mission flies under one of them, so the archipelago reads differently from
 * sortie to sortie while keeping one painted style: sun height and bearing (degrees), sky,
 * horizon and fog colours, and the strength and tint of sun and sky light.
 */
export const SKIES = {
  noon: { name: 'Clear noon', elevation: 50, bearing: 220, top: 0x2f6fb4, horizon: 0xbfd9ea, sun: 0xfff1cf, sunLight: 0xfff0d6, sunStrength: 2.1, sky: 0xcfe6ff, ground: 0x5a6b3a, ambient: 1.15, fogFar: 11000 },
  golden: { name: 'Golden hour', elevation: 13, bearing: 250, top: 0x2a5b9c, horizon: 0xf2c591, sun: 0xffc27a, sunLight: 0xffc98a, sunStrength: 2.6, sky: 0xbcd4ec, ground: 0x6b5a3a, ambient: 0.95, fogFar: 10000 },
  sunset: { name: 'Sunset', elevation: 5, bearing: 262, top: 0x3a3f7a, horizon: 0xf59a6a, sun: 0xff9850, sunLight: 0xff9d63, sunStrength: 2.3, sky: 0x9fa8d8, ground: 0x5a4636, ambient: 0.85, fogFar: 9000 },
  morning: { name: 'Morning haze', elevation: 18, bearing: 95, top: 0x4f86c2, horizon: 0xdbe6ea, sun: 0xfff4dc, sunLight: 0xfff2dc, sunStrength: 2.0, sky: 0xd8ecff, ground: 0x5a6b3a, ambient: 1.15, fogFar: 8000 },
  storm: { name: 'Storm dusk', elevation: 9, bearing: 240, top: 0x3a4452, horizon: 0x8f98a2, sun: 0xd9c7a8, sunLight: 0xc9c2b8, sunStrength: 1.2, sky: 0x9aa6b4, ground: 0x3d4434, ambient: 1.0, fogFar: 6500 },
};

/** Add the sky dome, fog and lights to the scene; returns the parts the game moves each frame. */
export function createSky(scene) {
  scene.background = new THREE.Color(COLORS.skyHorizon);
  scene.fog = new THREE.Fog(COLORS.skyHorizon, WORLD.fogNear, WORLD.fogFar);

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(30000, 32, 16),
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColour: { value: new THREE.Color(COLORS.skyTop) },
        horizonColour: { value: new THREE.Color(COLORS.skyHorizon) },
        sunColour: { value: new THREE.Color(COLORS.sun) },
        sunDirection: { value: SUN_DIRECTION },
      },
    }),
  );
  dome.name = 'sky';
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  scene.add(dome);

  const hemisphere = new THREE.HemisphereLight(0xcfe6ff, 0x5a6b3a, 1.15);
  scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xfff0d6, 2.1);
  sun.position.copy(SUN_DIRECTION).multiplyScalar(1000);
  scene.add(sun);
  scene.add(sun.target);

  const uniforms = dome.material.uniforms;
  return {
    dome,
    sun,
    current: 'noon',
    /** Switch the whole sky, light and fog to one of SKIES. */
    setTime(key, sea) {
      const preset = SKIES[key] ?? SKIES.noon;
      this.current = key in SKIES ? key : 'noon';
      const elevation = (preset.elevation * Math.PI) / 180;
      const bearing = (preset.bearing * Math.PI) / 180;
      SUN_DIRECTION.set(Math.sin(bearing) * Math.cos(elevation), Math.sin(elevation), -Math.cos(bearing) * Math.cos(elevation)).normalize();
      uniforms.topColour.value.set(preset.top);
      uniforms.horizonColour.value.set(preset.horizon);
      uniforms.sunColour.value.set(preset.sun);
      scene.background.set(preset.horizon);
      scene.fog.color.set(preset.horizon);
      scene.fog.far = preset.fogFar;
      scene.fog.near = preset.fogFar * 0.22;
      sun.color.set(preset.sunLight);
      sun.intensity = preset.sunStrength;
      sun.position.copy(SUN_DIRECTION).multiplyScalar(1000);
      hemisphere.color.set(preset.sky);
      hemisphere.groundColor.set(preset.ground);
      hemisphere.intensity = preset.ambient;
      if (sea) sea.material.color.set(COLORS.water).lerp(new THREE.Color(preset.horizon), 0.18);
    },
  };
}

/** Scatter cumulus clouds: each a cluster of faceted puffs, drawn as one instanced mesh. */
export function createClouds(scene, seed) {
  const random = createRandom(seed * 7 + 3);
  const puffs = [];
  for (let cloud = 0; cloud < 70; cloud += 1) {
    const cx = (random() - 0.5) * WORLD.size * 1.4;
    const cz = (random() - 0.5) * WORLD.size * 1.4;
    const base = 1000 + random() * 500;
    const scale = 90 + random() * 140;
    const count = 5 + Math.floor(random() * 6);
    for (let puff = 0; puff < count; puff += 1) {
      const spread = (puff / count - 0.5) * 2;
      puffs.push({
        x: cx + spread * scale * 2.2 + (random() - 0.5) * scale,
        y: base + random() * scale * 0.5 + (1 - Math.abs(spread)) * scale * 0.6,
        z: cz + (random() - 0.5) * scale * 1.4,
        size: scale * (0.6 + random() * 0.7) * (1.2 - Math.abs(spread) * 0.5),
      });
    }
  }
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x8796a8, flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, puffs.length);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const position = new THREE.Vector3();
  puffs.forEach((puff, index) => {
    position.set(puff.x, puff.y, puff.z);
    scale.set(puff.size, puff.size * 0.62, puff.size);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * Math.PI);
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.name = 'clouds';
  scene.add(mesh);
  return mesh;
}
