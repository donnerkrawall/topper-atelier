/**
 * Prüfskript (nur Entwicklung):
 * 1. rendert alle Schriften als Kontaktbogen -> tmp/fonts.png
 * 2. prüft Geometrie: geschlossene Hülle (Kantenpaare), STL-Größe, Maße
 *
 *   node tools/check-fonts.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {
  FONTS,
  parseFont,
  toArrayBuffer,
  layoutText,
  shapesFromContours,
  offsetContours,
  extrudeShapes,
  buildTopper,
  trianglesToSTL,
} from '../assets/topper-core.js';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'tmp');
fs.mkdirSync(outDir, { recursive: true });

const TEXT = process.argv[2] || 'Emilia';

function loadFont(file) {
  const buf = fs.readFileSync(path.join(root, file));
  return parseFont(toArrayBuffer(buf));
}

/* ---------- Kontaktbogen ---------- */
/** Deckflächen (Dreiecke mit Normale nach +Z) für die Frontansicht. */
function frontCaps(triangles) {
  const out = [];
  for (const t of triangles) {
    if (Math.abs(t[0][2] - t[1][2]) > 1e-9 || Math.abs(t[1][2] - t[2][2]) > 1e-9) continue;
    const cross = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
    if (cross > 0) out.push(t);
  }
  return out;
}

const rowH = 190;
const scaleW = 620;
let svgBody = '';

FONTS.forEach((meta, i) => {
  const font = loadFont(meta.file);
  // echte Geometrie als Frontansicht – zeigt auch die Verbindungsstücke
  const model = buildTopper({ font, text: TEXT, widthMM: 90, thicknessMM: 4, connect: 0.055, tracking: 0, slant: meta.slant || 0 });
  // an Breite UND Zeilenhöhe anpassen, sonst schieben kurze Wörter übereinander
  const s = Math.min(scaleW / Math.max(model.size.width, 1), (rowH - 36) / Math.max(model.size.height, 1));
  const top = i * rowH;
  const offsetY = top + rowH / 2;
  const halfW = model.size.width / 2;

  let d = '';
  for (const tri of frontCaps(model.triangles)) {
    tri.forEach(([x, y], k) => {
      d += `${k === 0 ? 'M' : 'L'}${(780 + (x + halfW) * s).toFixed(2)} ${(offsetY - y * s).toFixed(2)}`;
    });
    d += 'Z';
  }
  svgBody += `<path d="${d}" fill-rule="nonzero" fill="#3a1f27" />`;
  svgBody += `<text x="20" y="${top + rowH / 2 + 6}" font-family="DejaVu Sans, Arial" font-size="20" fill="#8a6b72">${meta.name}</text>`;
  svgBody += `<line x1="0" y1="${top + rowH}" x2="1440" y2="${top + rowH}" stroke="#e8dcd8" stroke-width="1" />`;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="${
  FONTS.length * rowH
}" viewBox="0 0 1440 ${FONTS.length * rowH}"><rect width="100%" height="100%" fill="#fdf8f5"/>${svgBody}</svg>`;
fs.writeFileSync(path.join(outDir, 'fonts.svg'), svg);
await sharp(Buffer.from(svg)).png().toFile(path.join(outDir, 'fonts.png'));
console.log('Kontaktbogen: tmp/fonts.png');

/* ---------- Geometrie prüfen ---------- */
const EPS = 0.001; // mm
const key = (p) => `${Math.round(p[0] / EPS)},${Math.round(p[1] / EPS)},${Math.round(p[2] / EPS)}`;

function countBadEdges(tris) {
  const edges = new Map();
  for (const [a, b, c] of tris) {
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const k = `${key(u)}|${key(v)}`;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  let bad = 0;
  for (const [k, n] of edges) {
    const [u, v] = k.split('|');
    if (n !== 1 || (edges.get(`${v}|${u}`) || 0) !== 1) bad++;
  }
  return bad;
}

const STICK = { lengthMM: 90, widthMM: 6 };
const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;

/** Steg-Variante muss dieselbe Breite/Dicke haben und exakt STICK.lengthMM unter der Schrift enden. */
function stickProblems(plain, withStick) {
  const bad = [];
  if (!withStick.triangles.every((tri) => tri.every((pt) => pt.every(Number.isFinite)))) bad.push('NaN');
  if (!near(withStick.size.width, plain.size.width)) bad.push(`Breite ${withStick.size.width.toFixed(1)}`);
  if (!near(withStick.size.depth, plain.size.depth)) bad.push(`Dicke ${withStick.size.depth.toFixed(1)}`);
  const h = plain.size.height + STICK.lengthMM;
  if (!near(withStick.size.height, h)) bad.push(`Höhe ${withStick.size.height.toFixed(1)} statt ${h.toFixed(1)}`);
  if (trianglesToSTL(withStick.triangles).byteLength !== 84 + withStick.triangles.length * 50) bad.push('STL-Größe');
  return bad;
}

let hardFailures = 0;
let totalCracks = 0;

for (const meta of FONTS) {
  const font = loadFont(meta.file);
  const layout = layoutText(font, TEXT, { fontSize: 1000, connect: 0.055, tracking: 0, slant: meta.slant || 0 });
  let shapes = 0;
  let tris = 0;
  let cracks = 0;

  for (const p of layout.lines) {
    for (const item of p.line.items) {
      if (!item.contours.length) continue;
      const sh = shapesFromContours(item.contours);
      shapes += sh.length;
      for (const shape of sh) {
        const t = extrudeShapes([shape], 4);
        tris += t.length;
        cracks += countBadEdges(t);
      }
    }
  }
  totalCracks += cracks;

  const model = buildTopper({ font, text: TEXT, widthMM: 90, thicknessMM: 4, connect: 0.055, tracking: 0, slant: meta.slant || 0 });
  const stl = trianglesToSTL(model.triangles);
  const expected = 84 + model.triangles.length * 50;
  const ok = stl.byteLength === expected && model.triangles.length > 0;
  const stuck = buildTopper({
    font,
    text: TEXT,
    widthMM: 90,
    thicknessMM: 4,
    connect: 0.055,
    tracking: 0,
    slant: meta.slant || 0,
    stick: { enabled: true, ...STICK },
  });
  const stickBad = stickProblems(model, stuck);
  if (!ok || stickBad.length) hardFailures++;
  console.log(
    `${ok && !stickBad.length ? '✓' : '✗'} ${meta.name.padEnd(14)} shapes=${String(shapes).padStart(3)} tris=${String(
      tris
    ).padStart(6)}  ${model.size.width.toFixed(1)}×${model.size.height.toFixed(1)}×${model.size.depth.toFixed(
      1
    )}mm  STL=${(stl.byteLength / 1024).toFixed(0)}kB  Steg=${stuck.size.height.toFixed(1)}mm${
      stickBad.length ? ` ✗ ${stickBad.join(', ')}` : ' ✓'
    }${cracks ? `  T-Stöße: ${cracks}` : ''}`
  );
}

/* ---------- „Ida“: Brücke am I + Steg unter dem Namen ---------- */
let idaFailures = 0;
for (const meta of FONTS) {
  const font = loadFont(meta.file);
  const slant = meta.slant || 0;
  const plain = buildTopper({ font, text: 'Ida', widthMM: 90, thicknessMM: 4, slant });
  const stuck = buildTopper({
    font,
    text: 'Ida',
    widthMM: 90,
    thicknessMM: 4,
    slant,
    stick: { enabled: true, ...STICK },
  });
  // Steg = die zuletzt angehängten Dreiecke; Oberkante muss unten sitzen
  let top = -Infinity;
  for (const tri of stuck.triangles.slice(plain.triangles.length)) {
    for (const pt of tri) if (pt[1] > top) top = pt[1];
  }
  const share = (top - (stuck.size.height / 2 - plain.size.height)) / plain.size.height;
  // seitlich verschobener Steg: bleibt endlich und behält seine Länge
  const shifted = buildTopper({
    font,
    text: 'Ida',
    widthMM: 90,
    thicknessMM: 4,
    slant,
    stick: { enabled: true, ...STICK, offsetMM: 25 },
  });
  const shiftedOk =
    shifted.triangles.every((tri) => tri.every((pt) => pt.every(Number.isFinite))) &&
    near(shifted.size.height, plain.size.height + STICK.lengthMM);
  // bündig: Steg endet exakt auf der gewählten Plattenseite, in voller
  // Plattendicke auf beiden Seiten (Dicke 4 mm)
  const stemZ = (face, fullThickness, thicknessMM) => {
    const m = buildTopper({
      font,
      text: 'Ida',
      widthMM: 90,
      thicknessMM: 4,
      slant,
      stick: { enabled: true, ...STICK, face, fullThickness, thicknessMM },
    });
    let lo = Infinity;
    let hi = -Infinity;
    for (const tri of m.triangles.slice(plain.triangles.length)) {
      for (const pt of tri) {
        lo = Math.min(lo, pt[2]);
        hi = Math.max(hi, pt[2]);
      }
    }
    return { lo, hi };
  };
  const front = stemZ('front', false);
  const back = stemZ('back', false);
  const full = stemZ('front', true);
  // Eigene Stegdicke: 2 mm liegt hinten bündig, 6 mm ragt über die 4-mm-Platte
  const thin = stemZ('front', false, 2);
  const thick = stemZ('front', false, 6);
  const flushOk =
    near(front.hi, 4) &&
    near(back.lo, 0) &&
    near(full.lo, 0) &&
    near(full.hi, 4) &&
    near(full.hi - full.lo, 4) &&
    near(thin.lo, 2) &&
    near(thin.hi, 4) &&
    near(thick.lo, 0) &&
    near(thick.hi, 6);
  const ok = plain.bridges >= 1 && share <= 0.3 && shiftedOk && flushOk;
  if (!ok) idaFailures++;
  console.log(
    `${ok ? '✓' : '✗'} Ida ${meta.name.padEnd(13)} Brücken=${plain.bridges}  Stegansatz=${(share * 100).toFixed(
      0
    )}% der Schrifthöhe (max. 30%)  Position ${shiftedOk ? '✓' : '✗'}  Bündig ${flushOk ? '✓' : '✗'}  Voll ${near(
      full.hi - full.lo,
      4
    ) ? '✓' : '✗'}  Stieldicke ${near(thin.lo, 2) && near(thin.hi, 4) && near(thick.hi, 6) ? '✓' : '✗'}`
  );
}

/* ---------- Verbindung der Buchstaben ---------- */
const gv = loadFont('fonts/GreatVibes-Regular.ttf');
for (const connect of [0, 0.02, 0.055]) {
  const l = layoutText(gv, 'Emilia', { fontSize: 1000, connect, tracking: 0 });
  const items = l.lines[0].line.items.filter((i) => !i.blank);
  const gaps = [];
  for (let i = 1; i < items.length; i++) gaps.push(+(items[i].box.xMin - items[i - 1].box.xMax).toFixed(1));
  console.log(`connect=${connect}: Lücken (Font-Einheiten) = ${gaps.join(', ')}`);
}

/* ---------- Mehrzeilig + Steg ---------- */
const multi = buildTopper({
  font: gv,
  text: 'Emilia\nAnna',
  widthMM: 90,
  thicknessMM: 4,
  stick: { enabled: true, lengthMM: 90, widthMM: 6 },
});
console.log(
  `Mehrzeilig + Steg: ${multi.size.width.toFixed(1)}×${multi.size.height.toFixed(1)}×${multi.size.depth.toFixed(
    1
  )}mm, ${multi.triangles.length} Dreiecke, ${multi.shapes} Formen`
);

/* ---------- Buchstaben dicker (Strichstärke) ---------- */
let offsetFailures = 0;
const sac = loadFont('fonts/Sacramento-Regular.ttf');
const OFFSET_BASE = { font: sac, text: 'Emilia', widthMM: 90, thicknessMM: 4, connect: (40 / 100) * 0.13, tracking: 0 };

/** Fläche der vorderen Deckflächen (z = Dicke) – wächst mit dickeren Strichen. */
function frontArea(triangles) {
  let area = 0;
  for (const t of triangles) {
    if (Math.abs(t[0][2] - t[1][2]) > 1e-9 || Math.abs(t[1][2] - t[2][2]) > 1e-9) continue;
    const a = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
    if (a > 0) area += a / 2;
  }
  return area;
}

/** Ringe eines einzelnen Zeichens in mm (Breite 90 mm) für den Loch-Test. */
function charRings(font, ch) {
  const layout = layoutText(font, ch, { fontSize: 1000, connect: 0, tracking: 0 });
  const box = layout.box;
  const s = 90 / Math.max(box.width, 1e-6);
  const cx = (box.xMin + box.xMax) / 2;
  const cy = (box.yMin + box.yMax) / 2;
  return layout.contours.map((r) => r.map(([x, y]) => [(x - cx) * s, (y - cy) * s]));
}
const holeCount = (rings) => shapesFromContours(rings).reduce((n, sh) => n + sh.holes.length, 0);

const base = buildTopper(OFFSET_BASE);
const zero = buildTopper({ ...OFFSET_BASE, letterOffsetMM: 0 });
const zeroSame = Buffer.compare(Buffer.from(trianglesToSTL(base.triangles)), Buffer.from(trianglesToSTL(zero.triangles))) === 0;
if (!zeroSame) offsetFailures++;
console.log(
  `${zeroSame ? '✓' : '✗'} Zuschlag 0: identisch mit Standard (${base.triangles.length} Dreiecke, ${base.size.width.toFixed(1)}×${base.size.height.toFixed(1)}×${base.size.depth.toFixed(1)} mm, ${frontArea(base.triangles).toFixed(0)} mm²)`
);

let prevArea = frontArea(base.triangles);
for (const d of [0.4, 0.8]) {
  const m = buildTopper({ ...OFFSET_BASE, letterOffsetMM: d });
  const stuck = buildTopper({
    ...OFFSET_BASE,
    letterOffsetMM: d,
    stick: { enabled: true, ...STICK },
  });
  const area = frontArea(m.triangles);
  const holesOk = ['A', 'o', 'e'].every((ch) => {
    const rings = charRings(sac, ch);
    const h0 = holeCount(rings);
    return h0 >= 1 && holeCount(offsetContours(rings, d)) === h0;
  });
  const ok =
    m.triangles.every((tri) => tri.every((pt) => pt.every(Number.isFinite))) &&
    near(m.size.width, base.size.width, 0.01) &&
    near(m.size.depth, base.size.depth, 1e-6) &&
    m.size.height > base.size.height + 0.05 &&
    area > prevArea + 5 &&
    stuck.size.height > m.size.height + STICK.lengthMM - 0.01 &&
    stuck.size.height < m.size.height + STICK.lengthMM + 0.01 &&
    near(stuck.size.width, m.size.width, 0.01) &&
    holesOk;
  if (!ok) offsetFailures++;
  console.log(
    `${ok ? '✓' : '✗'} Zuschlag +${d} mm: ${m.size.width.toFixed(2)}×${m.size.height.toFixed(2)}×${m.size.depth.toFixed(2)} mm, ${m.triangles.length} Dreiecke, Fläche ${area.toFixed(0)} mm², Löcher A/o/e ${holesOk ? '✓' : '✗'}, Stiel +${STICK.lengthMM} mm ${near(stuck.size.height - m.size.height, STICK.lengthMM, 0.01) ? '✓' : '✗'}`
  );
  prevArea = area;
}

const failures = hardFailures + idaFailures + offsetFailures;
console.log(
  failures === 0
    ? `\nGEOMETRIE OK (T-Stöße gesamt: ${totalCracks} – nulllbreite Risse, Slicer schließen sie)`
    : `\n${failures} FEHLER`
);
process.exitCode = failures === 0 ? 0 : 1;
