// Development aid: let the autopilot fly an approach and landing at Kestrel Field (and a leg to a
// Ridge Run gate) on the real flight model, and print the touchdown it makes.
//   node tools/autopilot-test.mjs
import * as THREE from '../game/vendor/three.module.min.js';
import { AIRCRAFT, PHYSICS } from '../game/src/config.js';
import { applyCommand, flyApproach, flyToward } from '../game/src/autopilot.js';
import { createAircraftState, placeAircraft, stepAircraft } from '../game/src/flight-model.js';
import { createHeightfield } from '../game/src/heightfield.js';
import { planRidgeRun } from '../game/src/missions.js';
import { AIRFIELDS, headingVector, runwayThreshold } from '../game/src/places.js';

const field = createHeightfield(1);
const wind = new THREE.Vector3(6.4, 0, -6.4);
const home = AIRFIELDS[0];
const threshold = runwayThreshold(home);
const dir = headingVector(home.heading);
const state = createAircraftState();
placeAircraft(state, threshold.x - dir.x * 3500, home.elevation + 220, threshold.z - dir.z * 3500 + 120, home.heading + 8, 44, 0, 0, field);
state.onGround = false;
state.gearDown = true;
state.gearPosition = 1;
state.engineRpm = 1800;
state.fuel = 20;
let printed = 0;
for (let t = 0; t < 200; t += PHYSICS.step) {
  const controls = applyCommand(state, flyApproach(state, home));
  for (const event of stepAircraft(state, controls, field, wind, PHYSICS.step)) {
    console.log(`event ${event.type}`, event.reason ?? '', event.touchdown ? JSON.stringify(event.touchdown) : '');
  }
  if (t > printed) {
    printed += 5;
    console.log(`t=${t.toFixed(0)} ias=${(state.airspeed * 3.6).toFixed(0)} alt=${state.position.y.toFixed(0)} agl=${state.agl.toFixed(0)} vs=${state.verticalSpeed.toFixed(1)} hdg=${state.heading.toFixed(0)} bank=${(state.bank * 57.3).toFixed(0)} thr=${state.throttle.toFixed(2)}${state.onGround ? ' GROUND' : ''}${state.crashed ? ' CRASH ' + state.crashReason : ''}`);
  }
  if (state.crashed || (state.onGround && state.groundSpeed < 0.5)) break;
}
console.log('approach end', JSON.stringify(state.lastTouchdown), 'stopped', state.onGround && state.groundSpeed < 0.5);

// A leg toward a rally gate.
const rings = planRidgeRun(field);
const gate = rings[6];
const gateDir = headingVector(gate.heading);
placeAircraft(state, gate.x - gateDir.x * 1500 + 300, gate.y + 40, gate.z - gateDir.z * 1500, gate.heading - 30, 60, 0, 0, field);
state.onGround = false;
state.gearDown = false;
state.gearPosition = 0;
state.fuel = 50;
let closest = Infinity;
for (let t = 0; t < 40; t += PHYSICS.step) {
  const controls = applyCommand(state, flyToward(state, gate, 0.85));
  stepAircraft(state, controls, field, new THREE.Vector3(), PHYSICS.step);
  closest = Math.min(closest, state.position.distanceTo(new THREE.Vector3(gate.x, gate.y, gate.z)));
  if (Math.abs(t % 2) < PHYSICS.step) console.log(`  gate t=${t.toFixed(0)} ias=${(state.airspeed * 3.6).toFixed(0)} alt=${state.position.y.toFixed(0)} gate=${gate.y.toFixed(0)} vs=${state.verticalSpeed.toFixed(1)} bank=${(state.bank * 57.3).toFixed(0)} pitch=${(state.pitch * 57.3).toFixed(0)} g=${state.gLoad.toFixed(1)} dmg=${state.damage.toFixed(2)} dist=${state.position.distanceTo(new THREE.Vector3(gate.x, gate.y, gate.z)).toFixed(0)}`);
  if (state.crashed) break;
}
console.log('gate leg: closest approach to gate centre', closest.toFixed(1), 'm', state.crashed ? state.crashReason : 'ok', 'AIRCRAFT', AIRCRAFT.name);
