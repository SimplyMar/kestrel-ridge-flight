// The screenshot scenes behind ?shot=<name>: each starts a real mission with the game's own code
// and places the K-2 at a telling moment of it, so the same seed always renders the same frame.
//   ring     – Ridge Run, chase view, banking toward the next hoop over the hills
//   approach – Island Mail, cockpit view on short final to Kestrel Field, gear and flaps down
//   title    – the mission board over the K-2 parked on Kestrel Field
//   debrief  – Ridge Run finished: the K-2 stopped on the runway and the scored debrief
import { AIRCRAFT } from './config.js';
import { AIRFIELDS, headingVector, runwayThreshold } from './places.js';

/** Place the aircraft `distance` metres short of a ring, aimed through it, banked a little. */
function approachRing(game, ring, distance, bank, sideOffset = 0, below = 0) {
  const dir = headingVector(ring.heading);
  const x = ring.x - dir.x * distance - dir.z * sideOffset;
  const z = ring.z - dir.z * distance + dir.x * sideOffset;
  game.placeAir(x, ring.y - below, z, ring.heading - sideOffset * 0.04, 58, 0.05, bank);
  game.state.throttle = 0.82;
  game.state.engineRpm = 2380;
}

export function stageShot(name, game) {
  const { state, rig, hud } = game;
  const freeze = () => {
    game.mission.step(state.position.clone(), 0, 12, [], game.effects, game.audio, hud);
  };

  if (name === 'title') {
    game.showTitle();
    return;
  }

  if (name === 'approach') {
    game.startSortie('island-mail');
    const home = AIRFIELDS.find((a) => a.id === 'kestrel');
    const threshold = runwayThreshold(home);
    const dir = headingVector(home.heading);
    const distance = 420;
    const touchdown = 150;
    const height = Math.tan((3.1 * Math.PI) / 180) * (distance + touchdown);
    game.placeAir(threshold.x - dir.x * distance, home.elevation + height + AIRCRAFT.gearHeight, threshold.z - dir.z * distance + 6, home.heading - 1.2, 37, -0.01, 0.03);
    state.gearDown = true;
    state.gearPosition = 1;
    state.flaps = 2 / 3;
    state.throttle = 0.34;
    state.engineRpm = 1500;
    state.fuel = 6.4;
    state.velocity.y = -2.0;
    state.agl = height;
    game.mission.skipTo(0, 214);
    rig.mode = 'cockpit';
    freeze();
    hud.pin('Kestrel tower: runway 09, wind 220 at 9, cleared to land');
    return;
  }

  if (name === 'debrief') {
    game.startSortie('ridge-run');
    const home = AIRFIELDS[0];
    const threshold = runwayThreshold(home);
    const dir = headingVector(home.heading);
    const x = threshold.x + dir.x * 640;
    const z = threshold.z + dir.z * 640;
    game.lineUp(home);
    state.position.set(x, game.field.heightAt(x, z) + AIRCRAFT.gearHeight, z);
    state.hasFlown = true;
    state.onGround = true;
    state.velocity.set(0, 0, 0);
    state.groundSpeed = 0;
    state.engineRpm = 700;
    state.fuel = 31.6;
    state.damage = 0.04;
    state.lastTouchdown = { sink: 0.72, speed: 31, surface: 'runway', airfield: 'kestrel', centreline: 1.6, along: 212, time: 0 };
    game.mission.skipTo(game.mission.rings.length, 247);
    freeze();
    const outcome = game.mission.outcome();
    rig.mode = 'orbit';
    rig.orbitAngle = 2.3;
    rig.frame = { x: 8.5, y: 1 };
    game.showDebriefFor(outcome);
    return;
  }

  // Default and 'ring': Ridge Run in progress, chase view.
  game.startSortie('ridge-run');
  const rings = game.mission.rings;
  const index = 6;
  game.mission.skipTo(index, 141);
  approachRing(game, rings[index], 230, 0.3, 14, 8);
  state.fuel = 58.2;
  rig.mode = 'chase';
  rig.snap(state);
  freeze();
  hud.pin(`Ring ${index} ✓`);
}
