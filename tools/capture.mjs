// Development aid: render the game's screenshot scenes in headless Chrome and save them as JPEGs
// under screenshots/ (each at most 256 KiB, 1280x720).
//   node tools/capture.mjs [--only <name-fragment>]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBrowser, root, sleep } from './cdp.mjs';

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : '';
const maxBytes = 262144;
const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8')).filter((shot) => shot.name.includes(only));

const page = await openBrowser();
try {
  mkdirSync(join(root, 'screenshots'), { recursive: true });
  for (const shot of shots) {
    const started = Date.now();
    await page.send('Page.navigate', { url: page.base + shot.query });
    await sleep(300);
    if (!(await page.waitFor('window.__shotReady === true', 120000))) {
      console.log(`${shot.name}: page never signalled ready`);
      continue;
    }
    await sleep(400);
    let quality = 88;
    let bytes;
    do {
      bytes = await page.screenshot(quality);
      quality -= 6;
    } while (bytes.length > maxBytes && quality > 30);
    writeFileSync(join(root, 'screenshots', shot.name), bytes);
    console.log(`${shot.name}: ${bytes.length} bytes, quality ${quality + 6}, ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
} finally {
  page.close();
}
