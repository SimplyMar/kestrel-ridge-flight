// The Kestrel Air Service contracts. Each has a client, a fee, a par time, its own sky and its
// own pressure. Ridge Run is a timed ring rally through the mountains and home. Island Mail
// crosses the strait into a headwind on 20 litres. Ridge Patrol surveys four beacons and ends on
// a short dirt strip high in the hills. Deadstick starts with a dead engine over the sea. Free
// Flight has no goal. A running contract reads the flight each step, keeps its objective
// checklist and radio calls for the HUD, points the HUD at the next target, and writes the flight
// log when the sortie ends: grade, stats, and a ledger of the credits earned.
import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT, LANDING } from './config.js';
import { contractFuel } from './hangar.js';
import { AIRFIELDS, BEACONS, runwayAt, runwayLocal, runwayThreshold } from './places.js';
import { createMarkerColumn, createRingCourse, crossedRing, passedRing } from './rings.js';

const airfield = (id) => AIRFIELDS.find((a) => a.id === id);
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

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

/** Letter grade and medal for a score against the contract's par score. */
export function gradeScore(score, parScore, complete) {
  if (!complete) return { letter: 'F', medal: 'none' };
  const ratio = score / parScore;
  if (ratio >= 1.12) return { letter: 'S', medal: 'gold' };
  if (ratio >= 1) return { letter: 'A', medal: 'gold' };
  if (ratio >= 0.82) return { letter: 'B', medal: 'silver' };
  if (ratio >= 0.62) return { letter: 'C', medal: 'bronze' };
  return { letter: 'D', medal: 'none' };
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

/** The contracts on the dispatch board. */
export const MISSIONS = [
  {
    id: 'ridge-run',
    title: 'Ridge Run',
    client: 'Marshal Teo Varga · Kestrel Air Rally',
    tag: 'Ring rally · timed',
    summary: '13 gates over the northern saddle and through the twin-peak valley, then a full-stop landing at Kestrel Field. A missed gate costs 10 s.',
    difficulty: 2,
    pay: 450,
    par: 390,
    parScore: 4000,
    sky: 'golden',
    route: 'rings',
  },
  {
    id: 'island-mail',
    title: 'Island Mail',
    client: 'Postmistress Ada Lund · Gull Point Post',
    tag: 'Delivery · 20 L · headwind',
    summary: 'Forty letters and a crate of seedlings from Gull Point to Kestrel Field, across the strait into a 9 m/s south-westerly with 20 litres in the tank.',
    difficulty: 2,
    pay: 380,
    par: 230,
    parScore: 3700,
    sky: 'sunset',
    route: ['gull', 'kestrel'],
  },
  {
    id: 'ridge-patrol',
    title: 'Ridge Patrol',
    client: 'Ranger Tomas Brell · Fire Watch',
    tag: 'Survey · 4 masts · dirt strip',
    summary: 'Low passes over four survey masts, under 250 m above each, then land on the 620 m dirt strip at Pine Hollow, 330 m up in the hills.',
    difficulty: 3,
    pay: 520,
    par: 430,
    parScore: 4000,
    sky: 'morning',
    route: 'beacons',
  },
  {
    id: 'deadstick',
    title: 'Deadstick',
    client: 'Captain Ines Kell · check ride',
    tag: 'Glide · engine failure · storm',
    summary: 'The engine quits at 560 m over the open sea, nose away from land, with a storm coming in. Trade height for distance and glide to any runway.',
    difficulty: 3,
    pay: 300,
    par: 0,
    parScore: 4600,
    sky: 'storm',
    route: ['sea', 'kestrel'],
  },
  {
    id: 'free-flight',
    title: 'Free Flight',
    client: 'Day off · no client',
    tag: 'Explore · full tanks',
    summary: 'No clock and no fee. Tour the archipelago, practise landings on all three strips and find the Gull Point lighthouse.',
    difficulty: 1,
    pay: 0,
    par: 0,
    parScore: Infinity,
    sky: 'noon',
    route: null,
  },
];

/** The deadstick start point, shared by the contract and the dispatch map. */
export const DEADSTICK_START = { x: -6200, y: 560, z: -300, heading: 300 };

/**
 * Start a contract: places the aircraft, sets fuel and wind, builds its markers and returns the
 * running mission. `game` supplies the scene, height field, aircraft state, hangar and placement.
 */
export function startMission(id, game) {
  const { scene, field, state, hangar } = game;
  const definition = MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
  const wind = new THREE.Vector3();
  const disposers = [];
  const radioQueue = [];
  let elapsed = 0;
  let outcome = null;

  const mission = {
    id: definition.id,
    title: definition.title,
    definition,
    wind,
    target: null,
    radio: null,
    elapsed: () => elapsed,
    outcome: () => outcome,
    objectives: () => [],
    progress: () => '',
    step: () => {},
    dispose() {
      for (const dispose of disposers) dispose();
    },
  };

  /** Queue a radio call: shown on the HUD from `at` seconds into the sortie. */
  const radio = (from, text, at = elapsed) => radioQueue.push({ from, text, at });
  const updateRadio = () => {
    while (radioQueue.length && radioQueue[0].at <= elapsed) {
      const call = radioQueue.shift();
      mission.radio = { from: call.from, text: call.text, since: elapsed };
    }
    if (mission.radio && elapsed - mission.radio.since > 9 && !mission.radio.pinned) mission.radio = null;
  };

  /** Close the sortie once with its flight log: stats, grade, medal and the credits ledger. */
  const finish = (result, title, reasons, score, stats = []) => {
    if (outcome) return;
    const complete = result === 'complete';
    const rounded = Math.max(0, Math.round(score));
    const grade = gradeScore(rounded, definition.parScore, complete);
    const ledger = [];
    if (complete && definition.pay > 0) {
      ledger.push({ label: `Fee · ${definition.client.split(' · ')[0]}`, amount: definition.pay });
      const bonus = { S: 0.6, A: 0.4, B: 0.2, C: 0.1 }[grade.letter] ?? 0;
      if (bonus > 0) ledger.push({ label: `Grade ${grade.letter} bonus`, amount: Math.round(definition.pay * bonus) });
      if (definition.par && elapsed < definition.par) ledger.push({ label: 'Under par', amount: Math.round((definition.par - elapsed) * 2) });
    }
    if (state.damage > 0.01) ledger.push({ label: 'Hangar repairs', amount: -Math.round(state.damage * 400) });
    const credits = ledger.reduce((sum, item) => sum + item.amount, 0);
    outcome = { result, title, reasons, score: rounded, time: elapsed, par: definition.par, grade: grade.letter, medal: grade.medal, stats, ledger, credits, touchdown: state.lastTouchdown };
  };

  const crashCheck = () => {
    if (state.crashed) finish('failed', 'Crashed', [state.crashReason], 0, [{ label: 'Cause', value: state.crashReason }]);
    return state.crashed;
  };

  const touchdownStats = (targetId) => {
    const touchdown = state.lastTouchdown;
    const grade = gradeLanding(touchdown, targetId);
    return {
      grade,
      stats: [
        { label: 'Touchdown', value: touchdown ? `${touchdown.sink.toFixed(1)} m/s` : '-', note: grade.label },
        { label: 'Centreline', value: touchdown && touchdown.centreline !== null ? `${touchdown.centreline.toFixed(1)} m` : '-', note: 'off centre' },
      ],
    };
  };

  if (id === 'ridge-run') {
    const home = airfield('kestrel');
    game.lineUp(home);
    state.fuel = contractFuel(hangar, 66);
    const rings = planRidgeRun(field);
    const course = createRingCourse(scene, rings);
    disposers.push(() => course.dispose());
    let next = 0;
    let missed = 0;
    mission.rings = rings;
    mission.course = course;
    radio('TEO · RALLY', 'Thirteen gates. The clock starts when the brakes come off.', 0.5);
    /** Jump the course forward (used to stage screenshots): gates before `index` count as cleared. */
    mission.skipTo = (index, seconds) => {
      for (let ring = 0; ring < index; ring += 1) course.meshes[ring].state = 'cleared';
      next = index;
      elapsed = seconds;
    };
    mission.objectives = () => [
      { text: 'Take off from Kestrel Field', done: state.hasFlown },
      { text: `Fly the gates  ${Math.min(next, rings.length)}/${rings.length}`, done: next >= rings.length },
      { text: 'Full stop on runway 09/27', done: outcome?.result === 'complete' },
    ];
    mission.progress = () => `${clock(elapsed)} / par ${clock(definition.par)}${missed ? `  +${missed * 10}s` : ''}`;
    mission.step = (from, dt, time, events, effects, audio, hud) => {
      elapsed += dt;
      updateRadio();
      course.update(time, next);
      if (crashCheck()) return;
      if (next < rings.length) {
        const ring = rings[next];
        mission.target = { x: ring.x, y: ring.y, z: ring.z, label: `Gate ${next + 1}` };
        if (crossedRing(ring, from, state.position)) {
          course.meshes[next].state = 'cleared';
          effects.ringBurst(new THREE.Vector3(ring.x, ring.y, ring.z));
          audio.ring();
          next += 1;
          hud.say(next === rings.length ? 'All gates clear' : `Gate ${next} ✓`, '#9dffb0', 1.6);
          if (next === 6) radio('TEO · RALLY', 'Gate 7 is the valley between the twins. Stay low and fast.');
          if (next === rings.length) radio('TEO · RALLY', 'Last gate! Bring her home to runway 09.');
        } else if (passedRing(ring, state.position)) {
          course.meshes[next].state = 'missed';
          missed += 1;
          next += 1;
          hud.say(`Missed gate ${next}: +10 s`, '#ff5a4d', 2);
        }
      } else {
        const threshold = runwayThreshold(home);
        mission.target = { x: threshold.x, y: home.elevation + 5, z: threshold.z, label: 'Kestrel Field' };
      }
      const landed = landingOutcome(state, 'kestrel');
      if (landed === 'landed' && next >= rings.length) {
        const total = elapsed + missed * 10;
        const { grade, stats } = touchdownStats('kestrel');
        finish('complete', 'Rally finished', [], 3000 + (definition.par - total) * 8 + grade.points + (rings.length - missed) * 20 - 260 - state.damage * 1500, [
          { label: 'Course time', value: clock(total), note: `par ${clock(definition.par)}` },
          { label: 'Gates', value: `${rings.length - missed}/${rings.length}`, note: missed ? `+${missed * 10} s` : 'clean' },
          ...stats,
          { label: 'Fuel left', value: `${state.fuel.toFixed(0)} L`, note: 'of 66' },
          { label: 'Damage', value: `${Math.round(state.damage * 100)}%`, note: state.damage < 0.05 ? 'airframe fine' : 'repairs due' },
        ]);
      } else if (landed && landed !== 'landed') {
        finish('failed', 'Out-landing', ['You stopped away from Kestrel Field before finishing the course.'], 0);
      } else if (landed === 'landed' && next < rings.length && elapsed > 30) {
        finish('failed', 'Rally abandoned', [`Landed with ${rings.length - next} gates still to fly.`], 0);
      }
    };
  } else if (id === 'island-mail') {
    const origin = airfield('gull');
    const destination = airfield('kestrel');
    game.lineUp(origin);
    const load = contractFuel(hangar, 20);
    state.fuel = load;
    wind.set(6.4, 0, -6.4); // from the south-west, blowing north-east: a headwind all the way
    const marker = createMarkerColumn(scene, destination.x, destination.elevation, destination.z, 60, 0xffb347);
    disposers.push(() => marker.dispose());
    let warnedFuel = false;
    let calledFinal = false;
    radio('ADA · GULL POST', 'Forty letters and the seedlings for Harbourtown. Mind the fuel, love.', 0.5);
    mission.skipTo = (index, seconds) => {
      elapsed = seconds;
    };
    mission.objectives = () => [
      { text: 'Take off from Gull Point', done: state.hasFlown },
      { text: 'Cross the strait', done: state.position.x < 1500 },
      { text: 'Land at Kestrel Field', done: outcome?.result === 'complete' },
    ];
    mission.progress = () => `${clock(elapsed)} / par ${clock(definition.par)}`;
    mission.step = (from, dt, time) => {
      elapsed += dt;
      updateRadio();
      // The light column guides you across the strait; on final it fades so the runway stays clear.
      const toField = Math.hypot(state.position.x - destination.x, state.position.z - destination.z);
      marker.setActive(toField > 1800, time);
      marker.column.visible = toField > 1300;
      if (!warnedFuel && state.fuel < load * 0.3 && toField > 3000) {
        warnedFuel = true;
        radio('WREN · DISPATCH', 'You are thin on fuel. Throttle back to 60 and hold your height.');
      }
      if (!calledFinal && toField < 3200) {
        calledFinal = true;
        radio('KESTREL TOWER', 'Runway 09, wind 220 at 9, cleared to land.');
      }
      const threshold = runwayThreshold(destination);
      mission.target = { x: threshold.x, y: destination.elevation + 5, z: threshold.z, label: 'Kestrel Field' };
      if (crashCheck()) return;
      const landed = landingOutcome(state, 'kestrel');
      if (landed === 'landed') {
        const { grade, stats } = touchdownStats('kestrel');
        finish('complete', 'Mail delivered', [], 2500 + (definition.par - elapsed) * 8 + grade.points + state.fuel * 40 - state.damage * 1500, [
          { label: 'Flight time', value: clock(elapsed), note: `par ${clock(definition.par)}` },
          ...stats,
          { label: 'Fuel left', value: `${state.fuel.toFixed(1)} L`, note: `of ${load.toFixed(0)}` },
          { label: 'Headwind', value: '9 m/s', note: 'from 220°' },
          { label: 'Damage', value: `${Math.round(state.damage * 100)}%`, note: state.damage < 0.05 ? 'airframe fine' : 'repairs due' },
        ]);
      } else if (landed === 'wrong-field' || landed === 'off-field') {
        finish('failed', 'Mail not delivered', [landed === 'off-field' ? 'You stopped away from any runway.' : 'You landed at the wrong airstrip.'], 0);
      }
    };
  } else if (id === 'ridge-patrol') {
    const home = airfield('kestrel');
    const strip = airfield('pine');
    game.lineUp(home);
    state.fuel = contractFuel(hangar, 55);
    wind.set(3, 0, -2);
    const surveyed = new Set();
    const markers = BEACONS.map((beacon) => {
      const marker = createMarkerColumn(scene, beacon.x, field.heightAt(beacon.x, beacon.z), beacon.z, 300, 0xff5a40);
      disposers.push(() => marker.dispose());
      return marker;
    });
    const stripMarker = createMarkerColumn(scene, strip.x, strip.elevation, strip.z, 70, 0xffb347);
    disposers.push(() => stripMarker.dispose());
    radio('TOMAS · FIRE WATCH', 'Four masts on the ridge. Low passes, under 250 m above each.', 0.5);
    mission.objectives = () => [
      ...BEACONS.map((beacon) => ({ text: `Survey ${beacon.name}`, done: surveyed.has(beacon.id) })),
      { text: 'Land at Pine Hollow', done: outcome?.result === 'complete' },
    ];
    mission.progress = () => `${clock(elapsed)} / par ${clock(definition.par)}`;
    mission.step = (from, dt, time, events, effects, audio, hud) => {
      elapsed += dt;
      updateRadio();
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
          if (surveyed.size === BEACONS.length) radio('TOMAS · FIRE WATCH', 'Survey is in. Pine Hollow is short and uphill: full flaps.');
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
        const { grade, stats } = touchdownStats('pine');
        finish('complete', 'Patrol complete', [], 3000 + (definition.par - elapsed) * 6 + grade.points * 1.2 - state.damage * 2000, [
          { label: 'Patrol time', value: clock(elapsed), note: `par ${clock(definition.par)}` },
          { label: 'Masts', value: `${surveyed.size}/${BEACONS.length}`, note: 'surveyed' },
          ...stats,
          { label: 'Fuel left', value: `${state.fuel.toFixed(0)} L`, note: 'of 55' },
          { label: 'Damage', value: `${Math.round(state.damage * 100)}%`, note: state.damage < 0.05 ? 'airframe fine' : 'repairs due' },
        ]);
      } else if (landed && (landed !== 'landed' || surveyed.size < BEACONS.length) && state.time > 30) {
        finish('failed', 'Patrol incomplete', [`Landed with ${BEACONS.length - surveyed.size} masts unsurveyed.`], 0);
      }
    };
  } else if (id === 'deadstick') {
    game.placeAir(DEADSTICK_START.x, DEADSTICK_START.y, DEADSTICK_START.z, DEADSTICK_START.heading, 46);
    state.fuel = 0;
    state.throttle = 0;
    state.gearDown = false;
    state.gearPosition = 0;
    wind.set(2, 0, 4);
    radio('INES · CHECK RIDE', 'Engine is gone. Best glide is 120 km/h. Pick your field now.', 0.3);
    mission.objectives = () => [
      { text: 'Turn back toward land', done: Math.abs(((state.heading - 90 + 540) % 360) - 180) < 60 || state.position.x > -4000 },
      { text: 'Reach a runway', done: Boolean(runwayAt(state.position.x, state.position.z)) },
      { text: 'Stop in one piece', done: outcome?.result === 'complete' },
    ];
    mission.progress = () => `${Math.round(state.agl)} m to lose · ${(nearestRunway(state).distance / 1000).toFixed(1)} km`;
    mission.step = (from, dt) => {
      elapsed += dt;
      updateRadio();
      state.fuel = 0;
      const nearest = nearestRunway(state);
      const threshold = runwayThreshold(nearest.airfield);
      mission.target = { x: threshold.x, y: nearest.airfield.elevation + 5, z: threshold.z, label: nearest.name };
      if (crashCheck()) return;
      if (state.onGround && state.groundSpeed < 1.5) {
        const strip = runwayAt(state.position.x, state.position.z);
        if (strip) {
          const { grade, stats } = touchdownStats(strip.id);
          finish('complete', 'Deadstick landing', [], 3000 + grade.points * 2 - state.damage * 2000, [
            { label: 'Glide time', value: clock(elapsed), note: `to ${strip.code}` },
            ...stats,
            { label: 'Damage', value: `${Math.round(state.damage * 100)}%`, note: state.damage < 0.05 ? 'airframe fine' : 'repairs due' },
          ]);
        } else {
          finish('failed', 'Forced landing off-field', ['You walked away, but the K-2 is in a field.'], 0);
        }
      }
    };
  } else {
    game.lineUp(airfield('kestrel'));
    state.fuel = AIRCRAFT.fuelCapacity;
    mission.objectives = () => [{ text: 'Explore the archipelago', done: false }, { text: 'Three strips: KRF · GLP · PNH', done: false }];
    mission.progress = () => clock(elapsed);
    mission.step = (from, dt) => {
      elapsed += dt;
      updateRadio();
      mission.target = null;
      crashCheck();
    };
  }
  return mission;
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
