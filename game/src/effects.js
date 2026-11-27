// Particles that tell the pilot what happened: engine smoke when the airframe is hurt, tyre smoke
// on touchdown, sparks when a ring is cleared, a fireball, smoke column and flying debris on a
// crash, and spray when the aircraft hits the sea. A fixed pool of billboard sprites, recycled.
import * as THREE from '../vendor/three.module.min.js';
import { createRandom } from './noise.js';

const POOL_SIZE = 700;

/** A soft round puff texture, drawn once. */
function puffTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function createEffects(scene, seed = 1) {
  const random = createRandom(seed * 101 + 17);
  const texture = puffTexture();
  const particles = [];
  for (let index = 0; index < POOL_SIZE; index += 1) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, color: 0xffffff }));
    sprite.visible = false;
    scene.add(sprite);
    particles.push({ sprite, velocity: new THREE.Vector3(), life: 0, maxLife: 1, from: 1, to: 1, startColour: new THREE.Color(), endColour: new THREE.Color(), alpha: 1, drag: 0, lift: 0 });
  }
  let cursor = 0;
  const debris = [];

  /** Start one particle. */
  function emit(position, velocity, life, from, to, startColour, endColour, alpha = 0.8, drag = 0.6, lift = 0) {
    const particle = particles[cursor];
    cursor = (cursor + 1) % POOL_SIZE;
    particle.sprite.position.copy(position);
    particle.velocity.copy(velocity);
    particle.life = 0;
    particle.maxLife = life;
    particle.from = from;
    particle.to = to;
    particle.startColour.set(startColour);
    particle.endColour.set(endColour);
    particle.alpha = alpha;
    particle.drag = drag;
    particle.lift = lift;
    particle.sprite.visible = true;
    return particle;
  }

  const spread = (scale) => new THREE.Vector3((random() - 0.5) * scale, (random() - 0.5) * scale, (random() - 0.5) * scale);
  let smokeTimer = 0;
  let smokeClock = 0;
  const tail = new THREE.Vector3();

  return {
    /** Engine smoke behind a damaged aircraft; thicker and darker as damage grows. */
    trail(position, velocity, damage, dt) {
      if (damage < 0.3) return;
      smokeTimer -= dt;
      if (smokeTimer > 0) return;
      smokeTimer = 0.06 - damage * 0.03;
      const shade = damage > 0.65 ? 0x2a2a2a : 0x8a8a8a;
      emit(position, velocity.clone().multiplyScalar(0.2).add(spread(2)), 2.5, 1.5, 9 + damage * 8, shade, 0xb5b5b5, 0.55, 0.8, 1.5);
    },
    /** Airshow smoke from the tail: dense white puffs that hang in the air and spread slowly. */
    smoke(position, velocity, quaternion, dt) {
      smokeClock -= dt;
      if (smokeClock > 0) return;
      smokeClock = 0.035;
      tail.set(0, -0.2, 4.2).applyQuaternion(quaternion).add(position);
      emit(tail, velocity.clone().multiplyScalar(0.08).add(spread(0.6)), 6.5, 1.6, 11, 0xffffff, 0xe9edf2, 0.82, 0.25, 0.15);
    },
    /** Two puffs of tyre smoke at the main wheels. */
    touchdown(position, sink) {
      const count = 6 + Math.round(sink * 4);
      for (let index = 0; index < count; index += 1) {
        emit(position.clone().add(spread(3)).setY(position.y - 1.4), spread(4).setY(1), 1.4, 1, 6 + sink, 0xdedede, 0xf5f5f5, 0.6, 1.5, 0.5);
      }
    },
    /** A burst of sparks in the ring's colour. */
    ringBurst(position) {
      for (let index = 0; index < 40; index += 1) {
        emit(position, spread(60), 0.9, 2.5, 0.5, 0xffd36a, 0x63ff8a, 0.95, 0.9);
      }
    },
    /** Fireball, smoke column and tumbling debris where the aircraft hit. */
    explosion(position, velocity, water) {
      if (water) {
        for (let index = 0; index < 70; index += 1) {
          emit(position, spread(16).setY(8 + random() * 22).add(velocity.clone().multiplyScalar(0.15)), 1.8, 2, 10, 0xffffff, 0xcfe8f5, 0.85, 0.4, -9);
        }
        return;
      }
      for (let index = 0; index < 60; index += 1) {
        emit(position, spread(30).add(velocity.clone().multiplyScalar(0.1)), 1.1 + random() * 0.6, 4, 16, 0xffe08a, 0xd2401a, 1, 1.8, 2);
      }
      for (let index = 0; index < 50; index += 1) {
        emit(position.clone().add(spread(6)), spread(6).setY(6 + random() * 6), 5 + random() * 3, 6, 30, 0x3b3b3b, 0x8c8c8c, 0.7, 0.5, 2);
      }
      const pieceMaterial = new THREE.MeshLambertMaterial({ color: 0xe9dfc8, flatShading: true });
      for (let index = 0; index < 14; index += 1) {
        const piece = new THREE.Mesh(new THREE.BoxGeometry(0.4 + random() * 1.5, 0.1 + random() * 0.3, 0.3 + random()), pieceMaterial);
        piece.position.copy(position);
        scene.add(piece);
        debris.push({ piece, velocity: spread(30).setY(8 + random() * 16).add(velocity.clone().multiplyScalar(0.3)), spin: spread(10), resting: false });
      }
    },
    /** Advance every live particle and piece of debris. `groundAt(x, z)` keeps debris above ground. */
    update(dt, groundAt) {
      for (const particle of particles) {
        if (!particle.sprite.visible) continue;
        particle.life += dt;
        const t = particle.life / particle.maxLife;
        if (t >= 1) {
          particle.sprite.visible = false;
          continue;
        }
        particle.velocity.multiplyScalar(Math.max(0, 1 - particle.drag * dt));
        particle.velocity.y += particle.lift * dt;
        particle.sprite.position.addScaledVector(particle.velocity, dt);
        const size = particle.from + (particle.to - particle.from) * t;
        particle.sprite.scale.set(size, size, 1);
        particle.sprite.material.color.copy(particle.startColour).lerp(particle.endColour, t);
        particle.sprite.material.opacity = particle.alpha * (1 - t) * Math.min(1, t * 8 + 0.2);
      }
      for (const bit of debris) {
        if (bit.resting) continue;
        bit.velocity.y -= 9.81 * dt;
        bit.piece.position.addScaledVector(bit.velocity, dt);
        bit.piece.rotation.x += bit.spin.x * dt;
        bit.piece.rotation.y += bit.spin.y * dt;
        const ground = Math.max(0, groundAt(bit.piece.position.x, bit.piece.position.z));
        if (bit.piece.position.y < ground + 0.2) {
          bit.piece.position.y = ground + 0.2;
          bit.velocity.multiplyScalar(0.3);
          bit.velocity.y = Math.abs(bit.velocity.y) * 0.3;
          if (bit.velocity.length() < 1) bit.resting = true;
        }
      }
    },
    /** Remove all particles and debris (new sortie). */
    clear() {
      for (const particle of particles) particle.sprite.visible = false;
      for (const bit of debris) scene.remove(bit.piece);
      debris.length = 0;
    },
  };
}
