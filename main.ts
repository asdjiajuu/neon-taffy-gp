// Neon Taffy GP entry point.
//
// Copies game/ and screenshots/ into the output directory
// ($MAKEFUN_OUTPUT_DIR, default /output) in sorted order with normalised
// permissions, then writes dossier.json with the vendored make.fun
// library. Nothing time-based is written, so two runs over the same
// repository produce byte-identical output.

import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

// The caps the bounty scorer applies; mirrored so the dossier shipped
// here is the dossier it recomputes.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function relaxPermissions(path: string): void {
  try {
    chmodSync(path, 0o644);
  } catch {
    // Some output mounts refuse chmod; the bytes still count.
  }
}

function copyTree(fromDir: string, toDir: string): number {
  let copied = 0;
  mkdirSync(toDir, { recursive: true });
  for (const name of readdirSync(fromDir).sort()) {
    const from = join(fromDir, name);
    const to = join(toDir, name);
    if (statSync(from).isDirectory()) {
      copied += copyTree(from, to);
    } else {
      copyFileSync(from, to);
      relaxPermissions(to);
      copied += 1;
    }
  }
  return copied;
}

function main(): void {
  mkdirSync(outputDir, { recursive: true });
  let total = 0;
  for (const part of ['game', 'screenshots']) {
    const source = join(here, part);
    if (!existsSync(source)) {
      throw new Error(`missing ${part}/ next to main.ts`);
    }
    total += copyTree(source, join(outputDir, part));
  }
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, buildDossier(outputDir, CAPS));
  relaxPermissions(dossierPath);
  console.log(`neon-taffy-gp: copied ${total} files, dossier written to ${dossierPath}`);
}

main();
