/**
 * Baut die Seite zum Hochladen in `dist/` (nur Dateien, die ins Netz gehören).
 *   node tools/build-site.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'dist');

const ITEMS = ['index.html', 'assets', 'fonts', 'vendor', 'LICENSES.md'];

function copy(from, to) {
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) copy(path.join(from, name), path.join(to, name));
  } else {
    fs.copyFileSync(from, to);
  }
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

let count = 0;
for (const item of ITEMS) {
  const src = path.join(root, item);
  if (!fs.existsSync(src)) throw new Error(`Fehlt: ${item}`);
  copy(src, path.join(out, item));
}

function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p);
    else count += 1;
  }
}
walk(out);

console.log(`dist/ fertig: ${count} Dateien. Diesen Ordner hochladen.`);
