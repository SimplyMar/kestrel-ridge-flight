// Kestrel Ridge: wires the world, the aircraft, the cameras, the HUD, the sound and the missions
// into one game loop. The simulation runs at a fixed 120 Hz; drawing runs at the display's rate.
// ?shot=<name>&seed=<n> stages one of the screenshot scenes instead of the title screen.
import * as THREE from '../vendor/three.module.min.js';
import { AIRCRAFT, PHYSICS } from './config.js';
import { createAircraftModel, poseAircraft } from './aircraft-model.js';
import { createAudio } from './audio.js';
import { createCameraRig } from './camera-rig.js';
import { createEffects } from './effects.js';
import { createAircraftState, placeAircraft, stepAircraft } from './flight-model.js';
import { createHeightfield } from './heightfield.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { MISSIONS, gradeLanding, startMission } from './missions.js';
import { AIRFIELDS, headingVector, runwayThreshold } from './places.js';
import { createScenery } from './scenery.js';
import { createScreens } from './screens.js';
import { stageShot } from './shots.js';
import { createClouds, createSky } from './sky.js';
import { createSea, createTerrainMesh } from './terrain-mesh.js';

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 1;
const shotName = params.get('shot');

const viewCanvas = document.getElementById('view');
const hudCanvas = document.getElementById('hud');
const renderer = new THREE.WebGLRenderer({ canvas: viewCanvas, antialias: true, preserveDrawingBuffer: Boolean(shotName) });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.4, 42000);

const field = createHeightfield(seed);
scene.add(createTerrainMesh(field, AIRFIELDS));
scene.add(createSea());
createSky(scene);
createClouds(scene, seed);
const scenery = createScenery(scene, field);
const aircraft = createAircraftModel();
scene.add(aircraft.root, aircraft.shadow);
const effects = createEffects(scene, seed);
const rig = createCameraRig(camera);
const hud = createHud(hudCanvas, field);
const input = createInput(viewCanvas);
const audio = createAudio();
const state = createAircraftState();

let mode = 'title';
let mission = null;
let missionId = MISSIONS[0].id;
let controls = { pitch: 0, roll: 0, yaw: 0 };
let accumulator = 0;
let outcomeTimer = 0;
let time = 0;
let last = performance.now();
const from = new THREE.Vector3();
const wind = new THREE.Vector3();
const projected = new THREE.Vector3();
const cameraSpace = new THREE.Vector3();

/** Clear everything a previous sortie left on the aircraft. */
function resetAircraft() {
  state.damage = 0;
  state.crashed = false;
  state.crashReason = '';
  state.time = 0;
  state.hasFlown = false;
  state.lastTouchdown = null;
  state.brakes = false;
  state.flaps = 0;
  state.throttle = 0;
  state.engineRpm = 0;
  state.fuel = AIRCRAFT.fuelCapacity;
}

/** The game services the missions and the screenshot stager use. */
const game = {
  scene,
  field,
  state,
  /** Park the aircraft at the start of a runway, ready for take-off. */
  lineUp(airfield) {
    const threshold = runwayThreshold(airfield);
    const dir = headingVector(airfield.heading);
    const x = threshold.x + dir.x * 40;
    const z = threshold.z + dir.z * 40;
    placeAircraft(state, x, field.heightAt(x, z) + AIRCRAFT.gearHeight, z, airfield.heading, 0, 0, 0, field);
    state.onGround = true;
    state.gearDown = true;
    state.gearPosition = 1;
    state.engineRpm = 650;
  },
  /** Put the aircraft in the air at a point, heading and speed, gear up. */
  placeAir(x, y, z, heading, speed, pitch = 0, bank = 0) {
    placeAircraft(state, x, y, z, heading, speed, pitch, bank, field);
    state.onGround = false;
    state.hasFlown = true;
    state.gearDown = false;
    state.gearPosition = 0;
    state.throttle = 0.7;
    state.engineRpm = 2100;
  },
  get mission() {
    return mission;
  },
  startSortie,
  showTitle,
  /** Show the debrief for a finished sortie straight away. */
  showDebriefFor(outcome) {
    mode = 'debrief';
    screens.showDebrief(missionId, mission.title, outcome);
  },
  rig,
  hud,
  effects,
  audio,
  camera,
};

const screens = createScreens({
  start: (id) => startSortie(id),
  resume: () => setMode('flying'),
  restart: () => startSortie(missionId),
  board: () => showTitle(),
});

function setMode(next) {
  mode = next;
  if (next === 'flying') screens.hide();
}

/** Begin a mission from its start position. */
function startSortie(id) {
  if (mission) mission.dispose();
  effects.clear();
  resetAircraft();
  missionId = id;
  mission = startMission(id, game);
  if (rig.mode !== 'cockpit') rig.mode = 'chase';
  rig.snap(state);
  outcomeTimer = 0;
  accumulator = 0;
  setMode('flying');
  audio.start();
  const definition = MISSIONS.find((m) => m.id === id);
  hud.say(definition.title.toUpperCase(), '#ffc35a', 3);
  screens.announce(`${definition.title}. ${definition.summary}`);
}

/** Back to the mission board, with the K-2 parked on Kestrel Field. */
function showTitle() {
  if (mission) mission.dispose();
  mission = null;
  effects.clear();
  resetAircraft();
  // Attract view: the K-2 banking over the west coast with the ridge behind it.
  game.placeAir(-2600, 260, 600, 60, 52, 0.06, 0.38);
  state.engineRpm = 2300;
  rig.mode = 'orbit';
  rig.orbitAngle = -1.4;
  rig.frame = { x: 4.5, y: 5.2 };
  mode = 'title';
  input.releaseMouse();
  screens.showTitle();
}

/** Keep the canvases the size of the window. */
function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  hudCanvas.width = width;
  hudCanvas.height = height;
}
window.addEventListener('resize', resize);
resize();

/** Map a world point to the screen for the HUD's objective pointer. */
function project(point) {
  cameraSpace.set(point.x, point.y ?? state.position.y, point.z).applyMatrix4(camera.matrixWorldInverse);
  projected.set(point.x, point.y ?? state.position.y, point.z).project(camera);
  return {
    x: (projected.x * 0.5 + 0.5) * hudCanvas.width,
    y: (-projected.y * 0.5 + 0.5) * hudCanvas.height,
    visible: cameraSpace.z < 0,
  };
}

/** Gusts on top of the mission's steady wind, stronger low over the hills. */
function currentWind(t) {
  const base = mission ? mission.wind : wind.set(0, 0, 0);
  const strength = 0.6 + base.length() * 0.12 + (state.agl < 250 ? field.slopeAt(state.position.x, state.position.z) * 4 : 0);
  return wind.set(
    base.x + Math.sin(t * 0.73) * strength + Math.sin(t * 2.9) * strength * 0.3,
    Math.sin(t * 1.31 + 1) * strength * 0.35,
    base.z + Math.cos(t * 0.61) * strength + Math.sin(t * 3.7) * strength * 0.3,
  );
}

/** One-shot keys: gear, flaps, camera, pause, mute. */
function handleActions() {
  for (const action of input.takeActions()) {
    if (mode === 'flying') {
      if (action === 'gear' && !state.onGround) {
        state.gearDown = !state.gearDown;
        audio.gear();
        hud.say(state.gearDown ? 'Gear down' : 'Gear up', '#9dffb0', 1.2);
      } else if (action === 'flapsDown') state.flaps = Math.min(1, Math.round(state.flaps * 3 + 1) / 3);
      else if (action === 'flapsUp') state.flaps = Math.max(0, Math.round(state.flaps * 3 - 1) / 3);
      else if (action === 'camera') rig.toggle();
      else if (action === 'pause') {
        input.releaseMouse();
        mode = 'paused';
        screens.showPause(mission.title);
      } else if (action === 'mute') hud.say(audio.toggleMute() ? 'Sound off' : 'Sound on', '#9dffb0', 1.2);
    } else if (mode === 'paused' && action === 'pause') setMode('flying');
    else if (mode === 'debrief' && action === 'confirm') startSortie(missionId);
  }
}

/** React to what the flight model reported this frame. */
function handleEvents(events) {
  for (const event of events) {
    if (event.type === 'touchdown') {
      const touchdown = event.touchdown;
      effects.touchdown(state.position, touchdown.sink);
      audio.touchdown(touchdown.sink);
      if (state.time > 2) {
        const grade = gradeLanding(touchdown, touchdown.airfield);
        hud.say(`Touchdown ${touchdown.sink.toFixed(1)} m/s · ${grade.label}`, touchdown.sink < 2.4 ? '#9dffb0' : '#ffc35a', 2.5);
      }
    } else if (event.type === 'crash') {
      const water = event.reason.includes('sea');
      effects.explosion(state.position.clone(), state.velocity.clone().multiplyScalar(20), water);
      audio.crash(water);
      rig.crashView(state);
      hud.say(event.reason, '#ff5a4d', 4);
    } else if (event.type === 'stall') {
      hud.say('Stall! Nose down, add power', '#ff5a4d', 1.5);
    }
  }
}

function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  if (!shotName) time += dt;
  handleActions();

  if (mode === 'flying' && mission) {
    controls = input.controls(dt);
    state.throttle = Math.min(1, Math.max(0, state.throttle + input.throttleChange(dt)));
    state.brakes = input.brakes();
    from.copy(state.position);
    accumulator += dt;
    const events = [];
    while (accumulator >= PHYSICS.step) {
      events.push(...stepAircraft(state, controls, field, currentWind(state.time), PHYSICS.step));
      accumulator -= PHYSICS.step;
    }
    if (!state.onGround && !state.crashed) state.hasFlown = true;
    handleEvents(events);
    mission.step(from, dt, time, events, effects, audio, hud);
    effects.trail(state.position, state.velocity, state.damage, dt);
    const outcome = mission.outcome();
    if (outcome) {
      outcomeTimer += dt;
      if (outcomeTimer > (state.crashed ? 3.2 : 1.6)) {
        mode = 'debrief';
        input.releaseMouse();
        if (outcome.result === 'complete') audio.checkpoint();
        else audio.fail();
        if (!state.crashed) {
          rig.mode = 'orbit';
          rig.frame = { x: 8.5, y: 1 };
        }
        screens.showDebrief(missionId, mission.title, outcome);
      }
    }
  }

  poseAircraft(aircraft, state, controls, field, time, dt, rig.mode === 'cockpit');
  rig.update(state, dt, field, time);
  camera.updateMatrixWorld();
  scenery.update(time, camera.position, mission ? mission.wind : wind.set(2, 0, 1));
  effects.update(dt, field.heightAt);
  audio.update(state, mode === 'flying');
  renderer.render(scene, camera);

  if (mode === 'title' || mode === 'debrief') hudCanvas.getContext('2d').clearRect(0, 0, hudCanvas.width, hudCanvas.height);
  else {
    const focal = hudCanvas.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    hud.draw(state, mode === 'debrief' ? null : mission, rig.mode, project, time, focal);
  }
  requestAnimationFrame(frame);
}

// Handy from the browser console (and used by the automated smoke test): window.kestrel.state.
window.kestrel = { game, get mode() { return mode; } };

if (shotName) {
  stageShot(shotName, game);
  mode = shotName === 'title' ? 'title' : shotName === 'debrief' ? 'debrief' : 'shot';
  time = 12;
  let frames = 0;
  const settle = () => {
    frames += 1;
    if (frames > 8) window.__shotReady = true;
    else requestAnimationFrame(settle);
  };
  requestAnimationFrame(settle);
} else {
  showTitle();
}
requestAnimationFrame(frame);
