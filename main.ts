// Kestrel Ridge hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ (index.html, its ES modules under game/src and a
// vendored three.js build under game/vendor). This program copies game/ and screenshots/ from the
// repository into the grader's /output folder and writes /output/dossier.json with the kit's
// unchanged makefun-game library. It does nothing else, so both grader runs write the same bytes.
//
// Locally, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Copy one folder of the repository into the output folder, if it exists. */
function copyFolder(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
copyFolder('game');
copyFolder('screenshots');

// The scorer's caps (the kit's reference gate): at most 4 screenshots of 256 KiB each, 993 files
// and 48 MiB under game/, and a 160 KiB source text in the dossier.
const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
