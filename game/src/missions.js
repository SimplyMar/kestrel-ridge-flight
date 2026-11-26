// The sorties. Each mission has its own goal and pressure: Ridge Run is a timed ring course
// through the mountains and home; Island Mail is a fuel-limited cross-water delivery into a
// headwind; Ridge Patrol surveys four beacons and ends on a short dirt strip high in the hills;
// Deadstick starts with a dead engine over the sea and asks for a glide to any runway; Free
// Flight has no goal at all. A mission reads the flight each step, reports its progress lines
// for the HUD, points the HUD at its next target and decides how the sortie ends.
import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT, LANDING } from './config.js';
import { AIRFIELDS, BEACONS, headingVector, runwayAt, runwayLocal, runwayThreshold } from './places.js';
import { createMarkerColumn, createRingCourse, crossedRing, passedRing } from './rings.js';

const airfield = (id) => AIRFIELDS.find((a) => a.id === id);
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Touchdown grade from sink rate, centreline offset and where on the runway it happened. */
export function gradeLanding(touchdown, target) {
  if (!touchdown) return { label: 'No landing', points: 0 };
  const sink = touchdown.sink;
  let label = sink < 0.8 ? 'Butter' : sink < 1.6 ? 'Smooth' : sink < LANDING.firmSink ? 'Firm' : 'Hard';
  let points = sink < 0.8 ? 1000 : sink < 1.6 ? 800 : sink < LANDING.firmSink ? 500 : 200;
  if (touchdown.airfield !== target) return { label: 'Off-field', points: 0 };
  if (touchdown.centreline !== null) points -= Math.round(touchdown.centreline * 12);
  if (touchdown.along !== null && (touchdown.along < 60 || touchdown.along > 500)) {
    points -= 150;
    label += touchdown.along < 60 ? ', short' : ', long';
  }
  return { label, points: Math.max(0, points) };
}

/** Plan the Ridge Run hoops along its waypoints, high enough to clear the ground around each. */
export function planRidgeRun(field) {
  // North along the ridge's western foot, over the northern saddle to the east coast, back through
  // the valley between the twin peaks, down the south-east plains, round the ridge's southern tip
  // and a final gate lined up with runway 09.
  const waypoints = [
    [-900, 700], [-300, -500], [400, -1450], [1400, -2650], [3250, -2650], [3600, -1000], [2050, 200],
    [1650, 1450], [2200, 2650], [600, 3650], [-1000, 4300], [-2600, 3300], [-3700, 1700, 90],
  ];
  const rings = waypoints.map(([x, z, fixedHeading], index) => {
    const [px, pz] = waypoints[Math.max(0, index - 1)];
    const [nx, nz] = waypoints[Math.min(waypoints.length - 1, index + 1)];
    const heading = fixedHeading ?? ((Math.atan2(nx - px, -(nz - pz)) * 180) / Math.PI + 360) % 360;
    let ground = Math.max(field.heightAt(x, z), 0);
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 6) {
      ground = Math.max(ground, field.heightAt(x + Math.cos(angle) * 180, z + Math.sin(angle) * 180));
    }
    return { x, y: ground + 75, z, heading, radius: 28 };
  });
  // Keep every leg flyable: no ring more than a 15% climb or an 18% descent from its neighbours.
  for (let pass = 0; pass < 3; pass += 1) {
    for (let index = 1; index < rings.length; index += 1) {
      const leg = Math.hypot(rings[index].x - rings[index - 1].x, rings[index].z - rings[index - 1].z);
      rings[index].y = Math.max(rings[index].y, rings[index - 1].y - leg * 0.18);
      rings[index - 1].y = Math.max(rings[index - 1].y, rings[index].y - leg * 0.15);
    }
  }
  return rings;
}

/** Common landing end: stopped on the target runway (complete) or anywhere else (out-landing). */
function landingOutcome(state, targetId) {
  if (!state.hasFlown || !state.onGround || state.groundSpeed > 1.5) return null;
  const strip = runwayAt(state.position.x, state.position.z);
  if (strip && strip.id === targetId) return 'landed';
  if (strip) return 'wrong-field';
  const target = airfield(targetId);
  const local = runwayLocal(target, state.position.x, state.position.z);
  if (Math.abs(local.along) < target.length / 2 + 80 && Math.abs(local.across) < 60) return 'landed';
  return 'off-field';
}

/** The definitions shown on the mission board. */
export const MISSIONS = [
  {
    id: 'ridge-run',
    title: 'Ridge Run',
    tag: 'Ring course · timed',
    summary: 'Take off from Kestrel Field, thread 13 rings over the northern saddle and through the twin-peak valley, then land back home. Missed rings cost 10 s.',
    difficulty: 2,
  },
  {
    id: 'island-mail',
    title: 'Island Mail',
    tag: 'Delivery · 20 L fuel · headwind',
    summary: 'Fly the island mail from Gull Point across the strait to Kestrel Field into a 9 m/s south-westerly. Only 20 litres in the tank: manage the throttle and the descent.',
    difficulty: 2,
  },
  {
    id: 'ridge-patrol',
    title: 'Ridge Patrol',
    tag: 'Survey · 4 beacons · mountain strip',
    summary: 'Overfly the four survey beacons below 250 m above each mast in any order, then land on the 620 m dirt strip at Pine Hollow, 330 m up in the hills.',
    difficulty: 3,
  },
  {
    id: 'deadstick',
    title: 'Deadstick',
    tag: 'Glide · engine failure',
    summary: 'Your engine quits at 560 m over the open sea, heading away from land. No power, no second try: trade height for distance and glide to any runway in one piece.',
    difficulty: 3,
  },
  {
    id: 'free-flight',
    title: 'Free Flight',
    tag: 'Explore · full tanks',
    summary: 'No clock and no goal. Tour the archipelago, practise landings on all three strips and find the lighthouse.',
    difficulty: 1,
  },
];

/**
 * Start a mission: places the aircraft, sets fuel and wind, builds its markers and returns the
 * running mission. `place(airfield, onRunway)` and `placeAir(...)` come from the game.
 */
export function startMission(id, game) {
  const { scene, field, state } = game;
  const definition = MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
  const wind = new THREE.Vector3();
  const disposers = [];
  let elapsed = 0;
  let outcome = null;
  const extra = { score: 0, lines: [] };

  const mission = {
    id: definition.id,
    title: definition.title,
    definition,
    wind,
    target: null,
    elapsed: () => elapsed,
    outcome: () => outcome,
    status: () => [],
    step: () => {},
    dispose() {
      for (const dispose of disposers) dispose();
    },
    extra,
  };

  /** Finish the sortie once, with a result, a score and the debrief lines. */
  const finish = (result, title, lines, score) => {
    if (outcome) return;
    outcome = { result, title, lines, score: Math.max(0, Math.round(score)), time: elapsed };
  };

  const crashCheck = () => {
    if (state.crashed) finish('failed', 'Crashed', [state.crashReason], 0);
    return state.crashed;
  };

  if (id === 'ridge-run') {
    const home = airfield('kestrel');
    game.lineUp(home);
    state.fuel = AIRCRAFT.fuelCapacity * 0.6;
    const rings = planRidgeRun(field);
    const course = createRingCourse(scene, rings);
    disposers.push(() => course.dispose());
    let next = 0;
    let missed = 0;
    mission.rings = rings;
    mission.course = course;
    /** Jump the course forward (used to stage screenshots): hoops before `index` count as cleared. */
    mission.skipTo = (index, seconds) => {
      for (let ring = 0; ring < index; ring += 1) course.meshes[ring].state = 'cleared';
      next = index;
      elapsed = seconds;
    };
    mission.status = () => [
      next < rings.length ? `Ring ${next + 1} of ${rings.length}` : 'Course done: land at Kestrel Field',
      `Time ${clock(elapsed)}   Missed ${missed} (+${missed * 10} s)`,
      `Fuel ${state.fuel.toFixed(0)} L   Damage ${Math.round(state.damage * 100)}%`,
    ];
    mission.step = (from, dt, time, events, effects, audio, hud) => {
      elapsed += dt;
      course.update(time, next);
      if (crashCheck()) return;
      if (next < rings.length) {
        const ring = rings[next];
        mission.target = { x: ring.x, y: ring.y, z: ring.z, label: `Ring ${next + 1}` };
        if (crossedRing(ring, from, state.position)) {
          course.meshes[next].state = 'cleared';
          effects.ringBurst(new THREE.Vector3(ring.x, ring.y, ring.z));
          audio.ring();
          next += 1;
          hud.say(next === rings.length ? 'Course complete: bring her home' : `Ring ${next} ✓`, '#9dffb0', 1.6);
        } else if (passedRing(ring, state.position)) {
          course.meshes[next].state = 'missed';
          missed += 1;
          next += 1;
          hud.say(`Missed ring ${next}: +10 s`, '#ff5a4d', 2);
        }
      } else {
        const threshold = runwayThreshold(home);
        mission.target = { x: threshold.x, y: home.elevation + 5, z: threshold.z, label: 'Kestrel Field' };
      }
      const landed = landingOutcome(state, 'kestrel');
      if (landed === 'landed' && next >= rings.length) {
        const total = elapsed + missed * 10;
        const grade = gradeLanding(state.lastTouchdown, 'kestrel');
        finish('complete', 'Ridge Run complete', [
          `Course time ${clock(elapsed)} + ${missed * 10} s penalties = ${clock(total)}`,
          `Rings ${rings.length - missed} of ${rings.length}`,
          `Landing: ${grade.label} (${state.lastTouchdown.sink.toFixed(1)} m/s)`,
          `Damage ${Math.round(state.damage * 100)}%`,
        ], 6000 - total * 12 + grade.points - state.damage * 1500);
      } else if (landed && landed !== 'landed') {
        finish('failed', 'Out-landing', ['You stopped away from Kestrel Field before finishing the course.'], 0);
      } else if (landed === 'landed' && next < rings.length && elapsed > 30) {
        finish('failed', 'Course abandoned', [`Landed with ${rings.length - next} rings still to fly.`], 0);
      }
    };
  } else if (id === 'island-mail') {
    const origin = airfield('gull');
    const destination = airfield('kestrel');
    game.lineUp(origin);
    state.fuel = 20;
    wind.set(6.4, 0, -6.4); // from the south-west, blowing north-east: a headwind all the way
    const marker = createMarkerColumn(scene, destination.x, destination.elevation, destination.z, 60, 0xffb347);
    disposers.push(() => marker.dispose());
    mission.skipTo = (index, seconds) => {
      elapsed = seconds;
    };
    mission.status = () => [
      `Deliver to Kestrel Field (${destination.code})`,
      `Wind 220° at 9 m/s   Time ${clock(elapsed)}`,
      `Fuel ${state.fuel.toFixed(1)} L of 20   Range ${(estimateRange(state) / 1000).toFixed(1)} km`,
    ];
    mission.step = (from, dt, time) => {
      elapsed += dt;
      // The light column guides you across the strait; on final it fades so the runway stays clear.
      const toField = Math.hypot(state.position.x - destination.x, state.position.z - destination.z);
      marker.setActive(toField > 1800, time);
      marker.column.visible = toField > 1300;
      const threshold = runwayThreshold(destination);
      mission.target = { x: threshold.x, y: destination.elevation + 5, z: threshold.z, label: 'Kestrel Field' };
      if (crashCheck()) return;
      const landed = landingOutcome(state, 'kestrel');
      if (landed === 'landed') {
        const grade = gradeLanding(state.lastTouchdown, 'kestrel');
        finish('complete', 'Mail delivered', [
          `Flight time ${clock(elapsed)}`,
          `Landing: ${grade.label} (${state.lastTouchdown.sink.toFixed(1)} m/s, ${state.lastTouchdown.centreline?.toFixed(1) ?? '-'} m off centre)`,
          `Fuel left ${state.fuel.toFixed(1)} L`,
          `Damage ${Math.round(state.damage * 100)}%`,
        ], 3000 - elapsed * 6 + grade.points + state.fuel * 60 - state.damage * 1500);
      } else if (landed === 'wrong-field' || landed === 'off-field') {
        finish('failed', 'Mail not delivered', [landed === 'off-field' ? 'You stopped away from any runway.' : 'You landed at the wrong airstrip.'], 0);
      }
    };
  } else if (id === 'ridge-patrol') {
    const home = airfield('kestrel');
    const strip = airfield('pine');
    game.lineUp(home);
    state.fuel = AIRCRAFT.fuelCapacity * 0.5;
    wind.set(3, 0, -2);
    const surveyed = new Set();
    const markers = BEACONS.map((beacon) => {
      const marker = createMarkerColumn(scene, beacon.x, field.heightAt(beacon.x, beacon.z), beacon.z, 300, 0xff5a40);
      disposers.push(() => marker.dispose());
      return marker;
    });
    const stripMarker = createMarkerColumn(scene, strip.x, strip.elevation, strip.z, 70, 0xffb347);
    disposers.push(() => stripMarker.dispose());
    mission.status = () => [
      surveyed.size < BEACONS.length ? `Beacons surveyed ${surveyed.size} of ${BEACONS.length}` : 'Survey done: land at Pine Hollow',
      `Fly within 300 m, below mast + 250 m`,
      `Time ${clock(elapsed)}   Fuel ${state.fuel.toFixed(0)} L`,
    ];
    mission.step = (from, dt, time, events, effects, audio, hud) => {
      elapsed += dt;
      let nearest = null;
      let nearestDistance = Infinity;
      BEACONS.forEach((beacon, index) => {
        const done = surveyed.has(beacon.id);
        markers[index].setActive(!done, time);
        if (done) return;
        const distance = Math.hypot(state.position.x - beacon.x, state.position.z - beacon.z);
        const ground = field.heightAt(beacon.x, beacon.z);
        if (distance < 300 && state.position.y < ground + 44 + 250 && !state.crashed) {
          surveyed.add(beacon.id);
          markers[index].setDone();
          audio.checkpoint();
          hud.say(`${beacon.name} surveyed`, '#9dffb0', 2);
        } else if (distance < nearestDistance) {
          nearest = beacon;
          nearestDistance = distance;
        }
      });
      stripMarker.setActive(surveyed.size === BEACONS.length, time);
      if (nearest) mission.target = { x: nearest.x, y: field.heightAt(nearest.x, nearest.z) + 44, z: nearest.z, label: nearest.name };
      else {
        const threshold = runwayThreshold(strip);
        mission.target = { x: threshold.x, y: strip.elevation + 5, z: threshold.z, label: 'Pine Hollow' };
      }
      if (crashCheck()) return;
      const landed = landingOutcome(state, 'pine');
      if (landed === 'landed' && surveyed.size === BEACONS.length) {
        const grade = gradeLanding(state.lastTouchdown, 'pine');
        finish('complete', 'Patrol complete', [
          `Survey and landing in ${clock(elapsed)}`,
          `Pine Hollow landing: ${grade.label} (${state.lastTouchdown.sink.toFixed(1)} m/s)`,
          `Fuel left ${state.fuel.toFixed(0)} L   Damage ${Math.round(state.damage * 100)}%`,
        ], 5000 - elapsed * 8 + grade.points * 1.5 - state.damage * 2000);
      } else if (landed && (landed !== 'landed' || surveyed.size < BEACONS.length) && state.time > 30) {
        finish('failed', 'Patrol incomplete', [`Landed with ${BEACONS.length - surveyed.size} beacons unsurveyed.`], 0);
      }
    };
  } else if (id === 'deadstick') {
    const gull = airfield('gull');
    game.placeAir(-6200, 560, -300, 300, 46);
    state.fuel = 0;
    state.throttle = 0;
    state.gearDown = false;
    state.gearPosition = 0;
    mission.status = () => [
      'Engine failed: glide to any runway',
      `Best glide ~120 km/h   Height ${Math.round(state.agl)} m AGL`,
      `Nearest: ${nearestRunway(state).name} ${(nearestRunway(state).distance / 1000).toFixed(1)} km`,
    ];
    mission.step = (from, dt) => {
      elapsed += dt;
      state.fuel = 0;
      const nearest = nearestRunway(state);
      const threshold = runwayThreshold(nearest.airfield);
      mission.target = { x: threshold.x, y: nearest.airfield.elevation + 5, z: threshold.z, label: nearest.name };
      if (crashCheck()) return;
      if (state.onGround && state.groundSpeed < 1.5) {
        const strip = runwayAt(state.position.x, state.position.z);
        if (strip) {
          const grade = gradeLanding(state.lastTouchdown, strip.id);
          finish('complete', 'Deadstick landing', [
            `Glided to ${strip.name} in ${clock(elapsed)}`,
            `Landing: ${grade.label} (${state.lastTouchdown.sink.toFixed(1)} m/s)`,
            `Damage ${Math.round(state.damage * 100)}%`,
          ], 3000 + grade.points * 2 - state.damage * 2000);
        } else {
          finish('failed', 'Forced landing off-field', ['You walked away, but the K-2 is in a field.'], 400 - state.damage * 400);
        }
      }
    };
    void gull;
  } else {
    game.lineUp(airfield('kestrel'));
    state.fuel = AIRCRAFT.fuelCapacity;
    mission.status = () => ['Explore the archipelago', `Flight time ${clock(elapsed)}`, 'Three strips: KRF · GLP · PNH'];
    mission.step = (from, dt) => {
      elapsed += dt;
      mission.target = null;
      crashCheck();
    };
  }
  return mission;
}

/** Distance the remaining fuel would fly at the current ground speed and burn. */
function estimateRange(state) {
  const burn = AIRCRAFT.fuelBurnIdle + (AIRCRAFT.fuelBurnFull - AIRCRAFT.fuelBurnIdle) * state.throttle;
  return (state.fuel / burn) * Math.max(state.groundSpeed, 1);
}

/** The runway nearest the aircraft. */
function nearestRunway(state) {
  let best = null;
  for (const strip of AIRFIELDS) {
    const distance = Math.hypot(strip.x - state.position.x, strip.z - state.position.z);
    if (!best || distance < best.distance) best = { airfield: strip, name: strip.name, distance };
  }
  return best;
}

export { clock, headingVector };
