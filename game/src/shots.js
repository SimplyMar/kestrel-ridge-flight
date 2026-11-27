// The screenshot scenes behind ?shot=<name>. Each starts a real contract and lets the autopilot
// fly the real flight model up to a telling moment, so every frame (smoke trail, approach,
// touchdown grade, ledger) is a genuine piece of a simulated sortie, the same for the same seed.
//   ring     – Ridge Run at golden hour, rear-quarter chase view, lining up the twin-peak valley gate
//   approach – Island Mail at sunset, cockpit view on short final to Kestrel Field
//   title    – the dispatch board: wallet, route chart, contracts and hangar refits
//   debrief  – Ridge Run's flight log after a full autopilot approach and landing at Kestrel Field
import { AIRCRAFT } from './config.js';
import { flyApproach, flyToward } from './autopilot.js';
import { AIRFIELDS, headingVector, runwayLocal, runwayThreshold } from './places.js';

/** Put the aircraft on the extended centreline `distance` metres before a runway, `height` up. */
function onFinal(game, airfield, distance, height, offset = 0, headingOffset = 0) {
  const threshold = runwayThreshold(airfield);
  const dir = headingVector(airfield.heading);
  game.placeAir(
    threshold.x - dir.x * distance - dir.z * offset,
    airfield.elevation + AIRCRAFT.gearHeight + height,
    threshold.z - dir.z * distance + dir.x * offset,
    airfield.heading + headingOffset,
    40,
  );
  game.state.gearDown = true;
  game.state.gearPosition = 1;
  game.state.flaps = 2 / 3;
  game.state.engineRpm = 1700;
}

const beforeThreshold = (state, airfield) => -(runwayLocal(airfield, state.position.x, state.position.z).along + airfield.length / 2);

export function stageShot(name, game) {
  const { state, rig } = game;
  const home = AIRFIELDS.find((a) => a.id === 'kestrel');

  if (name === 'title') {
    game.showTitle();
    return;
  }

  if (name === 'approach') {
    game.startSortie('island-mail');
    game.mission.skipTo(0, 150);
    onFinal(game, home, 3400, 205, 140, 6);
    state.fuel = 8.6;
    game.simulate(120, (s) => flyApproach(s, home), (s) => beforeThreshold(s, home) < 520);
    rig.mode = 'cockpit';
    return;
  }

  if (name === 'debrief') {
    game.startSortie('ridge-run');
    game.mission.skipTo(game.mission.rings.length, 262);
    onFinal(game, home, 3200, 190, -90, -5);
    state.fuel = 31.4;
    game.simulate(200, (s) => flyApproach(s, home), () => Boolean(game.mission.outcome()));
    rig.orbitAngle = 2.3;
    game.showDebriefFor(game.mission.outcome());
    return;
  }

  // Default and 'ring': Ridge Run, lining up gate 7 between the twin peaks with smoke on.
  game.startSortie('ridge-run');
  const rings = game.mission.rings;
  const index = 6;
  const gate = rings[index];
  const dir = headingVector(gate.heading);
  game.mission.skipTo(index, 148);
  game.placeAir(gate.x - dir.x * 1700 + dir.z * 380, gate.y + 35, gate.z - dir.z * 1700 - dir.x * 380, gate.heading + 28, 60);
  state.fuel = 47.5;
  state.smokeOn = false;
  game.simulate(40, (s) => flyToward(s, gate, 0.9), (s) => Math.hypot(s.position.x - gate.x, s.position.z - gate.z) < 300);
  game.mission.radio = { from: 'TEO · RALLY', text: 'Gate 7 is the valley between the twins. Stay low and fast.', since: game.mission.elapsed() };
  rig.mode = 'chase';
  rig.distanceScale = 0.8;
  rig.sideOffset = -5.5;
  rig.snap(state);
}
