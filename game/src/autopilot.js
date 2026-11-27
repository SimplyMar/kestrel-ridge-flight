// A simple autopilot that flies the real flight model: steer to a point at a height, or fly a
// stabilised 3° approach to a runway, flare and brake to a stop. It drives the screenshot scenes
// and the automated tests, so every staged frame is a genuine moment of a simulated flight.
import { AIRCRAFT } from './config.js';
import { clamp } from './noise.js';
import { headingVector, runwayLocal, runwayThreshold } from './places.js';

const wrap = (degrees) => ((degrees + 540) % 360) - 180;

/** Direction the aircraft is actually moving over the ground (compass degrees): steering on track, not heading, corrects for wind drift. */
const track = (state) => (state.groundSpeed > 5 ? (Math.atan2(state.velocity.x, -state.velocity.z) * 180) / Math.PI : state.heading);

/** Bank and pitch inputs that hold a wanted bank angle and vertical speed. */
function attitudeInputs(state, wantedBank, wantedClimb) {
  const roll = clamp((wantedBank - state.bank) * 1.8 - state.angular.z * -0.25, -1, 1);
  const bankLift = (1 / Math.max(0.5, Math.cos(state.bank)) - 1) * 0.9;
  const pitch = clamp((wantedClimb - state.verticalSpeed) * 0.09 + bankLift, -1, 1);
  return { roll, pitch };
}

/** Controls to fly toward a point {x, y, z}: turn onto its bearing, climb or descend to its height. */
export function flyToward(state, target, throttle = 0.85) {
  const bearing = (Math.atan2(target.x - state.position.x, -(target.z - state.position.z)) * 180) / Math.PI;
  const error = wrap(bearing - track(state));
  const wantedBank = clamp((error / 57.3) * 1.6, -0.75, 0.75);
  const wantedClimb = clamp((target.y - state.position.y) * 0.07, -7, 7);
  const { roll, pitch } = attitudeInputs(state, wantedBank, wantedClimb);
  return { controls: { pitch, roll, yaw: 0 }, throttle, flaps: 0, gearDown: false, brakes: false };
}

/**
 * Controls for a stabilised approach to an airfield's runway along its heading: track the
 * centreline, ride a 3.1° glide path to 150 m past the threshold at 125 km/h, flare from 7 m
 * above the runway, then brake to a stop.
 */
export function flyApproach(state, airfield) {
  const threshold = runwayThreshold(airfield);
  const dir = headingVector(airfield.heading);
  const local = runwayLocal(airfield, state.position.x, state.position.z);
  const toThreshold = -(local.along + airfield.length / 2);
  const height = state.position.y - AIRCRAFT.gearHeight - airfield.elevation;
  if (state.onGround) {
    const headingError = wrap(state.heading - airfield.heading);
    return { controls: { pitch: 0, roll: 0, yaw: clamp(-local.across * 0.02 - headingError * 0.06, -1, 1) }, throttle: 0, flaps: 2 / 3, gearDown: true, brakes: state.groundSpeed < 26 };
  }
  // Aim at a point on the centreline 700 m ahead (or the threshold area once close).
  const aimAlong = local.along + 700;
  const aim = { x: airfield.x + dir.x * aimAlong, z: airfield.z + dir.z * aimAlong };
  const bearing = (Math.atan2(aim.x - state.position.x, -(aim.z - state.position.z)) * 180) / Math.PI;
  const error = wrap(bearing - track(state));
  const wantedBank = clamp((error / 57.3) * 1.4, -0.4, 0.4);
  const glide = Math.tan((3.1 * Math.PI) / 180);
  const pathHeight = Math.max(0, (toThreshold + 150) * glide);
  let wantedClimb = clamp(-state.groundSpeed * glide + (pathHeight - height) * 0.12, -5, 1.5);
  let throttle = clamp(0.33 + (34.5 - state.airspeed) * 0.08, 0, 0.9);
  if (height < 7) {
    wantedClimb = -0.45 - height * 0.12;
    throttle = 0;
  }
  const { roll, pitch } = attitudeInputs(state, wantedBank, wantedClimb);
  void threshold;
  return { controls: { pitch, roll, yaw: 0 }, throttle, flaps: 2 / 3, gearDown: true, brakes: false };
}

/** Apply an autopilot command to the aircraft state (throttle, flaps, gear, brakes). */
export function applyCommand(state, command) {
  state.throttle = command.throttle;
  state.flaps = command.flaps;
  state.gearDown = command.gearDown;
  state.brakes = command.brakes;
  return command.controls;
}
