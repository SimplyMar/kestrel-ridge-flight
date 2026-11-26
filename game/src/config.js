// Kestrel Ridge: every tuning number in one place, so the world, the aircraft and the missions
// read the same values. Units are metres, seconds, kilograms and radians unless a name says
// otherwise. Compass headings: 0 is north (-Z), 90 is east (+X).

export const WORLD = {
  size: 16000,          // the square of terrain, centred on the origin
  grid: 320,            // height samples per side (cells), so 50 m a cell
  seaLevel: 0,
  fogNear: 2500,
  fogFar: 11000,
};

export const PHYSICS = {
  step: 1 / 120,        // fixed simulation step
  gravity: 9.81,
  airDensity: 1.225,
};

/** The Kestrel K-2, a two-seat sport monoplane: the only aircraft, tuned to be lively but honest. */
export const AIRCRAFT = {
  name: 'Kestrel K-2',
  mass: 920,
  wingArea: 16,
  maxThrust: 5200,
  propMaxSpeed: 112,     // speed at which the propeller stops producing thrust
  cl0: 0.28,
  clPerRad: 5.0,
  clMax: 1.45,
  stallAlpha: 0.27,      // ~15.5 degrees
  flapLift: 0.45,
  cd0: 0.028,
  inducedK: 0.055,
  gearDrag: 0.012,
  flapDrag: 0.03,
  sideForce: 2.4,
  rollRate: 2.3,
  pitchRate: 1.05,
  yawRate: 0.55,
  controlResponse: 4.5,  // how quickly the rates follow the stick (1/s)
  pitchStability: 4.2,
  yawStability: 3.0,
  gearHeight: 1.55,      // wheel contact below the centre of mass
  rotateSpeed: 24,       // m/s, nose can lift on the runway
  rollingFriction: 0.025,
  brakeDecel: 6.5,
  fuelCapacity: 110,     // litres
  fuelBurnFull: 0.055,   // litres a second at full throttle
  fuelBurnIdle: 0.006,
  neverExceed: 98,       // m/s; beyond it the airframe takes damage
  maxG: 6.5,
};

/** Touchdown limits, shared by the flight model and the landing grade. */
export const LANDING = {
  maxSink: 4.2,          // m/s; beyond it the gear collapses
  firmSink: 2.4,         // m/s; beyond it the landing hurts the airframe
  maxBank: 0.21,         // ~12 degrees
  minPitch: -0.12,
  maxPitch: 0.3,
  maxSpeed: 52,          // m/s on touchdown
};

export const KMH = 3.6;

export const COLORS = {
  skyTop: 0x2f6fb4,
  skyHorizon: 0xbfd9ea,
  sun: 0xfff1cf,
  water: 0x2b86a8,
  hudGreen: '#9dffb0',
  hudAmber: '#ffc35a',
  hudRed: '#ff5a4d',
  panelGlow: '#ffb347',
};
