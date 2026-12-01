import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildManifest } from './manifest.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = join(root, 'public', 'models');

const dirNames = readdirSync(modelsDir).filter((n) => statSync(join(modelsDir, n)).isDirectory());
const filesByDir = Object.fromEntries(dirNames.map((d) => [d, readdirSync(join(modelsDir, d))]));
const manifest = buildManifest(dirNames, filesByDir);

writeFileSync(join(root, 'public', 'models.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`models.json: ${manifest.length} entries`);
