// The archipelago's ground as a grid of heights: a large main island with a mountain ridge, Gull
// Island to the north-east and a scatter of islets, with each airstrip cut flat into it. Pure
// data and maths (no three.js), so the flight model and the tests can use it directly.
import { WORLD } from './config.js';
import { clamp, fractalNoise, lerp, ridgedNoise, smoothstep } from './noise.js';
import { AIRFIELDS, runwayAt, runwayLocal } from './places.js';

/** Distance from point p to the segment a-b, in the same units. */
function segmentDistance(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz), 0, 1);
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return Math.sqrt(dx * dx + dz * dz);
}

/** Soft elliptical blob: 1 at its centre, 0 at its rim and beyond. */
function blob(x, z, cx, cz, rx, rz, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dx = x - cx;
  const dz = z - cz;
  const u = (dx * c + dz * s) / rx;
  const v = (-dx * s + dz * c) / rz;
  return 1 - Math.sqrt(u * u + v * v);
}

/** How much a point is land, before shaping: positive on the islands, negative at sea. */
function landness(x, z, seed) {
  const warp = fractalNoise(x / 2600, z / 2600, seed + 7, 4) * 0.28;
  const main = Math.max(
    blob(x, z, -300, 0, 5600, 4300, -0.55),
    blob(x, z, -3000, 2300, 2300, 1700, 0.2),
    blob(x, z, 1400, -3300, 2200, 1500, -0.9),
  );
  const gull = blob(x, z, 5100, -4200, 1500, 1050, 0.45);
  let islets = -1;
  const isletSpots = [
    [-6200, -2600, 520], [-5600, 4800, 640], [3600, 5200, 700], [6600, 1400, 480], [-1500, -6300, 560], [2300, 6500, 420],
  ];
  for (const [cx, cz, r] of isletSpots) islets = Math.max(islets, blob(x, z, cx, cz, r, r * 0.8, 0));
  return Math.max(main, gull * 1.05, islets * 0.9) + warp;
}

/** The raw shaped height at a world point, before the airstrips are cut in. */
function naturalHeight(x, z, seed) {
  const land = landness(x, z, seed);
  if (land < 0) return -3 + land * 160 + fractalNoise(x / 900, z / 900, seed + 3, 3) * 4;
  const coast = smoothstep(0, 0.12, land);
  const lowland = 4 + coast * (22 + fractalNoise(x / 1400, z / 1400, seed + 11, 5) * 34);
  // The main ridge runs from the south-west hills to the north-east, with a second spur east.
  const ridgeDistance = Math.min(
    segmentDistance(x, z, -1200, 3300, 3200, -2600),
    segmentDistance(x, z, 1500, -600, 3900, 1600) * 1.25,
  );
  const ridgeBand = 1 - smoothstep(300, 2100, ridgeDistance);
  const peaks = ridgedNoise(x / 2300, z / 2300, seed + 29, 5);
  const mountain = ridgeBand * ridgeBand * (160 + peaks * 1150) * smoothstep(0.05, 0.4, land);
  const hills = smoothstep(0.1, 0.5, land) * (fractalNoise(x / 700, z / 700, seed + 41, 4) * 0.5 + 0.5) * 70;
  return lowland + mountain + hills;
}

/** Blend the ground to each airstrip's elevation: flat on the strip and its apron, eased around it. */
function cutAirstrips(x, z, height) {
  let result = height;
  for (const airfield of AIRFIELDS) {
    const local = runwayLocal(airfield, x, z);
    const outAlong = Math.max(0, Math.abs(local.along) - (airfield.length / 2 + 160));
    const outAcross = Math.max(0, Math.abs(local.across) - 110);
    const distance = Math.sqrt(outAlong * outAlong + outAcross * outAcross);
    const weight = 1 - smoothstep(0, 520, distance);
    if (weight > 0) result = lerp(result, airfield.elevation, weight);
  }
  return result;
}

/**
 * Build the height field for a seed. Returns the grid and the queries the game asks of the
 * ground: its height under any point (matching the drawn triangles exactly), its slope and what
 * kind of surface is there.
 */
export function createHeightfield(seed = 1) {
  const { size, grid } = WORLD;
  const cell = size / grid;
  const half = size / 2;
  const stride = grid + 1;
  const heights = new Float32Array(stride * stride);
  for (let iz = 0; iz <= grid; iz += 1) {
    for (let ix = 0; ix <= grid; ix += 1) {
      const x = -half + ix * cell;
      const z = -half + iz * cell;
      heights[iz * stride + ix] = cutAirstrips(x, z, naturalHeight(x, z, seed));
    }
  }

  const sample = (ix, iz) => heights[clamp(iz, 0, grid) * stride + clamp(ix, 0, grid)];

  /** Height of the drawn ground at (x, z): the cell's two triangles, split from (1,0) to (0,1). */
  function heightAt(x, z) {
    const gx = (x + half) / cell;
    const gz = (z + half) / cell;
    if (gx < 0 || gz < 0 || gx >= grid || gz >= grid) return -60;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    const fx = gx - ix;
    const fz = gz - iz;
    const h00 = sample(ix, iz);
    const h10 = sample(ix + 1, iz);
    const h01 = sample(ix, iz + 1);
    const h11 = sample(ix + 1, iz + 1);
    if (fx + fz <= 1) return h00 + (h10 - h00) * fx + (h01 - h00) * fz;
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  /** Steepness at a point: rise over run of the ground, 0 on the flat. */
  function slopeAt(x, z) {
    const d = cell * 0.5;
    const sx = (heightAt(x + d, z) - heightAt(x - d, z)) / (2 * d);
    const sz = (heightAt(x, z + d) - heightAt(x, z - d)) / (2 * d);
    return Math.sqrt(sx * sx + sz * sz);
  }

  /** What the aircraft would touch at a point: 'runway', 'water' or 'ground'. */
  function surfaceAt(x, z) {
    if (runwayAt(x, z)) return 'runway';
    return heightAt(x, z) <= WORLD.seaLevel + 0.2 ? 'water' : 'ground';
  }

  /** The highest ground along a straight line, sampled every `step` metres. */
  function highestAlong(ax, az, bx, bz, step = 60) {
    const length = Math.hypot(bx - ax, bz - az);
    const count = Math.max(1, Math.ceil(length / step));
    let highest = -Infinity;
    for (let index = 0; index <= count; index += 1) {
      const t = index / count;
      highest = Math.max(highest, heightAt(lerp(ax, bx, t), lerp(az, bz, t)));
    }
    return highest;
  }

  return { seed, size, grid, cell, half, stride, heights, heightAt, slopeAt, surfaceAt, highestAlong };
}
