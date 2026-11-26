// Everything built on the islands: runways with painted markings, edge lights and PAPI approach
// lights, the Kestrel Field tower and hangars, villages, forests, the Gull Point lighthouse and
// the survey beacons. `update` animates what changes each frame (PAPI colours, the lighthouse
// beam, beacon strobes, the windsock).
import * as THREE from '../vendor/three.module.min.js';
import { createRandom, fractalNoise } from './noise.js';
import { AIRFIELDS, BEACONS, LIGHTHOUSE, VILLAGES, headingVector, runwayLocal, runwayThreshold } from './places.js';

/** Paint a runway's surface: asphalt, edge lines, centre dashes, threshold bars and numbers. */
function paintRunway(airfield) {
  const width = 128;
  const height = Math.min(4096, Math.round((width * airfield.length) / airfield.width));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const scale = width / airfield.width; // pixels a metre
  if (!airfield.paved) {
    ctx.fillStyle = '#9c8a5c';
    ctx.fillRect(0, 0, width, height);
    const random = createRandom(airfield.x | 0);
    for (let index = 0; index < 900; index += 1) {
      ctx.fillStyle = random() > 0.5 ? 'rgba(120,104,66,0.5)' : 'rgba(170,152,104,0.5)';
      ctx.fillRect(random() * width, random() * height, 2 + random() * 6, 2 + random() * 10);
    }
    ctx.fillStyle = '#7a6a43';
    ctx.fillRect(width * 0.3, 0, width * 0.08, height);
    ctx.fillRect(width * 0.62, 0, width * 0.08, height);
    return new THREE.CanvasTexture(canvas);
  }
  ctx.fillStyle = '#3d4044';
  ctx.fillRect(0, 0, width, height);
  const random = createRandom(airfield.length);
  for (let index = 0; index < 2500; index += 1) {
    const shade = 50 + Math.floor(random() * 30);
    ctx.fillStyle = `rgba(${shade},${shade},${shade + 4},0.45)`;
    ctx.fillRect(random() * width, random() * height, 1 + random() * 3, 1 + random() * 8);
  }
  ctx.fillStyle = '#f2f2ee';
  ctx.fillRect(scale * 0.8, 0, scale * 0.9, height);
  ctx.fillRect(width - scale * 1.7, 0, scale * 0.9, height);
  const dash = 30 * scale;
  for (let y = 60 * scale; y < height - 60 * scale; y += dash * 2) ctx.fillRect(width / 2 - scale * 0.45, y, scale * 0.9, dash);
  const bars = 8;
  const barWidth = (width - scale * 6) / (bars * 2);
  for (let bar = 0; bar < bars; bar += 1) {
    const x = scale * 3 + bar * barWidth * 2 + barWidth / 2;
    ctx.fillRect(x, scale * 4, barWidth, 30 * scale);
    ctx.fillRect(x, height - scale * 34, barWidth, 30 * scale);
  }
  // Touchdown-zone blocks 150 m in.
  for (const y of [150 * scale, height - 150 * scale - 22 * scale]) {
    ctx.fillRect(width * 0.22, y, width * 0.12, 22 * scale);
    ctx.fillRect(width * 0.66, y, width * 0.12, 22 * scale);
  }
  const number = (value) => String(Math.round(value / 10) % 36 || 36).padStart(2, '0');
  ctx.font = `bold ${Math.round(18 * scale)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(width / 2, height - 50 * scale);
  ctx.fillText(number(airfield.heading), 0, 0);
  ctx.restore();
  ctx.save();
  ctx.translate(width / 2, 50 * scale);
  ctx.rotate(Math.PI);
  ctx.fillText(number(airfield.heading + 180), 0, 0);
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

/** A runway strip laid on its flattened ground, its painted end facing the approach. */
function createRunway(airfield) {
  const geometry = new THREE.PlaneGeometry(airfield.width, airfield.length);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshLambertMaterial({ map: paintRunway(airfield), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(airfield.x, airfield.elevation + 0.06, airfield.z);
  // The plane's +z (bottom of the canvas) points back toward the landing threshold.
  mesh.rotation.y = (-airfield.heading * Math.PI) / 180;
  mesh.name = `runway-${airfield.id}`;
  return mesh;
}

/** Edge, threshold and end lights for a lit runway, as one instanced mesh of glowing studs. */
function createRunwayLights(airfield) {
  const dir = headingVector(airfield.heading);
  const side = { x: -dir.z, z: dir.x };
  const spots = [];
  const halfLength = airfield.length / 2;
  const halfWidth = airfield.width / 2 + 1.5;
  for (let along = -halfLength; along <= halfLength; along += 60) {
    for (const s of [-1, 1]) spots.push({ along, across: s * halfWidth, colour: 0xfff3c4 });
  }
  for (let across = -halfWidth; across <= halfWidth; across += 3) {
    spots.push({ along: -halfLength - 2, across, colour: 0x4dff7a });
    spots.push({ along: halfLength + 2, across, colour: 0xff4040 });
  }
  // Approach light bar leading to the threshold.
  for (let along = -halfLength - 30; along > -halfLength - 330; along -= 30) {
    for (let across = -6; across <= 6; across += 3) spots.push({ along, across, colour: 0xfff8e0 });
  }
  const geometry = new THREE.SphereGeometry(0.75, 6, 4);
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  spots.forEach((spot, index) => {
    const x = airfield.x + dir.x * spot.along + side.x * spot.across;
    const z = airfield.z + dir.z * spot.along + side.z * spot.across;
    matrix.makeTranslation(x, airfield.elevation + 0.6, z);
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, colour.set(spot.colour));
  });
  mesh.name = `lights-${airfield.id}`;
  return mesh;
}

/** Four PAPI lights left of the touchdown zone: white above the 3° glide path, red below. */
function createPapi(airfield) {
  const dir = headingVector(airfield.heading);
  const threshold = runwayThreshold(airfield);
  const base = { x: threshold.x + dir.x * 150 + dir.z * (airfield.width / 2 + 14), z: threshold.z + dir.z * 150 - dir.x * (airfield.width / 2 + 14) };
  const lights = [];
  const group = new THREE.Group();
  for (let index = 0; index < 4; index += 1) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    box.position.set(base.x + dir.z * index * 9, airfield.elevation + 0.9, base.z - dir.x * index * 9);
    group.add(box);
    lights.push(box);
  }
  group.name = `papi-${airfield.id}`;
  const touchdown = { x: threshold.x + dir.x * 150, z: threshold.z + dir.z * 150 };
  return {
    group,
    /** Recolour the lights for an eye at `position`: the classic 2.5-3.5° bands. */
    update(position) {
      const local = runwayLocal(airfield, position.x, position.z);
      const distance = Math.max(1, Math.hypot(position.x - touchdown.x, position.z - touchdown.z));
      const ahead = local.along < -airfield.length / 2 + 150;
      const angle = (Math.atan2(position.y - airfield.elevation, distance) * 180) / Math.PI;
      const bands = [3.5, 3.17, 2.83, 2.5];
      lights.forEach((light, index) => light.material.color.set(ahead && angle > bands[index] ? 0xffffff : 0xff2a1f));
    },
  };
}

/** Control tower, hangars and fuel tanks beside Kestrel Field's runway. */
function createAirfieldBuildings(airfield) {
  const group = new THREE.Group();
  const dir = headingVector(airfield.heading);
  const side = { x: -dir.z, z: dir.x };
  const at = (along, across) => ({ x: airfield.x + dir.x * along + side.x * across, z: airfield.z + dir.z * along + side.z * across });
  const yaw = (-airfield.heading * Math.PI) / 180;
  const concrete = new THREE.MeshLambertMaterial({ color: 0xd8d2c4, flatShading: true });
  const glass = new THREE.MeshLambertMaterial({ color: 0x2b4a63, emissive: 0x0f2638, flatShading: true });
  const roof = new THREE.MeshLambertMaterial({ color: 0x8f9aa3, flatShading: true });
  const red = new THREE.MeshLambertMaterial({ color: 0xc8463a, flatShading: true });

  const tower = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4, 22, 8), concrete);
  shaft.position.y = 11;
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.2, 5, 5, 8), glass);
  cab.position.y = 24.5;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(7, 6.6, 1.2, 8), red);
  cap.position.y = 27.6;
  tower.add(shaft, cab, cap);
  const towerSpot = at(-80, 95);
  tower.position.set(towerSpot.x, airfield.elevation, towerSpot.z);
  group.add(tower);

  for (let index = 0; index < 3; index += 1) {
    const spot = at(60 + index * 70, 110);
    const hangar = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(44, 9, 34), index === 1 ? red : concrete);
    walls.position.y = 4.5;
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(17, 17, 44, 10, 1, false, 0, Math.PI), roof);
    arch.rotation.z = Math.PI / 2;
    arch.scale.set(1, 1, 0.45);
    arch.position.y = 9;
    const door = new THREE.Mesh(new THREE.BoxGeometry(30, 8, 0.6), new THREE.MeshLambertMaterial({ color: 0x3b4650 }));
    door.position.set(0, 4, -17.2);
    hangar.add(walls, arch, door);
    hangar.position.set(spot.x, airfield.elevation, spot.z);
    hangar.rotation.y = yaw + Math.PI;
    group.add(hangar);
  }
  for (let index = 0; index < 2; index += 1) {
    const spot = at(-150 - index * 16, 120);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 9, 12), new THREE.MeshLambertMaterial({ color: 0xeeeeea, flatShading: true }));
    tank.position.set(spot.x, airfield.elevation + 4.5, spot.z);
    group.add(tank);
  }
  // Apron.
  const apronSpot = at(130, 70);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(260, 46), new THREE.MeshLambertMaterial({ color: 0x8d8f8c, polygonOffset: true, polygonOffsetFactor: -1 }));
  apron.rotation.order = 'YXZ';
  apron.rotation.set(-Math.PI / 2, yaw + Math.PI / 2, 0);
  apron.position.set(apronSpot.x, airfield.elevation + 0.05, apronSpot.z);
  group.add(apron);
  group.name = `buildings-${airfield.id}`;
  return group;
}

/** An orange windsock on a pole; returns the sock so it can swing with the wind. */
function createWindsock(x, y, z) {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 7, 6), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
  pole.position.y = 3.5;
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.35, 4.5, 8, 1, true), new THREE.MeshLambertMaterial({ color: 0xff7a1a, side: THREE.DoubleSide }));
  sock.rotation.z = Math.PI / 2;
  sock.position.x = 2.3;
  const pivot = new THREE.Group();
  pivot.position.y = 6.8;
  pivot.add(sock);
  group.add(pole, pivot);
  group.position.set(x, y, z);
  return { group, pivot };
}

/** Forests and lone trees as instanced low-poly cones, kept off runways, beaches and villages. */
function createTrees(field, seed) {
  const random = createRandom(seed * 13 + 1);
  const spots = [];
  for (let attempt = 0; attempt < 60000 && spots.length < 6500; attempt += 1) {
    const x = (random() - 0.5) * field.size * 0.96;
    const z = (random() - 0.5) * field.size * 0.96;
    const height = field.heightAt(x, z);
    if (height < 9 || height > 470) continue;
    if (field.slopeAt(x, z) > 0.75) continue;
    const forest = fractalNoise(x / 900, z / 900, seed + 91, 3);
    if (forest < 0.05 && random() > 0.04) continue;
    if (AIRFIELDS.some((a) => Math.hypot(x - a.x, z - a.z) < a.length / 2 + 260)) continue;
    // Keep the approach and departure paths clear for a kilometre beyond each runway end.
    if (AIRFIELDS.some((a) => {
      const local = runwayLocal(a, x, z);
      return Math.abs(local.across) < 70 + Math.max(0, Math.abs(local.along) - a.length / 2) * 0.12 && Math.abs(local.along) < a.length / 2 + 1100;
    })) continue;
    if (VILLAGES.some((v) => Math.hypot(x - v.x, z - v.z) < v.radius)) continue;
    spots.push({ x, z, y: height, size: 7 + random() * 9, shade: random() });
  }
  const geometry = new THREE.ConeGeometry(1, 2.6, 6);
  geometry.translate(0, 1.1, 0);
  const material = new THREE.MeshLambertMaterial({ flatShading: true });
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const matrix = new THREE.Matrix4();
  const colour = new THREE.Color();
  const dark = new THREE.Color(0x24552a);
  const light = new THREE.Color(0x4f8a3a);
  spots.forEach((spot, index) => {
    matrix.makeScale(spot.size * 0.45, spot.size, spot.size * 0.45);
    matrix.setPosition(spot.x, spot.y - 0.5, spot.z);
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, colour.copy(dark).lerp(light, spot.shade));
  });
  mesh.name = 'trees';
  return mesh;
}

/** Villages of whitewashed houses with coloured roofs. */
function createVillages(field, seed) {
  const random = createRandom(seed * 31 + 9);
  const houses = [];
  for (const village of VILLAGES) {
    for (let index = 0; index < village.houses * 3 && houses.length < 400; index += 1) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * village.radius;
      const x = village.x + Math.cos(angle) * distance;
      const z = village.z + Math.sin(angle) * distance;
      const y = field.heightAt(x, z);
      if (y < 3 || field.slopeAt(x, z) > 0.35) continue;
      houses.push({ x, y, z, w: 7 + random() * 6, d: 8 + random() * 8, h: 4 + random() * 4, yaw: Math.round(random() * 4) * (Math.PI / 2) + (random() - 0.5) * 0.3, roof: random() });
      if (houses.filter((h) => Math.hypot(h.x - village.x, h.z - village.z) <= village.radius).length >= village.houses) break;
    }
  }
  const wallGeometry = new THREE.BoxGeometry(1, 1, 1);
  wallGeometry.translate(0, 0.5, 0);
  const roofGeometry = new THREE.ConeGeometry(0.75, 1, 4);
  roofGeometry.rotateY(Math.PI / 4);
  roofGeometry.translate(0, 0.5, 0);
  const walls = new THREE.InstancedMesh(wallGeometry, new THREE.MeshLambertMaterial({ color: 0xf1ece0, flatShading: true }), houses.length);
  const roofs = new THREE.InstancedMesh(roofGeometry, new THREE.MeshLambertMaterial({ flatShading: true }), houses.length);
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);
  const colour = new THREE.Color();
  const roofColours = [0xb5432f, 0x2f5d8a, 0x7d3c2a, 0x4e6b3a];
  houses.forEach((house, index) => {
    rotation.setFromAxisAngle(axis, house.yaw);
    matrix.compose(new THREE.Vector3(house.x, house.y - 0.5, house.z), rotation, new THREE.Vector3(house.w, house.h, house.d));
    walls.setMatrixAt(index, matrix);
    matrix.compose(new THREE.Vector3(house.x, house.y - 0.5 + house.h, house.z), rotation, new THREE.Vector3(house.w * 1.45, house.h * 0.8, house.d * 1.45));
    roofs.setMatrixAt(index, matrix);
    roofs.setColorAt(index, colour.set(roofColours[Math.floor(house.roof * roofColours.length)]));
  });
  const group = new THREE.Group();
  group.add(walls, roofs);
  group.name = 'villages';
  return group;
}

/** The Gull Point lighthouse: striped tower, lamp room and a slowly sweeping beam. */
function createLighthouse(field) {
  const group = new THREE.Group();
  const y = Math.max(2, field.heightAt(LIGHTHOUSE.x, LIGHTHOUSE.z));
  const white = new THREE.MeshLambertMaterial({ color: 0xf4f1ea, flatShading: true });
  const red = new THREE.MeshLambertMaterial({ color: 0xc23a2e, flatShading: true });
  for (let band = 0; band < 5; band += 1) {
    const segment = new THREE.Mesh(new THREE.CylinderGeometry(3.6 - band * 0.35, 4 - band * 0.35, 6, 10), band % 2 ? red : white);
    segment.position.y = 3 + band * 6;
    group.add(segment);
  }
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3, 10), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
  lamp.position.y = 31.5;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3, 2.5, 10), red);
  cap.position.y = 34.2;
  const beam = new THREE.Mesh(new THREE.ConeGeometry(14, 220, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  beam.rotation.z = Math.PI / 2;
  beam.position.x = 110;
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 31.5;
  beamPivot.add(beam);
  group.add(lamp, cap, beamPivot);
  group.position.set(LIGHTHOUSE.x, y, LIGHTHOUSE.z);
  group.name = 'lighthouse';
  return { group, beamPivot };
}

/** Red-and-white survey masts with a strobe on top, one at each beacon site. */
function createBeacons(field) {
  const group = new THREE.Group();
  const strobes = [];
  const red = new THREE.MeshLambertMaterial({ color: 0xd8432f, flatShading: true });
  const white = new THREE.MeshLambertMaterial({ color: 0xf7f7f2, flatShading: true });
  for (const beacon of BEACONS) {
    const mast = new THREE.Group();
    for (let band = 0; band < 6; band += 1) {
      const piece = new THREE.Mesh(new THREE.CylinderGeometry(1.1 - band * 0.12, 1.3 - band * 0.12, 7, 6), band % 2 ? white : red);
      piece.position.y = 3.5 + band * 7;
      mast.add(piece);
    }
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(1.8, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3020 }));
    strobe.position.y = 43.5;
    mast.add(strobe);
    strobes.push(strobe);
    const y = field.heightAt(beacon.x, beacon.z);
    mast.position.set(beacon.x, y - 0.5, beacon.z);
    beacon.top = y + 44;
    group.add(mast);
  }
  group.name = 'beacons';
  return { group, strobes };
}

/** Build all the scenery into the scene; returns `update(time, eye, wind)` to animate it. */
export function createScenery(scene, field) {
  const papis = [];
  for (const airfield of AIRFIELDS) {
    scene.add(createRunway(airfield));
    if (airfield.lights) {
      scene.add(createRunwayLights(airfield));
      const papi = createPapi(airfield);
      scene.add(papi.group);
      papis.push(papi);
    }
  }
  scene.add(createAirfieldBuildings(AIRFIELDS[0]));
  const home = AIRFIELDS[0];
  const sockSpot = runwayThreshold(home);
  const windsock = createWindsock(sockSpot.x + 120, home.elevation, sockSpot.z - 40);
  scene.add(windsock.group);
  scene.add(createTrees(field, field.seed));
  scene.add(createVillages(field, field.seed));
  const lighthouse = createLighthouse(field);
  scene.add(lighthouse.group);
  const beacons = createBeacons(field);
  scene.add(beacons.group);

  return {
    update(time, eye, wind) {
      for (const papi of papis) papi.update(eye);
      lighthouse.beamPivot.rotation.y = time * 0.6;
      const flash = Math.sin(time * 5) > 0.6;
      for (const strobe of beacons.strobes) strobe.material.color.set(flash ? 0xffd0c0 : 0x801810);
      const windSpeed = Math.hypot(wind.x, wind.z);
      windsock.pivot.rotation.y = Math.atan2(-wind.z, wind.x);
      windsock.pivot.rotation.z = -Math.max(0, 1.2 - windSpeed * 0.15) + Math.sin(time * 3) * 0.05;
    },
  };
}
