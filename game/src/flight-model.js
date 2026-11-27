// The Kestrel K-2's flight model: lift that follows angle of attack and stalls past it, drag that
// grows with lift, gear and flaps, a propeller whose thrust fades with speed, control authority
// that grows with airspeed, weathervane stability, wind, fuel burn and airframe damage. On the
// ground it rolls on its gear, steers and brakes; every touchdown is graded or turned into a
// crash with a reason a pilot can read. Pure simulation: no drawing, no input devices.
import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT, LANDING, PHYSICS } from './config.js';
import { clamp } from './noise.js';
import { runwayAt, runwayLocal } from './places.js';

const FORWARD = new THREE.Vector3(0, 0, -1);
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);

// Scratch objects, reused every step so the simulation allocates nothing.
const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const right = new THREE.Vector3();
const airVelocity = new THREE.Vector3();
const bodyVelocity = new THREE.Vector3();
const force = new THREE.Vector3();
const scratch = new THREE.Vector3();
const liftAxis = new THREE.Vector3();
const inverse = new THREE.Quaternion();
const spin = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');

/** Lift coefficient for an angle of attack: linear, capped at the stall, then falling away. */
export function liftCoefficient(alpha, flaps) {
  const flapBonus = flaps * AIRCRAFT.flapLift;
  if (alpha < -0.2) return Math.max(-0.9, AIRCRAFT.cl0 + AIRCRAFT.clPerRad * -0.2 + (alpha + 0.2) * 2) + flapBonus * 0.5;
  if (alpha <= AIRCRAFT.stallAlpha) return Math.min(AIRCRAFT.clMax, AIRCRAFT.cl0 + AIRCRAFT.clPerRad * alpha) + flapBonus;
  const past = alpha - AIRCRAFT.stallAlpha;
  return Math.max(0.45, AIRCRAFT.clMax - past * 3.2) + flapBonus * 0.6;
}

/** A new aircraft state: parked, flying or anywhere between, as the caller places it. */
export function createAircraftState() {
  return {
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    angular: new THREE.Vector3(),     // body rates: x pitch (nose up +), y yaw (nose left +), z roll (left wing down +)
    throttle: 0,
    flaps: 0,
    gearDown: true,
    gearPosition: 1,
    brakes: false,
    fuel: AIRCRAFT.fuelCapacity,
    damage: 0,
    onGround: true,
    crashed: false,
    crashReason: '',
    stalled: false,
    engineRpm: 0,
    airspeed: 0,
    groundSpeed: 0,
    verticalSpeed: 0,
    alpha: 0,
    beta: 0,
    gLoad: 1,
    agl: 0,
    heading: 0,
    pitch: 0,
    bank: 0,
    time: 0,
    lastTouchdown: null,
  };
}

/** Put the aircraft at a world point, pointing along a compass heading, pitched and banked (radians). */
export function placeAircraft(state, x, y, z, headingDegrees, speed = 0, pitch = 0, bank = 0, field = null) {
  state.position.set(x, y, z);
  euler.set(pitch, (-headingDegrees * Math.PI) / 180, -bank, 'YXZ');
  state.quaternion.setFromEuler(euler);
  forward.copy(FORWARD).applyQuaternion(state.quaternion);
  state.velocity.copy(forward).multiplyScalar(speed);
  state.angular.set(0, 0, 0);
  state.crashed = false;
  state.crashReason = '';
  state.stalled = false;
  state.airspeed = speed;
  state.alpha = 0;
  updateReadouts(state, field, PHYSICS.gravity * Math.cos(bank));
}

/** Refresh the derived numbers the HUD and the missions read: heading, pitch, bank, height above ground. */
function updateReadouts(state, field, accelerationUp) {
  forward.copy(FORWARD).applyQuaternion(state.quaternion);
  up.copy(UP).applyQuaternion(state.quaternion);
  right.copy(RIGHT).applyQuaternion(state.quaternion);
  state.heading = ((Math.atan2(forward.x, -forward.z) * 180) / Math.PI + 360) % 360;
  state.pitch = Math.asin(clamp(forward.y, -1, 1));
  state.bank = Math.atan2(-right.y, up.y);
  state.groundSpeed = Math.hypot(state.velocity.x, state.velocity.z);
  state.verticalSpeed = state.velocity.y;
  state.gLoad = accelerationUp / PHYSICS.gravity;
  if (field) state.agl = state.position.y - AIRCRAFT.gearHeight - Math.max(0, field.heightAt(state.position.x, state.position.z));
}

/** End the flight with a reason the debrief shows word for word. */
function crash(state, reason, events) {
  state.crashed = true;
  state.crashReason = reason;
  state.velocity.multiplyScalar(0.05);
  state.angular.set(0, 0, 0);
  state.throttle = 0;
  events.push({ type: 'crash', reason });
}

/** Decide what a contact with the ground was: a landing (graded) or a crash (with its cause). */
function touchDown(state, field, events) {
  const sink = -state.velocity.y;
  const speed = state.velocity.length();
  const kmh = Math.round(speed * 3.6);
  const surface = field.surfaceAt(state.position.x, state.position.z);
  const bankDegrees = Math.round(Math.abs(state.bank) * 57.3);
  if (surface === 'water') return crash(state, `Ditched in the sea at ${kmh} km/h`, events);
  const steep = surface !== 'runway' && field.slopeAt(state.position.x, state.position.z) > 0.3;
  if (steep && (speed > 30 || sink > 3)) return crash(state, `Flew into the hillside at ${kmh} km/h`, events);
  if (speed > 68 || sink > 12) return crash(state, `Flew into the ground at ${kmh} km/h`, events);
  if (Math.abs(state.bank) > LANDING.maxBank) return crash(state, `Wingtip struck the ground: ${bankDegrees}° of bank on touchdown`, events);
  if (state.pitch < LANDING.minPitch) return crash(state, `Nose-first impact: the propeller hit the ground at ${kmh} km/h`, events);
  if (state.pitch > LANDING.maxPitch + 0.15) return crash(state, 'Tail strike: flared far too high and dropped in', events);
  if (!state.gearDown || state.gearPosition < 0.9) return crash(state, `Belly landing at ${kmh} km/h: the gear was up`, events);
  if (sink > LANDING.maxSink) return crash(state, `Gear collapsed: touched down sinking ${sink.toFixed(1)} m/s`, events);
  if (surface !== 'runway' && field.slopeAt(state.position.x, state.position.z) > 0.3) return crash(state, 'Struck a hillside too steep to land on', events);

  const airfield = runwayAt(state.position.x, state.position.z);
  const local = airfield ? runwayLocal(airfield, state.position.x, state.position.z) : null;
  if (sink > LANDING.firmSink) state.damage = Math.min(1, state.damage + (sink - LANDING.firmSink) * 0.12);
  if (!airfield && !AIRCRAFT.roughFieldSafe) state.damage = Math.min(1, state.damage + 0.08);
  state.onGround = true;
  state.lastTouchdown = {
    sink,
    speed,
    surface,
    airfield: airfield ? airfield.id : null,
    centreline: local ? Math.abs(local.across) : null,
    along: local ? local.along + airfield.length / 2 : null,
    time: state.time,
  };
  events.push({ type: 'touchdown', touchdown: state.lastTouchdown });
}

/** One fixed step while rolling on the gear: steer, accelerate, brake, rotate and lift off. */
function stepOnGround(state, controls, field, wind, dt, events) {
  euler.setFromQuaternion(state.quaternion, 'YXZ');
  let yaw = euler.y;
  let pitch = euler.x;
  forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  let speed = state.velocity.dot(forward);
  const surface = field.surfaceAt(state.position.x, state.position.z);
  if (surface === 'water') return crash(state, 'Rolled off the shore into the sea', events);

  const steer = (controls.yaw + controls.roll * 0.6) * (0.9 / (1 + Math.abs(speed) / 9));
  yaw -= steer * dt;
  const airspeed = Math.max(0, speed - wind.dot(forward));
  const dynamic = 0.5 * PHYSICS.airDensity * airspeed * airspeed * AIRCRAFT.wingArea;
  const lift = dynamic * liftCoefficient(pitch + 0.02, state.flaps);
  const weight = AIRCRAFT.mass * PHYSICS.gravity;
  if (controls.pitch > 0.05 && airspeed > AIRCRAFT.rotateSpeed) pitch += controls.pitch * 0.45 * dt;
  else pitch -= 0.35 * dt;
  pitch = clamp(pitch, 0, 0.24);

  const thrust = engineThrust(state, airspeed);
  const drag = dynamic * (AIRCRAFT.cd0 + AIRCRAFT.gearDrag + state.flaps * AIRCRAFT.flapDrag);
  const friction = (surface === 'runway' ? AIRCRAFT.rollingFriction : 0.09) * Math.max(0, weight - lift);
  const brake = state.brakes ? AIRCRAFT.brakeDecel * AIRCRAFT.mass : 0;
  const resist = (friction + brake) * Math.sign(speed);
  speed += ((thrust - drag - resist) / AIRCRAFT.mass) * dt;
  if (Math.abs(speed) < 0.15 && thrust < friction + brake) speed = 0;

  euler.set(pitch, yaw, 0, 'YXZ');
  state.quaternion.setFromEuler(euler);
  forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  state.velocity.copy(forward).multiplyScalar(speed);
  state.position.addScaledVector(state.velocity, dt);
  state.position.y = field.heightAt(state.position.x, state.position.z) + AIRCRAFT.gearHeight;
  state.angular.set(0, 0, 0);
  state.airspeed = airspeed;
  state.alpha = pitch;
  state.stalled = false;
  if (surface !== 'runway' && speed > 18 && !AIRCRAFT.roughFieldSafe) state.damage = Math.min(1, state.damage + 0.004 * dt * speed);

  if (lift > weight * 1.02 && pitch > 0.04) {
    state.onGround = false;
    state.velocity.y = 0.6;
    state.position.y += 0.05;
    events.push({ type: 'liftoff' });
  }
}

/** Propeller thrust for an airspeed, given throttle, fuel and engine health. */
function engineThrust(state, airspeed) {
  if (state.fuel <= 0 || state.crashed) return 0;
  const propeller = Math.max(0, 1 - airspeed / AIRCRAFT.propMaxSpeed);
  const health = 1 - Math.max(0, state.damage - 0.35) * 0.9;
  return state.throttle * AIRCRAFT.maxThrust * propeller * health;
}

/** One fixed step in the air: aerodynamic forces, rotation, damage and ground contact. */
function stepInAir(state, controls, field, wind, dt, events) {
  forward.copy(FORWARD).applyQuaternion(state.quaternion);
  up.copy(UP).applyQuaternion(state.quaternion);
  right.copy(RIGHT).applyQuaternion(state.quaternion);
  airVelocity.copy(state.velocity).sub(wind);
  const airspeed = airVelocity.length();
  inverse.copy(state.quaternion).invert();
  bodyVelocity.copy(airVelocity).applyQuaternion(inverse);
  const forwardSpeed = Math.max(0.1, -bodyVelocity.z);
  const alpha = Math.atan2(-bodyVelocity.y, forwardSpeed);
  const beta = Math.atan2(bodyVelocity.x, forwardSpeed);
  const dynamic = 0.5 * PHYSICS.airDensity * airspeed * airspeed * AIRCRAFT.wingArea;
  const cl = liftCoefficient(alpha, state.flaps);
  const gearDrag = AIRCRAFT.gearDrag * state.gearPosition;
  const cd = AIRCRAFT.cd0 + AIRCRAFT.inducedK * cl * cl + gearDrag + state.flaps * AIRCRAFT.flapDrag + state.damage * 0.02;

  force.set(0, -AIRCRAFT.mass * PHYSICS.gravity, 0);
  force.addScaledVector(forward, engineThrust(state, forwardSpeed));
  let liftForce = 0;
  if (airspeed > 0.5) {
    const flow = scratch.copy(airVelocity).divideScalar(airspeed);
    force.addScaledVector(flow, -dynamic * cd);
    const liftDirection = liftAxis.crossVectors(right, flow).normalize();
    liftForce = dynamic * cl;
    force.addScaledVector(liftDirection, liftForce);
    force.addScaledVector(right, -dynamic * AIRCRAFT.sideForce * Math.sin(beta) * 0.1);
  }
  const accelerationUp = force.dot(up) / AIRCRAFT.mass + PHYSICS.gravity * up.y;
  state.velocity.addScaledVector(force, dt / AIRCRAFT.mass);
  state.position.addScaledVector(state.velocity, dt);

  // Rotation: the stick asks for a rate, scaled by airspeed; stability swings the nose into the wind.
  const authority = clamp(airspeed / 42, 0.08, 1.35) * (1 - state.damage * 0.45);
  const aero = Math.min(2, (airspeed / 40) ** 2);
  const stalled = alpha > AIRCRAFT.stallAlpha;
  const buffet = stalled ? Math.sin(state.time * 37) * 0.35 + Math.sin(state.time * 23.7) * 0.25 : 0;
  const wingDrop = stalled ? (alpha - AIRCRAFT.stallAlpha) * 3 * Math.sign(Math.sin(state.time * 0.7) + 0.2) : 0;
  // Trim: hands off, the nose settles at the angle that holds the wings-level share of the weight,
  // so level cruise needs no stick, slow flight sinks, and a bank must be held up with back pressure.
  const neededLift = (AIRCRAFT.mass * PHYSICS.gravity * Math.max(0, up.y)) / Math.max(dynamic, 1);
  const trimAlpha = clamp((neededLift - AIRCRAFT.cl0 - state.flaps * AIRCRAFT.flapLift) / AIRCRAFT.clPerRad, -0.06, 0.11);
  const target = scratch.set(
    controls.pitch * AIRCRAFT.pitchRate * authority - (alpha - trimAlpha * Math.max(0, up.y)) * AIRCRAFT.pitchStability * aero + buffet * 0.3,
    -controls.yaw * AIRCRAFT.yawRate * authority - beta * AIRCRAFT.yawStability * aero,
    -controls.roll * AIRCRAFT.rollRate * authority + wingDrop + buffet * 0.2 - state.damage * 0.12,
  );
  const response = Math.min(1, AIRCRAFT.controlResponse * dt);
  state.angular.lerp(target, response);
  const angle = state.angular.length() * dt;
  if (angle > 0) {
    spin.setFromAxisAngle(scratch.copy(state.angular).normalize(), angle);
    state.quaternion.multiply(spin).normalize();
  }

  if (stalled && !state.stalled) events.push({ type: 'stall' });
  state.stalled = stalled;
  state.airspeed = airspeed;
  state.alpha = alpha;
  state.beta = beta;
  state.liftForce = liftForce;

  // Airframe stress: overspeed and over-g bend it; enough of either breaks it.
  const g = accelerationUp / PHYSICS.gravity;
  if (airspeed > AIRCRAFT.neverExceed) state.damage += (airspeed - AIRCRAFT.neverExceed) * 0.004 * dt;
  if (Math.abs(g) > AIRCRAFT.maxG) state.damage += (Math.abs(g) - AIRCRAFT.maxG) * 0.06 * dt;
  if (state.damage >= 1) {
    state.damage = 1;
    return crash(state, g > AIRCRAFT.maxG ? `Structural failure: pulled ${g.toFixed(1)} g` : 'Structural failure: the wings came off', events);
  }

  updateReadouts(state, field, accelerationUp);
  const ground = field.heightAt(state.position.x, state.position.z);
  const contact = state.position.y - AIRCRAFT.gearHeight * (state.gearDown ? 1 : 0.45);
  if (contact <= Math.max(ground, -0.3)) {
    state.position.y = Math.max(ground, 0) + AIRCRAFT.gearHeight * (state.gearDown ? 1 : 0.45);
    touchDown(state, field, events);
    if (state.onGround && !state.crashed) state.velocity.y = 0;
  }
}

/**
 * Advance the aircraft by one fixed step. `controls` holds pitch, roll and yaw in [-1, 1] (pitch
 * + is nose up, roll + is right wing down, yaw + is nose right); `wind` is a world vector in m/s.
 * Returns the step's events: liftoff, touchdown, stall and crash.
 */
export function stepAircraft(state, controls, field, wind, dt = PHYSICS.step) {
  const events = [];
  if (state.crashed) return events;
  state.time += dt;
  const burn = AIRCRAFT.fuelBurnIdle + (AIRCRAFT.fuelBurnFull - AIRCRAFT.fuelBurnIdle) * state.throttle;
  state.fuel = Math.max(0, state.fuel - burn * dt * (state.engineRpm > 100 ? 1 : 0));
  const gearTarget = state.gearDown ? 1 : 0;
  state.gearPosition += clamp(gearTarget - state.gearPosition, -dt / 3.5, dt / 3.5);
  const rpmTarget = state.fuel > 0 ? 650 + state.throttle * 1950 + state.airspeed * 6 : state.airspeed * 9;
  state.engineRpm += (rpmTarget - state.engineRpm) * Math.min(1, dt * 2.5);

  if (state.onGround) stepOnGround(state, controls, field, wind, dt, events);
  else stepInAir(state, controls, field, wind, dt, events);
  if (state.onGround && !state.crashed) updateReadouts(state, field, PHYSICS.gravity);
  return events;
}
