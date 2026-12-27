// BotArena submission build — Node 22+ (runs directly: `node main.ts`).
// Copies game/, screenshots/ and dossier.json into /output.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root: string = dirname(fileURLToPath(import.meta.url));
const out: string = process.env.OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });

for (const dir of ['game', 'screenshots']) {
  const src = join(root, dir);
  if (!existsSync(src)) throw new Error(`missing required directory: ${dir}`);
  cpSync(src, join(out, dir), { recursive: true });
  console.log(`copied ${dir}/ -> ${join(out, dir)}/`);
}

const dossier = join(root, 'dossier.json');
if (!existsSync(dossier)) throw new Error('missing required file: dossier.json');
cpSync(dossier, join(out, 'dossier.json'));
console.log(`copied dossier.json -> ${join(out, 'dossier.json')}`);

console.log('BotArena submission written to', out);
