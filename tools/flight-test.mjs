// Development aid: fly the Kestrel K-2's flight model headless through a takeoff, a level cruise,
// a banked turn, a stall and an approach, printing what it does, to tune the numbers in config.js.
//   node tools/flight-test.mjs
import * as THREE from '../game/vendor/three.module.min.js';
import { createHeightfield } from '../game/src/heightfield.js';
import { createAircraftState, placeAircraft, stepAircraft } from '../game/src/flight-model.js';
import { AIRFIELDS, headingVector } from '../game/src/places.js';

const field = createHeightfield(1);
const wind = new THREE.Vector3();
const dt = 1 / 120;
const home = AIRFIELDS[0];
const dir = headingVector(home.heading);
const fmt = (s) => `t=${s.time.toFixed(1)} ias=${(s.airspeed * 3.6).toFixed(0)}km/h alt=${s.position.y.toFixed(0)} agl=${s.agl.toFixed(0)} vs=${s.verticalSpeed.toFixed(1)} pitch=${(s.pitch * 57.3).toFixed(1)} bank=${(s.bank * 57.3).toFixed(0)} hdg=${s.heading.toFixed(0)} aoa=${(s.alpha * 57.3).toFixed(1)} g=${s.gLoad.toFixed(2)} fuel=${s.fuel.toFixed(1)} dmg=${s.damage.toFixed(2)}${s.onGround ? ' GROUND' : ''}${s.stalled ? ' STALL' : ''}${s.crashed ? ' CRASH ' + s.crashReason : ''}`;

function run(state, seconds, controlFn, label, every = 2) {
  console.log(`--- ${label}`);
  let next = 0;
  for (let t = 0; t < seconds; t += dt) {
    const events = stepAircraft(state, controlFn(state), field, wind, dt);
    for (const event of events) console.log(`  event ${event.type} ${event.reason ?? ''} ${event.touchdown ? JSON.stringify(event.touchdown) : ''}`);
    if (t >= next) {
      console.log('  ' + fmt(state));
      next += every;
    }
    if (state.crashed) break;
  }
}

// Takeoff roll and climb.
const s = createAircraftState();
const start = { x: home.x - dir.x * (home.length / 2 - 40), z: home.z - dir.z * (home.length / 2 - 40) };
placeAircraft(s, start.x, field.heightAt(start.x, start.z) + 1.55, start.z, home.heading);
s.onGround = true;
s.throttle = 1;
s.flaps = 0.3;
run(s, 40, (st) => ({ pitch: st.onGround ? (st.airspeed > 26 ? 0.6 : 0) : clamp((0.18 - st.pitch) * 3), roll: -st.bank * 2, yaw: 0 }), 'takeoff and climb');

// Level cruise at full power, out over the sea to the west.
placeAircraft(s, -6000, 600, 0, 270, 50);
s.onGround = false;
s.gearDown = false;
s.gearPosition = 0;
s.flaps = 0;
const holdAltitude = (target) => (st) => ({ pitch: clamp((target - st.position.y) * 0.02 - st.verticalSpeed * 0.15 - st.pitch * 0.5), roll: -st.bank * 2, yaw: 0 });
run(s, 60, holdAltitude(s.position.y + 100), 'level cruise full power', 10);

// Hands off at 65% power: the auto-trim should hold it close to level.
s.throttle = 0.65;
run(s, 30, () => ({ pitch: 0, roll: 0, yaw: 0 }), 'hands off 65%', 5);
s.throttle = 1;

// Banked turn at 45 degrees.
run(s, 20, (st) => ({ pitch: clamp(-st.verticalSpeed * 0.2 + 0.3), roll: clamp((0.78 - st.bank) * 2), yaw: 0 }), '45 degree turn', 2);

// Power off, hold the nose up until it stalls.
s.throttle = 0;
run(s, 25, (st) => ({ pitch: 1, roll: -st.bank * 2, yaw: 0 }), 'power-off stall', 1);
run(s, 12, (st) => ({ pitch: -0.3, roll: -st.bank * 2, yaw: 0 }), 'recovery', 1);
console.log('top speed check done');

function clamp(v) {
  return Math.max(-1, Math.min(1, v));
}
