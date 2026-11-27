// The flight recorder: samples the aircraft four times a second through a sortie, so the debrief
// can draw the approach the pilot actually flew against the ideal 3° glide path.
import { AIRCRAFT } from './config.js';
import { runwayLocal } from './places.js';

const INTERVAL = 0.25;

export function createRecorder() {
  const samples = [];
  let clock = 0;
  return {
    samples,
    clear() {
      samples.length = 0;
      clock = 0;
    },
    /** Take a sample when a quarter second has passed. */
    sample(state, dt) {
      clock += dt;
      if (clock < INTERVAL && samples.length) return;
      clock = 0;
      samples.push({ x: state.position.x, y: state.position.y, z: state.position.z, speed: state.airspeed, vs: state.verticalSpeed, ground: state.onGround });
      if (samples.length > 6000) samples.shift();
    },
    /**
     * The final approach to a runway: [distance before the threshold in metres, height above the
     * runway in metres] for the samples on the extended centreline within `range` metres.
     */
    approachProfile(airfield, range = 3500) {
      const profile = [];
      for (const sample of samples) {
        const local = runwayLocal(airfield, sample.x, sample.z);
        const before = -(local.along + airfield.length / 2);
        if (before > range || before < -airfield.length || Math.abs(local.across) > 400) continue;
        profile.push([before, Math.max(0, sample.y - AIRCRAFT.gearHeight - airfield.elevation)]);
      }
      // Keep only the last continuous run toward the runway.
      let start = 0;
      for (let index = 1; index < profile.length; index += 1) if (profile[index][0] > profile[index - 1][0] + 60) start = index;
      return profile.slice(start);
    },
  };
}
