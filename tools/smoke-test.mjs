// Development aid: play the real game in headless Chrome with synthetic key presses (pick Ridge
// Run, throttle up, rotate, climb, gear up, switch cameras, pause) and report what the aircraft
// did, failing on any page exception. Saves a frame to .tmp/smoke-*.jpg at each stage.
//   node tools/smoke-test.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, root, sleep } from './cdp.mjs';

const page = await openBrowser({ port: 8124, debugPort: 9341 });
const out = join(root, '.tmp');
mkdirSync(out, { recursive: true });
const report = async (label) => {
  const s = await page.evaluate(`(() => { const s = window.kestrel.game.state; return { mode: window.kestrel.mode, kmh: Math.round(s.airspeed * 3.6), alt: Math.round(s.position.y), agl: Math.round(s.agl), onGround: s.onGround, gear: s.gearDown, throttle: +s.throttle.toFixed(2), crashed: s.crashed, reason: s.crashReason, heading: Math.round(s.heading), fuel: +s.fuel.toFixed(1), status: window.kestrel.game.mission ? [window.kestrel.game.mission.progress(), ...window.kestrel.game.mission.objectives().map((o) => (o.done ? '[x] ' : '[ ] ') + o.text)] : [] }; })()`);
  console.log(label.padEnd(16), JSON.stringify(s));
  writeFileSync(join(out, `smoke-${label}.jpg`), await page.screenshot(70));
  return s;
};
let failed = false;
try {
  await page.send('Page.navigate', { url: page.base });
  if (!(await page.waitFor("window.kestrel && window.kestrel.mode === 'title'", 90000))) throw new Error('title screen never appeared');
  await report('title');
  // Brief another contract first (the chart redraws), then fly Ridge Run from its card.
  await page.evaluate("document.querySelector('[data-mission=\"island-mail\"]').click()");
  await sleep(300);
  await page.evaluate("document.querySelector('[data-mission=\"ridge-run\"]').click()");
  await sleep(300);
  await page.evaluate("document.querySelector('[data-mission=\"ridge-run\"] .fly').click()");
  await sleep(500);
  await report('lined-up');
  // Headless Chrome renders in software, so game time runs slower than the wall clock: wait on
  // the aircraft's own state rather than fixed delays.
  await page.hold('KeyR', 4000);
  await page.waitFor('window.kestrel.game.state.airspeed * 3.6 > 105', 120000);
  const rolling = await report('take-off-roll');
  await page.key('KeyS', 'keyDown');
  await page.waitFor('!window.kestrel.game.state.onGround && window.kestrel.game.state.agl > 15', 120000);
  await page.key('KeyS', 'keyUp');
  await page.waitFor('window.kestrel.game.state.agl > 60', 120000);
  const climbing = await report('climb');
  await page.tap('KeyG');
  await page.tap('KeyC');
  await sleep(1500);
  await report('cockpit');
  await page.tap('KeyC');
  await page.hold('KeyD', 600);
  await sleep(2500);
  await report('turn');
  await page.tap('KeyP');
  await sleep(500);
  const paused = await report('paused');
  if (rolling.kmh < 60) throw new Error('aircraft did not accelerate on the runway');
  if (climbing.onGround || climbing.crashed) throw new Error('aircraft did not take off');
  if (paused.mode !== 'paused') throw new Error('pause did not open');
  if (page.problems.length) throw new Error(`page reported ${page.problems.length} problems`);
  console.log('SMOKE TEST PASSED');
} catch (error) {
  failed = true;
  console.log('SMOKE TEST FAILED:', error.message);
} finally {
  page.close();
}
process.exitCode = failed ? 1 : 0;
