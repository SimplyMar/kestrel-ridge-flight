// Target rings for the course missions: glowing hoops set across the flight path, the next one
// bright and pulsing, the later ones dim, the cleared ones fading to green. Also the vertical
// light columns that mark survey beacons and landing targets. `crossedRing` tells whether a
// step of flight passed through a hoop.
import * as THREE from '../vendor/three.module.min.js';

const NEXT = new THREE.Color(0xffa31a);
const LATER = new THREE.Color(0x5ad1ff);
const CLEARED = new THREE.Color(0x63ff8a);
const MISSED = new THREE.Color(0xff4b3a);

/** Build the hoops for a course. Each ring is { x, y, z, heading, radius }. */
export function createRingCourse(scene, rings) {
  const group = new THREE.Group();
  group.name = 'ring-course';
  const meshes = rings.map((ring) => {
    const hoop = new THREE.Group();
    const tube = new THREE.Mesh(
      new THREE.TorusGeometry(ring.radius, 1.3, 8, 40),
      new THREE.MeshBasicMaterial({ color: LATER, transparent: true, opacity: 0.85 }),
    );
    const glow = new THREE.Mesh(
      new THREE.TorusGeometry(ring.radius, 3.6, 6, 40),
      new THREE.MeshBasicMaterial({ color: LATER, transparent: true, opacity: 0.18, depthWrite: false }),
    );
    // Four chevrons on the rim, pointing the way through.
    for (let index = 0; index < 4; index += 1) {
      const chevron = new THREE.Mesh(new THREE.ConeGeometry(2.2, 4.5, 3), tube.material);
      const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
      chevron.position.set(Math.cos(angle) * ring.radius, Math.sin(angle) * ring.radius, 0);
      chevron.rotation.x = -Math.PI / 2;
      hoop.add(chevron);
    }
    hoop.add(tube, glow);
    hoop.position.set(ring.x, ring.y, ring.z);
    hoop.rotation.y = (-ring.heading * Math.PI) / 180;
    group.add(hoop);
    return { hoop, tube, glow, state: 'later' };
  });
  scene.add(group);

  return {
    group,
    meshes,
    /** Recolour and pulse the hoops: `next` is the index of the hoop to fly through. */
    update(time, next) {
      meshes.forEach((mesh, index) => {
        let colour = LATER;
        let opacity = 0.45;
        let scale = 1;
        if (mesh.state === 'cleared') {
          colour = CLEARED;
          opacity = 0.25;
        } else if (mesh.state === 'missed') {
          colour = MISSED;
          opacity = 0.3;
        } else if (index === next) {
          colour = NEXT;
          opacity = 0.95;
          scale = 1 + Math.sin(time * 4) * 0.04;
        } else if (index === next + 1) {
          opacity = 0.7;
        }
        mesh.tube.material.color.copy(colour);
        mesh.tube.material.opacity = opacity;
        mesh.glow.material.color.copy(colour);
        mesh.glow.material.opacity = opacity * 0.25;
        mesh.hoop.scale.setScalar(scale);
      });
    },
    dispose() {
      scene.remove(group);
    },
  };
}

/**
 * Did the straight move from `from` to `to` pass through the ring? It must cross the ring's
 * plane in the direction of its heading, inside its radius.
 */
export function crossedRing(ring, from, to) {
  const radians = (ring.heading * Math.PI) / 180;
  const nx = Math.sin(radians);
  const nz = -Math.cos(radians);
  const before = (from.x - ring.x) * nx + (from.z - ring.z) * nz;
  const after = (to.x - ring.x) * nx + (to.z - ring.z) * nz;
  if (!(before < 0 && after >= 0)) return false;
  const t = before / (before - after);
  const x = from.x + (to.x - from.x) * t - ring.x;
  const y = from.y + (to.y - from.y) * t - ring.y;
  const z = from.z + (to.z - from.z) * t - ring.z;
  return Math.sqrt(x * x + y * y + z * z) <= ring.radius;
}

/** Has the aircraft flown past the ring's plane without going through it (by more than 60 m)? */
export function passedRing(ring, position) {
  const radians = (ring.heading * Math.PI) / 180;
  const along = (position.x - ring.x) * Math.sin(radians) + (position.z - ring.z) * -Math.cos(radians);
  const lateral = Math.hypot(position.x - ring.x - along * Math.sin(radians), position.z - ring.z + along * Math.cos(radians));
  return along > 60 && lateral < 600;
}

/** A tall translucent column of light marking a place to fly to (beacon or landing target). */
export function createMarkerColumn(scene, x, y, z, radius, colour) {
  const geometry = new THREE.CylinderGeometry(radius, radius, 900, 24, 1, true);
  geometry.translate(0, 450, 0);
  const column = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }),
  );
  column.position.set(x, y, z);
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(radius, 2.5, 6, 48),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.7 }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.set(x, y + 4, z);
  scene.add(column, halo);
  return {
    column,
    halo,
    setActive(active, time) {
      column.material.opacity = active ? 0.1 + Math.sin(time * 3) * 0.04 : 0.04;
      halo.material.opacity = active ? 0.8 : 0.25;
    },
    setDone() {
      column.material.color.set(0x63ff8a);
      halo.material.color.set(0x63ff8a);
    },
    dispose() {
      scene.remove(column, halo);
    },
  };
}
