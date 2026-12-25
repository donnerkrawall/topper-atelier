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
  ['clipper-lib/clipper.js', 'vendor/clipper.js'],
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

/**
 * clipper-lib ist ein klassisches Skript (CommonJS oder globales Objekt).
 * Für die Seite wird daraus ein ES-Modul: die Umgebungserkennung fällt weg,
 * ClipperLib wird am Ende exportiert. Der Rest bleibt unverändert.
 */
export function clipperESM(src) {
  const start = '(function ()\n{\n\t"use strict";\n\tvar ClipperLib = {};';
  const env =
    "\tvar isNode = false;\n\tif (typeof module !== 'undefined' && module.exports)\n\t{\n\t\tmodule.exports = ClipperLib;\n\t\tisNode = true;\n\t}\n\telse\n\t{\n\t\tif (typeof define === 'function' && define.amd) {\n\t\t\tdefine(ClipperLib);\n\t\t}\n\t\tif (typeof (document) !== \"undefined\") window.ClipperLib = ClipperLib;\n\t\telse self['ClipperLib'] = ClipperLib;\n\t}\n";
  if (!src.includes(start) || !src.includes(env)) throw new Error('clipper-lib: Aufbau unerwartet');
  let out = src.replace(
    start,
    'const ClipperLib = (function ()\n{\n\t"use strict";\n\tvar ClipperLib = {};'
  );
  out = out.replace(env, '\tvar isNode = true; // ES-Modul: kein CommonJS/AMD und kein globales Objekt\n');
  const end = out.lastIndexOf('})();');
  if (end < 0) throw new Error('clipper-lib: Ende unerwartet');
  return out.slice(0, end) + '\treturn ClipperLib;\n})();\n\nexport default ClipperLib;\n';
}

const isMain = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isMain) {
  for (const [pkgPath, target] of VENDOR) {
    const src = path.join(root, 'node_modules', pkgPath);
    if (!fs.existsSync(src)) {
      throw new Error(`Fehlt: node_modules/${pkgPath}. Zuerst "npm ci" ausführen.`);
    }
    const data = fs.readFileSync(src);
    write(path.join(root, target), pkgPath === 'clipper-lib/clipper.js' ? Buffer.from(clipperESM(data.toString('utf8'))) : data);
    console.log(`vendor/ ← ${pkgPath}`);
  }

  for (const [dir, file, licenseName] of FONTS) {
    const base = `https://raw.githubusercontent.com/google/fonts/${FONTS_COMMIT}/ofl/${dir}`;
    await download(`${base}/${file}`, path.join(root, 'fonts', file));
    await download(`${base}/OFL.txt`, path.join(root, 'fonts', 'licenses', `${licenseName || dir}-OFL.txt`));
    console.log(`fonts/ ← ${dir}/${file}`);
  }

  console.log('Schriften und Bibliotheken sind bereit.');
}
