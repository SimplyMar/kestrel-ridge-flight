// The named places of the Kestrel archipelago: its airstrips and landmarks. The height field
// flattens the ground under each strip, the scenery builds them, and the missions fly between
// them. Positions are world metres (x east, z south); headings are compass degrees.

export const AIRFIELDS = [
  {
    id: 'kestrel',
    name: 'Kestrel Field',
    code: 'KRF',
    x: -2300,
    z: 1700,
    heading: 90,
    length: 1400,
    width: 36,
    elevation: 34,
    paved: true,
    lights: true,
  },
  {
    id: 'gull',
    name: 'Gull Point',
    code: 'GLP',
    x: 5150,
    z: -4150,
    heading: 20,
    length: 760,
    width: 26,
    elevation: 18,
    paved: true,
    lights: true,
  },
  {
    id: 'pine',
    name: 'Pine Hollow',
    code: 'PNH',
    x: 1250,
    z: -1500,
    heading: 145,
    length: 620,
    width: 22,
    elevation: 330,
    paved: false,
    lights: false,
  },
];

/** Survey beacons for the Ridge Patrol mission, set on peaks and headlands. */
export const BEACONS = [
  { id: 'north-cape', name: 'North Cape', x: -900, z: -4300 },
  { id: 'twin-peaks', name: 'Twin Peaks', x: 1250, z: 300 },
  { id: 'eagle-saddle', name: 'Eagle Saddle', x: 2700, z: -300 },
  { id: 'south-bluff', name: 'South Bluff', x: 300, z: 3900 },
];

export const LIGHTHOUSE = { x: 5900, z: -4700 };

export const VILLAGES = [
  { name: 'Harbourtown', x: -3300, z: 2700, houses: 26, radius: 340 },
  { name: 'Gull Point', x: 4700, z: -3700, houses: 12, radius: 220 },
  { name: 'Millbrook', x: -500, z: 1300, houses: 14, radius: 260 },
];

/** Unit vector along a compass heading, in world x/z. */
export function headingVector(headingDegrees) {
  const radians = (headingDegrees * Math.PI) / 180;
  return { x: Math.sin(radians), z: -Math.cos(radians) };
}

/**
 * Where a world point sits relative to a runway: `along` from its centre in the runway's heading
 * direction and `across` to its right, both in metres.
 */
export function runwayLocal(airfield, x, z) {
  const dir = headingVector(airfield.heading);
  const dx = x - airfield.x;
  const dz = z - airfield.z;
  return { along: dx * dir.x + dz * dir.z, across: dx * -dir.z + dz * dir.x };
}

/** The airfield whose runway surface holds the point, or null. */
export function runwayAt(x, z) {
  for (const airfield of AIRFIELDS) {
    const local = runwayLocal(airfield, x, z);
    if (Math.abs(local.along) <= airfield.length / 2 && Math.abs(local.across) <= airfield.width / 2) return airfield;
  }
  return null;
}

/** World position of a runway's threshold at the end you land from (approaching along its heading). */
export function runwayThreshold(airfield) {
  const dir = headingVector(airfield.heading);
  return { x: airfield.x - dir.x * (airfield.length / 2), z: airfield.z - dir.z * (airfield.length / 2) };
}
