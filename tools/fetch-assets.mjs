/**
 * Holt Schriften und Bibliotheken in `fonts/` und `vendor/`.
 * Die Dateien werden nicht im Repo gehalten (zusammen ~5 MB Binärdaten).
 *   node tools/fetch-assets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');

// Fester Stand von google/fonts, damit jede Person dieselben Schriften bekommt.
const FONTS_COMMIT = '97b86ff6f36da243cc5de16185f9e82eebec2970';
const FONTS = [
  ['alexbrush', 'AlexBrush-Regular.ttf'],
  ['allura', 'Allura-Regular.ttf'],
  ['cookie', 'Cookie-Regular.ttf'],
  ['courgette', 'Courgette-Regular.ttf'],
  ['kaushanscript', 'KaushanScript-Regular.ttf'],
  ['greatvibes', 'GreatVibes-Regular.ttf'],
  ['italianno', 'Italianno-Regular.ttf'],
  ['lobstertwo', 'LobsterTwo-Regular.ttf'],
  ['lobstertwo', 'LobsterTwo-Italic.ttf', 'lobstertwo-italic'],
  ['marckscript', 'MarckScript-Regular.ttf'],
  ['nothingyoucoulddo', 'NothingYouCouldDo.ttf'],
  ['pacifico', 'Pacifico-Regular.ttf'],
  ['parisienne', 'Parisienne-Regular.ttf'],
  ['pinyonscript', 'PinyonScript-Regular.ttf'],
  ['playball', 'Playball-Regular.ttf'],
  ['sacramento', 'Sacramento-Regular.ttf'],
];

// Dateien kommen aus den Paketen, die package-lock.json festnagelt.
const VENDOR = [
  ['three/build/three.module.js', 'vendor/three.module.js'],
  ['three/build/three.core.js', 'vendor/three.core.js'],
  ['three/examples/jsm/controls/OrbitControls.js', 'vendor/OrbitControls.js'],
  ['opentype.js/dist/opentype.mjs', 'vendor/opentype.mjs'],
  ['earcut/src/earcut.js', 'vendor/earcut.js'],
  ['three/LICENSE', 'vendor/licenses/three-LICENSE.txt'],
  ['opentype.js/LICENSE', 'vendor/licenses/opentype-LICENSE.txt'],
  ['earcut/LICENSE', 'vendor/licenses/earcut-LICENSE.txt'],
];

function write(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  write(file, Buffer.from(await res.arrayBuffer()));
}

for (const [pkgPath, target] of VENDOR) {
  const src = path.join(root, 'node_modules', pkgPath);
  if (!fs.existsSync(src)) {
    throw new Error(`Fehlt: node_modules/${pkgPath}. Zuerst "npm ci" ausführen.`);
  }
  write(path.join(root, target), fs.readFileSync(src));
  console.log(`vendor/ ← ${pkgPath}`);
}

for (const [dir, file, licenseName] of FONTS) {
  const base = `https://raw.githubusercontent.com/google/fonts/${FONTS_COMMIT}/ofl/${dir}`;
  await download(`${base}/${file}`, path.join(root, 'fonts', file));
  await download(`${base}/OFL.txt`, path.join(root, 'fonts', 'licenses', `${licenseName || dir}-OFL.txt`));
  console.log(`fonts/ ← ${dir}/${file}`);
}

console.log('Schriften und Bibliotheken sind bereit.');
