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

  return { dome, sun };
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
