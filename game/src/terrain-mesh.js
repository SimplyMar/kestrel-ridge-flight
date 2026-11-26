// Turns the height field into what you see: a flat-shaded low-poly landscape coloured by height,
// slope and land use (turquoise shallows, beaches, farm patchwork, forest, rock and snow), plus a
// translucent sea that lets the shallows glow through.
import * as THREE from '../vendor/three.module.min.js';
import { COLORS, WORLD } from './config.js';
import { fractalNoise, smoothstep, valueNoise } from './noise.js';

const palette = {
  deep: new THREE.Color(0x174f6e),
  shallow: new THREE.Color(0x46c2b4),
  sand: new THREE.Color(0xe6d59c),
  grass: new THREE.Color(0x76b04d),
  meadow: new THREE.Color(0x93c45a),
  wheat: new THREE.Color(0xd1c46e),
  field: new THREE.Color(0x5f9e3f),
  forest: new THREE.Color(0x3a7336),
  alpine: new THREE.Color(0x7d9a5b),
  rock: new THREE.Color(0x8b8377),
  darkRock: new THREE.Color(0x6a645c),
  snow: new THREE.Color(0xf3f6fa),
  airfield: new THREE.Color(0x8ccc5c),
};

const mix = new THREE.Color();

/** Colour of one ground triangle from its mean height, its steepness and where it is. */
function groundColour(target, x, z, height, steepness, seed, nearAirfield) {
  if (height < -1.5) {
    return target.copy(palette.shallow).lerp(palette.deep, smoothstep(-2, -45, height));
  }
  if (height < 5 && steepness < 0.5) return target.copy(palette.sand).lerp(palette.shallow, smoothstep(2, -1.5, height) * 0.6);
  const variation = fractalNoise(x / 400, z / 400, seed + 71, 3);
  if (nearAirfield) return target.copy(palette.airfield).offsetHSL(0, 0, variation * 0.03);

  let colour;
  if (height < 70 && steepness < 0.12) {
    // Lowland farm patchwork: each 180 m plot picks a crop.
    const plot = valueNoise(Math.floor(x / 180) + 0.5, Math.floor(z / 180) + 0.5, seed + 5);
    colour = plot > 0.45 ? palette.wheat : plot > -0.1 ? palette.meadow : plot > -0.55 ? palette.grass : palette.field;
    target.copy(colour);
  } else if (height < 380) {
    target.copy(palette.grass).lerp(palette.forest, smoothstep(30, 160, height) * (0.6 + variation * 0.4));
  } else {
    target.copy(palette.forest).lerp(palette.alpine, smoothstep(380, 520, height));
  }
  const rockiness = Math.max(smoothstep(0.75, 1.15, steepness), smoothstep(520, 680, height) * 0.75);
  if (rockiness > 0) target.lerp(mix.copy(palette.rock).lerp(palette.darkRock, Math.max(0, variation)), rockiness);
  const snow = smoothstep(640, 740, height + variation * 40) * (1 - smoothstep(0.9, 1.3, steepness));
  if (snow > 0) target.lerp(palette.snow, snow);
  // A little per-facet jitter so neighbouring faces catch the light differently.
  const jitter = valueNoise(x / 37, z / 41, seed + 7) * 0.035;
  return target.offsetHSL(jitter * 0.3, 0, variation * 0.05 + jitter);
}

/** Build the landscape mesh: one non-indexed triangle list so every face shades flat. */
export function createTerrainMesh(field, airfields) {
  const { grid, cell, half, stride, heights } = field;
  const triangles = grid * grid * 2;
  const positions = new Float32Array(triangles * 9);
  const colours = new Float32Array(triangles * 9);
  const colour = new THREE.Color();
  let offset = 0;

  const isNearAirfield = (x, z) => airfields.some((a) => Math.hypot(x - a.x, z - a.z) < a.length / 2 + 140 && Math.abs(field.heightAt(x, z) - a.elevation) < 0.6);

  const pushTriangle = (ax, az, ah, bx, bz, bh, cx, cz, ch) => {
    const mx = (ax + bx + cx) / 3;
    const mz = (az + bz + cz) / 3;
    const mh = (ah + bh + ch) / 3;
    const steepness = (Math.max(ah, bh, ch) - Math.min(ah, bh, ch)) / cell;
    groundColour(colour, mx, mz, mh, steepness, field.seed, mh > 0 && isNearAirfield(mx, mz));
    const vertices = [ax, ah, az, bx, bh, bz, cx, ch, cz];
    for (let index = 0; index < 9; index += 1) positions[offset + index] = vertices[index];
    for (let vertex = 0; vertex < 3; vertex += 1) {
      colours[offset + vertex * 3] = colour.r;
      colours[offset + vertex * 3 + 1] = colour.g;
      colours[offset + vertex * 3 + 2] = colour.b;
    }
    offset += 9;
  };

  for (let iz = 0; iz < grid; iz += 1) {
    for (let ix = 0; ix < grid; ix += 1) {
      const x0 = -half + ix * cell;
      const z0 = -half + iz * cell;
      const x1 = x0 + cell;
      const z1 = z0 + cell;
      const h00 = heights[iz * stride + ix];
      const h10 = heights[iz * stride + ix + 1];
      const h01 = heights[(iz + 1) * stride + ix];
      const h11 = heights[(iz + 1) * stride + ix + 1];
      // Same split as heightAt: (x0,z0)-(x1,z0)-(x0,z1) and (x1,z1)-(x0,z1)-(x1,z0), wound to face up.
      pushTriangle(x0, z0, h00, x0, z1, h01, x1, z0, h10);
      pushTriangle(x1, z1, h11, x1, z0, h10, x0, z1, h01);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'terrain';
  return mesh;
}

/** The sea: a wide translucent sheet at sea level with a soft sun glint. */
export function createSea() {
  const geometry = new THREE.PlaneGeometry(WORLD.size * 6, WORLD.size * 6, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshPhongMaterial({
    color: COLORS.water,
    specular: 0xbfe6ff,
    shininess: 70,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  const sea = new THREE.Mesh(geometry, material);
  sea.name = 'sea';
  sea.renderOrder = 1;
  return sea;
}
