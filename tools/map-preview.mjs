// Development aid: print an ASCII map of the generated archipelago and a few height figures, so
// the island shape and the airstrip cuts can be checked without a browser.
//   node tools/map-preview.mjs [seed]
import { createHeightfield } from '../game/src/heightfield.js';
import { AIRFIELDS, BEACONS } from '../game/src/places.js';

const field = createHeightfield(Number(process.argv[2] ?? 1));
const columns = 96;
const rows = 48;
const ramp = ' .:-=+*#%@';
let land = 0;
let highest = -Infinity;
const lines = [];
for (let row = 0; row < rows; row += 1) {
  let line = '';
  for (let column = 0; column < columns; column += 1) {
    const x = -field.half + ((column + 0.5) / columns) * field.size;
    const z = -field.half + ((row + 0.5) / rows) * field.size;
    const height = field.heightAt(x, z);
    highest = Math.max(highest, height);
    if (height <= 0) line += '~';
    else {
      land += 1;
      line += ramp[Math.min(ramp.length - 1, Math.floor(height / 110))];
    }
  }
  lines.push(line);
}
for (const airfield of AIRFIELDS) {
  const column = Math.floor(((airfield.x + field.half) / field.size) * columns);
  const row = Math.floor(((airfield.z + field.half) / field.size) * rows);
  lines[row] = lines[row].slice(0, column) + airfield.code[0] + lines[row].slice(column + 1);
}
console.log(lines.join('\n'));
console.log(`land ${(100 * land / (columns * rows)).toFixed(1)}%  highest ${highest.toFixed(0)} m`);
for (const airfield of AIRFIELDS) {
  console.log(`${airfield.name}: ground ${field.heightAt(airfield.x, airfield.z).toFixed(1)} m, surface ${field.surfaceAt(airfield.x, airfield.z)}`);
}
for (const beacon of BEACONS) console.log(`${beacon.name}: ground ${field.heightAt(beacon.x, beacon.z).toFixed(0)} m`);
