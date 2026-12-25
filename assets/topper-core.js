/**
 * Topper-Core: Text -> Konturen -> 2D-Polygone -> 3D-Extrusion -> STL
 *
 * Reine Rechenlogik, läuft im Browser und in Node (für Checks).
 * Koordinatensystem: Font-Einheiten, y zeigt nach OBEN (Baseline = 0).
 * Die Extrusion läuft in Z von 0 bis Dicke (mm).
 */

import { parse as parseFontBuffer } from '../vendor/opentype.mjs';
import earcut from '../vendor/earcut.js';
import ClipperLib from '../vendor/clipper.js';

/* ------------------------------------------------------------------ */
/* Schriften                                                           */
/* ------------------------------------------------------------------ */

export const FONTS = [
  { id: 'greatvibes', name: 'Great Vibes', file: 'fonts/GreatVibes-Regular.ttf', note: 'Schreibschrift, verbunden' },
  { id: 'allura', name: 'Allura', file: 'fonts/Allura-Regular.ttf', note: 'Schreibschrift, verbunden' },
  { id: 'sacramento', name: 'Sacramento', file: 'fonts/Sacramento-Regular.ttf', note: 'Monoline, verbunden' },
  { id: 'parisienne', name: 'Parisienne', file: 'fonts/Parisienne-Regular.ttf', note: 'Schreibschrift, verbunden' },
  { id: 'playball', name: 'Playball', file: 'fonts/Playball-Regular.ttf', note: 'Retro-Schreibschrift' },
  { id: 'cookie', name: 'Cookie', file: 'fonts/Cookie-Regular.ttf', note: 'Lockere Schreibschrift' },
  { id: 'marckscript', name: 'Marck Script', file: 'fonts/MarckScript-Regular.ttf', note: 'Handschrift' },
  { id: 'alexbrush', name: 'Alex Brush', file: 'fonts/AlexBrush-Regular.ttf', note: 'Kalligrafie' },
  { id: 'italianno', name: 'Italianno', file: 'fonts/Italianno-Regular.ttf', note: 'Feine Kalligrafie' },
  { id: 'pinyonscript', name: 'Pinyon Script', file: 'fonts/PinyonScript-Regular.ttf', note: 'Feine Kalligrafie' },
  { id: 'lobstertwo', name: 'Lobster Two', file: 'fonts/LobsterTwo-Regular.ttf', note: 'Plakativ, Rundungen' },
  { id: 'lobstertwoitalic', name: 'Lobster Two Italic', file: 'fonts/LobsterTwo-Italic.ttf', note: 'Plakativ, schräg' },
  { id: 'pacifico', name: 'Pacifico', file: 'fonts/Pacifico-Regular.ttf', note: 'Plakativ, Rundungen' },
  { id: 'pacificoitalic', name: 'Pacifico kursiv', file: 'fonts/Pacifico-Regular.ttf', note: 'Pacifico, schräg gestellt', slant: 0.22 },
  { id: 'kaushanscript', name: 'Kaushan Script', file: 'fonts/KaushanScript-Regular.ttf', note: 'Wie Pacifico, nur dünner' },
  { id: 'courgette', name: 'Courgette', file: 'fonts/Courgette-Regular.ttf', note: 'Schräg, weich' },
  { id: 'nothingyoucoulddo', name: 'Nothing You Could Do', file: 'fonts/NothingYouCouldDo.ttf', note: 'Feine Handschrift, dünn' },
];

export function parseFont(arrayBuffer) {
  return parseFontBuffer(arrayBuffer);
}

/** Buffer/ArrayBuffer -> ArrayBuffer (für opentype.parse) */
export function toArrayBuffer(buf) {
  if (buf instanceof ArrayBuffer) return buf;
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

/* ------------------------------------------------------------------ */
/* Pfad abflachen                                                      */
/* ------------------------------------------------------------------ */

const FLAT_EPS = 1e-9;

function distToLine(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < FLAT_EPS) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  return Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / len;
}

function flattenCubic(p0, p1, p2, p3, tol, out, depth = 0) {
  const flat = Math.max(distToLine(p1, p0, p3), distToLine(p2, p0, p3)) <= tol;
  if (flat || depth > 20) {
    out.push([p3[0], p3[1]]);
    return;
  }
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const p01 = mid(p0, p1);
  const p12 = mid(p1, p2);
  const p23 = mid(p2, p3);
  const p012 = mid(p01, p12);
  const p123 = mid(p12, p23);
  const p0123 = mid(p012, p123);
  flattenCubic(p0, p01, p012, p0123, tol, out, depth + 1);
  flattenCubic(p0123, p123, p23, p3, tol, out, depth + 1);
}

/**
 * opentype-Pfad -> geschlossene Konturen [[x,y],...], y nach OBEN gedreht.
 * tol in Font-Einheiten.
 */
export function flattenPath(commands, tol = 0.9) {
  const contours = [];
  let cur = null;
  let cx = 0;
  let cy = 0;

  for (const cmd of commands) {
    switch (cmd.type) {
      case 'M':
        cur = [[cmd.x, -cmd.y]];
        contours.push(cur);
        cx = cmd.x;
        cy = cmd.y;
        break;
      case 'L':
      case 'Z':
        if (cmd.type === 'L' && cur) {
          cur.push([cmd.x, -cmd.y]);
          cx = cmd.x;
          cy = cmd.y;
        }
        break;
      case 'C':
        if (cur) {
          flattenCubic([cx, -cy], [cmd.x1, -cmd.y1], [cmd.x2, -cmd.y2], [cmd.x, -cmd.y], tol, cur);
          cx = cmd.x;
          cy = cmd.y;
        }
        break;
      case 'Q':
        if (cur) {
          // quadratisch -> kubisch
          const c1 = [cx + (2 / 3) * (cmd.x1 - cx), -(cy + (2 / 3) * (cmd.y1 - cy))];
          const c2 = [cmd.x + (2 / 3) * (cmd.x1 - cmd.x), -(cmd.y + (2 / 3) * (cmd.y1 - cmd.y))];
          flattenCubic([cx, -cy], c1, c2, [cmd.x, -cmd.y], tol, cur);
          cx = cmd.x;
          cy = cmd.y;
        }
        break;
      default:
        break;
    }
  }

  return contours.map(cleanRing).filter((c) => c.length >= 3);
}

function cleanRing(pts) {
  const out = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last[0] - p[0]) > 1e-7 || Math.abs(last[1] - p[1]) > 1e-7) out.push(p);
  }
  while (out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.abs(first[0] - last[0]) < 1e-7 && Math.abs(first[1] - last[1]) < 1e-7) out.pop();
    else break;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Polygone: Fläche, Punkt-in-Polygon, Verschachtelung                 */
/* ------------------------------------------------------------------ */

export function signedArea(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function pointInRing(pt, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function bboxOf(contours) {
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  for (const ring of contours) {
    for (const [x, y] of ring) {
      if (x < xMin) xMin = x;
      if (y < yMin) yMin = y;
      if (x > xMax) xMax = x;
      if (y > yMax) yMax = y;
    }
  }
  if (!Number.isFinite(xMin)) return { xMin: 0, yMin: 0, xMax: 0, yMax: 0, width: 0, height: 0 };
  return { xMin, yMin, xMax, yMax, width: xMax - xMin, height: yMax - yMin };
}

/**
 * Konturen eines Zeichens -> { outer, holes[] }.
 * Verschachtelung wird über Punkt-in-Polygon-Tiefe bestimmt (Gerade = Außenring,
 * Ungerade = Loch). Damit werden z.B. das A-Loch oder das o-Loch korrekt erkannt.
 */
export function shapesFromContours(contours) {
  const rings = contours.filter((c) => c.length >= 3 && Math.abs(signedArea(c)) > 1e-6);
  const n = rings.length;
  const areas = rings.map((r) => Math.abs(signedArea(r)));
  const depth = new Array(n).fill(0);
  const parent = new Array(n).fill(-1);

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j || areas[j] <= areas[i]) continue;
      if (pointInRing(rings[i][0], rings[j])) {
        depth[i] += 1;
        if (parent[i] < 0 || areas[j] < areas[parent[i]]) parent[i] = j;
      }
    }
  }

  const shapes = [];
  const byIndex = new Map();
  for (let i = 0; i < n; i++) {
    if (depth[i] % 2 === 0) {
      const shape = { outer: rings[i], holes: [] };
      byIndex.set(i, shape);
      shapes.push(shape);
    }
  }
  for (let i = 0; i < n; i++) {
    if (depth[i] % 2 !== 1) continue;
    let p = parent[i];
    while (p >= 0 && depth[p] % 2 === 1) p = parent[p];
    if (p >= 0 && byIndex.has(p)) byIndex.get(p).holes.push(rings[i]);
  }

  // Wicklung vereinheitlichen: Außenring CCW, Löcher CW
  for (const shape of shapes) {
    if (signedArea(shape.outer) < 0) shape.outer.reverse();
    for (const hole of shape.holes) {
      if (signedArea(hole) > 0) hole.reverse();
    }
  }
  return shapes;
}

export function translateContours(contours, dx, dy) {
  for (const ring of contours) {
    for (const p of ring) {
      p[0] += dx;
      p[1] += dy;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Konturen aufdicken (Offset)                                         */
/* ------------------------------------------------------------------ */

// Clipper rechnet mit ganzen Zahlen: 1 Einheit = 0,001 mm.
const OFFSET_UNITS = 1000;

/**
 * Verdickt die Umrisse eines Zeichens um `delta` mm pro Seite: Außenringe
 * wachsen nach außen, Löcher werden kleiner. Überlappende Teile (z. B. Herz
 * und Buchstabe) verschmelzen dabei zu einer Form. Rückgabe sind alle Ringe
 * des Ergebnisses; die Verschachtelung bestimmt danach shapesFromContours.
 */
export function offsetContours(rings, delta) {
  const shapes = shapesFromContours(rings);
  if (!shapes.length) return rings;
  const offset = new ClipperLib.ClipperOffset(2, 5); // Rundungen: 0,005 mm Genauigkeit
  const toPath = (ring) =>
    ring.map(([x, y]) => ({ X: Math.round(x * OFFSET_UNITS), Y: Math.round(y * OFFSET_UNITS) }));
  for (const shape of shapes) {
    offset.AddPath(toPath(shape.outer), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
    for (const hole of shape.holes) {
      offset.AddPath(toPath(hole), ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
    }
  }
  const tree = new ClipperLib.PolyTree();
  offset.Execute(tree, Math.round(delta * OFFSET_UNITS));
  const out = [];
  const collect = (node) => {
    for (const child of node.Childs()) {
      out.push(child.Contour().map((p) => [p.X / OFFSET_UNITS, p.Y / OFFSET_UNITS]));
      collect(child);
    }
  };
  collect(tree);
  return out;
}

/* ------------------------------------------------------------------ */
/* Extrusion                                                           */
/* ------------------------------------------------------------------ */

function capTriangles(shape) {
  const verts = [];
  const holeIdx = [];
  for (const [x, y] of shape.outer) verts.push(x, y);
  for (const hole of shape.holes) {
    holeIdx.push(verts.length / 2);
    for (const [x, y] of hole) verts.push(x, y);
  }
  let idx;
  try {
    idx = earcut(verts, holeIdx.length ? holeIdx : null, 2);
  } catch (err) {
    return [];
  }
  const tris = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = [verts[idx[i] * 2], verts[idx[i] * 2 + 1]];
    const b = [verts[idx[i + 1] * 2], verts[idx[i + 1] * 2 + 1]];
    const c = [verts[idx[i + 2] * 2], verts[idx[i + 2] * 2 + 1]];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-12) continue;
    tris.push(area > 0 ? [a, b, c] : [a, c, b]); // immer CCW
  }
  return tris;
}

/**
 * Extrudiert Polygone (mit Löchern) zu Dreiecken.
 * Außenringe CCW -> Seitenwände zeigen nach außen, Löcher CW -> nach innen.
 */
export function extrudeShapes(shapes, thickness, z0 = 0) {
  const z1 = z0 + thickness;
  const tris = [];
  for (const shape of shapes) {
    for (const t of capTriangles(shape)) {
      const [a, b, c] = t;
      tris.push([
        [a[0], a[1], z1],
        [b[0], b[1], z1],
        [c[0], c[1], z1],
      ]);
      tris.push([
        [a[0], a[1], z0],
        [c[0], c[1], z0],
        [b[0], b[1], z0],
      ]);
    }
    const rings = [shape.outer, ...shape.holes];
    for (const ring of rings) {
      for (let i = 0, n = ring.length; i < n; i++) {
        const p = ring[i];
        const q = ring[(i + 1) % n];
        if (p[0] === q[0] && p[1] === q[1]) continue;
        // Jedes Dreieck bekommt eigene Punktobjekte: geteilte Referenzen
        // würden beim späteren Verschieben mehrfach verschoben.
        const v = (pt, z) => [pt[0], pt[1], z];
        tris.push([v(p, z0), v(q, z0), v(q, z1)]);
        tris.push([v(p, z0), v(q, z1), v(p, z1)]);
      }
    }
  }
  return tris;
}

/* ------------------------------------------------------------------ */
/* Verbindungsstücke                                                   */
/* ------------------------------------------------------------------ */

function closestOnSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return [a[0] + dx * t, a[1] + dy * t];
}

function ringBox(ring) {
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  for (const [x, y] of ring) {
    if (x < xMin) xMin = x;
    if (y < yMin) yMin = y;
    if (x > xMax) xMax = x;
    if (y > yMax) yMax = y;
  }
  return { xMin, yMin, xMax, yMax };
}

function boxGap(a, b) {
  const dx = Math.max(0, a.xMin - b.xMax, b.xMin - a.xMax);
  const dy = Math.max(0, a.yMin - b.yMax, b.yMin - a.yMax);
  return Math.hypot(dx, dy);
}

/**
 * Kleinster Abstand zweier Konturensätze, samt der beiden nächsten Punkte.
 * `band` [yMin, yMax] grenzt die Suche ein (z. B. auf die Grundlinie, wo
 * Schreibschrift ihre Buchstaben verbindet); ohne Treffer wird überall gesucht.
 */
function closestGap(A, B, band) {
  const search = (useBand) => {
    let best = { d: Infinity, a: null, b: null };
    const boxesB = B.map(ringBox);
    for (const ra of A) {
      const boxA = ringBox(ra);
      for (let j = 0; j < B.length; j++) {
        if (boxGap(boxA, boxesB[j]) >= best.d) continue;
        const rb = B[j];
        for (const p of ra) {
          if (useBand && (p[1] < band[0] || p[1] > band[1])) continue;
          for (let i = 0, n = rb.length; i < n; i++) {
            const q = closestOnSegment(p, rb[i], rb[(i + 1) % n]);
            const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
            if (d < best.d) best = { d, a: p, b: q };
          }
        }
      }
    }
    return best;
  };
  const near = band ? search(true) : null;
  return near && near.a ? near : search(false);
}

/**
 * Rundes Verbindungsstück von a nach b. Die Enden reichen je einen Radius
 * weiter in die Buchstaben hinein, damit die Körper sicher überlappen.
 */
function capsuleRing(a, b, width) {
  const r = width / 2;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const nx = -uy;
  const ny = ux;
  const A = [a[0] - ux * r, a[1] - uy * r];
  const B = [b[0] + ux * r, b[1] + uy * r];
  const pts = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = (Math.PI * i) / steps;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pts.push([A[0] + r * (nx * c - ux * s), A[1] + r * (ny * c - uy * s)]);
  }
  for (let i = 0; i <= steps; i++) {
    const t = (Math.PI * i) / steps;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pts.push([B[0] + r * (-nx * c + ux * s), B[1] + r * (-ny * c + uy * s)]);
  }
  return pts;
}

/** Strichstärke schätzen (25%-Quantil der Spannweiten) – für die Brückenbreite. */
function estimateStrokeWidth(ringSets) {
  const widths = [];
  for (const rings of ringSets) {
    if (!rings.length) continue;
    const box = bboxOf(rings);
    const h = Math.max(box.yMax - box.yMin, 1e-6);
    for (let f = 0.3; f <= 0.75; f += 0.15) {
      for (const [lo, hi] of spansAtY(rings, box.yMin + h * f)) widths.push(hi - lo);
    }
  }
  if (!widths.length) return 1;
  widths.sort((p, q) => p - q);
  return widths[Math.floor(widths.length * 0.25)];
}

/* ------------------------------------------------------------------ */
/* Satz: Zeichen setzen, verbinden, Zeilen stapeln                     */
/* ------------------------------------------------------------------ */

/**
 * Setzt eine Zeile. tracking in em (negativ = enger),
 * connect = erzwungene Überlappung benachbarter Buchstaben (Anteil der Schriftgröße).
 */
export function layoutLine(font, text, opts = {}) {
  const fontSize = opts.fontSize || 1000;
  const tracking = opts.tracking || 0;
  const connect = opts.connect == null ? 0.055 : opts.connect;
  const tol = opts.tolerance || 0.9;
  const slant = Number(opts.slant) || 0;
  const scale = fontSize / (font.unitsPerEm || 1000);

  // Zeichen einzeln auflösen (kein GSUB/Ligaturen): einige Schriften werfen
  // in opentype.js bei stringToGlyphs eine Exception für nicht unterstützte
  // Substitutionstabellen, und wir wollen Buchstabe für Buchstabe verbinden.
  const glyphs = Array.from(text).map((ch) => {
    try {
      return font.charToGlyph(ch) || font.glyphs.get(0);
    } catch (err) {
      return font.glyphs.get(0);
    }
  });

  const items = [];
  let pen = 0;

  for (let i = 0; i < glyphs.length; i++) {
    const glyph = glyphs[i];
    let kern = 0;
    if (i > 0) {
      try {
        kern = font.getKerningValue(glyphs[i - 1], glyph) * scale;
      } catch (err) {
        kern = 0;
      }
    }
    pen += kern + (i > 0 ? tracking * fontSize : 0);

    let contours = [];
    const isBlank = !glyph.path || glyph.advanceWidth == null || /^space$/i.test(glyph.name || '');
    if (!isBlank) {
      try {
        contours = flattenPath(glyph.getPath(pen, 0, fontSize).commands, tol);
      } catch (err) {
        contours = [];
      }
      // Schräg stellen: obere Punkte wandern nach rechts, die Grundlinie bleibt.
      if (slant) for (const ring of contours) for (const p of ring) p[0] += p[1] * slant;
    }
    const box = bboxOf(contours);
    items.push({ glyph, ch: Array.from(text)[i], x: pen, contours, box, blank: contours.length === 0, advance: glyph.advanceWidth * scale });
    pen += (glyph.advanceWidth || 0) * scale;
  }

  // Buchstaben verbinden: jedes folgende Zeichen so weit heranziehen,
  // dass sich die Umrisse mindestens um `connect` überlappen.
  const overlap = Math.max(0, connect) * fontSize;
  let shift = 0;
  for (let i = 1; i < items.length; i++) {
    const prev = items[i - 1];
    const cur = items[i];
    if (cur.blank || prev.blank) continue;
    const gap = cur.box.xMin - prev.box.xMax;
    if (gap > -overlap) {
      const dx = -(gap + overlap);
      shift += dx;
      for (let k = i; k < items.length; k++) {
        translateContours(items[k].contours, dx, 0);
        items[k].box = bboxOf(items[k].contours);
        items[k].x += dx;
      }
    }
  }
  shift += 0;

  const all = items.flatMap((it) => it.contours);
  return { items, contours: all, box: bboxOf(all) };
}

/**
 * Mehrzeilig: Zeilen werden eng untereinander gestapelt.
 */
export function layoutText(font, text, opts = {}) {
  const fontSize = opts.fontSize || 1000;
  const lines = String(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const laid = lines.map((line) => layoutLine(font, line, opts));
  const gap = fontSize * 0.1;

  // von oben nach unten packen
  let yCursor = 0;
  const placed = [];
  let first = true;
  for (const l of laid) {
    if (!Number.isFinite(l.box.yMax) || l.contours.length === 0) {
      placed.push({ line: l, dy: 0 });
      continue;
    }
    let dy = 0;
    if (!first) {
      dy = yCursor - l.box.yMax; // Oberkante an Cursor
    } else {
      first = false;
      dy = 0;
    }
    placed.push({ line: l, dy });
    yCursor = l.box.yMin + dy - gap;
  }

  for (const p of placed) translateContours(p.line.contours, 0, p.dy);

  const all = placed.flatMap((p) => p.line.contours);
  return { lines: placed, contours: all, box: bboxOf(all) };
}

/* ------------------------------------------------------------------ */
/* Halter-Steg                                                         */
/* ------------------------------------------------------------------ */

/**
 * Waagerechter Schnitt durch alle Ringe (even-odd): Innen-Spannen bei Höhe y.
 * Damit lässt sich prüfen, wo der Steg in einem Buchstaben sitzt.
 */
function spansAtY(rings, y) {
  const xs = [];
  for (const ring of rings) {
    for (let i = 0, n = ring.length; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      if (a[1] > y === b[1] > y) continue;
      xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
  }
  xs.sort((p, q) => p - q);
  const spans = [];
  for (let i = 0; i + 1 < xs.length; i += 2) {
    if (xs[i + 1] - xs[i] > 1e-6) spans.push([xs[i], xs[i + 1]]);
  }
  return spans;
}

/**
 * Ansatzstelle für den Steg: unterste Stelle des Schriftzugs nahe `targetX`
 * (0 = Modellmitte, sonst mm seitlich versetzt). Dort verschwindet die
 * Stegkante im Buchstaben und der Steg hängt unter dem Namen.
 */
function findStemAnchor(rings, box, stemW, targetX = 0) {
  const height = Math.max(box.yMax - box.yMin, 1e-6);
  const centerX = (box.xMin + box.xMax) / 2;
  const wanted = Number.isFinite(targetX) ? centerX + targetX : centerX;
  const x0 = Math.max(box.xMin, Math.min(box.xMax, wanted));
  const step = Math.max(height * 0.008, 0.25);
  const minWidth = Math.max(1, stemW * 0.45);
  let best = null;
  for (let y = box.yMin + step; y <= box.yMin + height * 0.3; y += step) {
    for (const span of spansAtY(rings, y)) {
      const w = span[1] - span[0];
      if (w < minWidth) continue;
      const c = (span[0] + span[1]) / 2;
      // Seitlicher Abstand zählt, Höhe nur als Tie-Break: lieber etwas höher
      // ansetzen als weit weg von der gewünschten Stelle.
      const score = Math.abs(c - x0) + (y - box.yMin) * 1.2;
      if (!best || score < best.score) best = { y, x: c, width: w, score };
    }
  }
  if (!best) return { y: box.yMin + height * 0.05, x: x0, width: Math.min(stemW, 2) };
  return best;
}

/**
 * Herz-Umriss für einen i-Punkt. `width` = Breite, unten läuft es in einen
 * schmalen Hals aus, der bis `tailY` (in den Buchstaben hinein) reicht.
 * Die Form kommt aus der bekannten Herz-Kurve, damit sie ohne Ecken rund wird.
 */
function heartRing(cx, cy, width, tailX, tailY) {
  const h = width * 0.74;
  const pts = [];
  const steps = 72;
  for (let i = 0; i < steps; i++) {
    const t = (Math.PI * 2 * i) / steps;
    const s = Math.sin(t);
    const x = 16 * s * s * s;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    pts.push([cx + (x / 32) * width, cy + ((y + 6) / 22) * h]);
  }

  // Unteres Drittel abschneiden und als schmalen Hals weiterführen. So
  // überlappt das Herz den Buchstaben mit Fläche und wird ein Körper.
  const cutY = cy - h / 2 + h * 0.22;
  const neckTop = Math.max(0.75, Math.min(width * 0.24, 1.8));
  const neckBase = Math.max(0.7, neckTop * 0.8);
  if (tailY < cutY - 0.6) {
    // Oberen Bogen von der rechten Schnittkante über die Spitze zur linken
    // Sammeln: nur so bleibt der Umriss geschlossen und überschneidet sich nicht.
    let bottom = 0;
    for (let i = 1; i < pts.length; i++) if (pts[i][1] < pts[bottom][1]) bottom = i;
    const arc = [];
    let i = (bottom + 1) % pts.length;
    let guard = 0;
    while (pts[i][1] < cutY && guard++ < pts.length) i = (i + 1) % pts.length;
    const start = i;
    do {
      arc.push(pts[i]);
      i = (i + 1) % pts.length;
    } while (i !== start && pts[i][1] >= cutY);

    // Hals kann leicht schräg stehen, wenn der Buchstabe kursiv ist. Die
    // Reihenfolge richtet sich nach der Seite, an der der Bogen endet.
    const s = arc[arc.length - 1][0] > cx ? 1 : -1;
    arc.push(
      [cx + (s * neckTop) / 2, cutY],
      [tailX + (s * neckBase) / 2, tailY],
      [tailX - (s * neckBase) / 2, tailY],
      [cx - (s * neckTop) / 2, cutY]
    );
    return arc;
  }
  return pts;
}

/**
 * Ersetzt den i-Punkt durch ein Herz, dessen Hals im Buchstaben steckt.
 * Ringe in mm, bereits zentriert und verschoben.
 */
function heartsForDots(rings, obstacles = [], scale = 1) {
  if (rings.length < 2) return rings;
  const areas = rings.map((r) => Math.abs(signedArea(r)));
  let bodyIdx = 0;
  for (let i = 1; i < rings.length; i++) if (areas[i] > areas[bodyIdx]) bodyIdx = i;
  const bodyBox = bboxOf([rings[bodyIdx]]);
  let dotIdx = -1;
  let dotBox = null;
  for (let i = 0; i < rings.length; i++) {
    if (i === bodyIdx) continue;
    const b = bboxOf([rings[i]]);
    if (b.height > bodyBox.height * 0.5 || b.width > bodyBox.width * 0.9) continue;
    if ((b.yMin + b.yMax) / 2 < bodyBox.yMax - bodyBox.height * 0.15) continue;
    dotIdx = i;
    dotBox = b;
    break;
  }
  if (dotIdx < 0) return rings;

  const cx = (dotBox.xMin + dotBox.xMax) / 2;
  const cyDot = (dotBox.yMin + dotBox.yMax) / 2;
  const dotW = Math.max(dotBox.width, 0.05);
  // Etwas tiefer als der alte Punkt: der Hals wird kurz, das Herz bleibt frei.
  const cy = cyDot - Math.min(Math.max(cyDot - bodyBox.yMax, 0) * 0.4, 2.5);

  // Platz neben dem Herzen prüfen: Nachbarbuchstaben dürfen nicht berührt
  // werden. Reicht der Platz nicht, wird das Herz schmaler.
  let heartW = Math.max(2.8, dotW * 1.7) * scale;
  let heartH = heartW * 0.74;
  const band = { yMin: cy - heartH * 0.6, yMax: cy + heartH * 0.6 };
  let left = -Infinity;
  let right = Infinity;
  for (const ring of obstacles) {
    let xMin = Infinity;
    let xMax = -Infinity;
    for (const [x, y] of ring) {
      if (y < band.yMin || y > band.yMax) continue;
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
    }
    if (xMax < xMin) continue;
    if (xMax <= cx) left = Math.max(left, xMax);
    else if (xMin >= cx) right = Math.min(right, xMin);
    else {
      left = Math.max(left, xMax);
      right = Math.min(right, xMin);
    }
  }
  const room = Math.min(cx - left, right - cx) * 2 - 1;
  if (Number.isFinite(room)) heartW = Math.min(heartW, Math.max(1.2, room));
  heartW = Math.max(1.2, heartW);
  heartH = heartW * 0.74;
  // Ansatz am Buchstaben: oberste Stelle nahe der Herzmitte (auch bei Kursiv).
  let tailX = cx;
  let bodyTop = -Infinity;
  for (const [x, y] of rings[bodyIdx]) {
    if (Math.abs(x - cx) > Math.max(1.5, heartW * 0.6)) continue;
    if (y > bodyTop) {
      bodyTop = y;
      tailX = x;
    }
  }
  if (!Number.isFinite(bodyTop)) bodyTop = bodyBox.yMax;
  // Der Hals endet gut zwei Millimeter im Buchstabenkörper.
  const tailY = bodyTop - 2;

  // Manche Schriften zeichnen den Punkt als Ring mit Loch. Das Loch muss
  // mit weg, sonst säße es als Loch im neuen Herzen.
  const drop = new Set([dotIdx]);
  const dotArea = areas[dotIdx];
  for (let i = 0; i < rings.length; i++) {
    if (drop.has(i) || i === bodyIdx) continue;
    if (areas[i] < dotArea && pointInRing(rings[i][0], rings[dotIdx])) drop.add(i);
  }

  const out = rings.filter((_, i) => !drop.has(i));
  out.push(heartRing(cx, cy, heartW, tailX, tailY));
  return out;
}

/**
 * Umriss des Stegs: unten rund oder spitz, oben spitz in den Buchstaben laufend.
 * Die Länge zählt ab der Unterkante der Schrift, damit die Gesamthöhe planbar ist.
 * `tip` = 'round' (Standard, rundes Ende) oder 'point' (spitze Spitze unten).
 * `tipTaper` = Höhe in mm, über der die Spitze zu laufen beginnt (0 = automatisch).
 */
function stemOutline(anchor, stemW, stemLen, box, tip = 'round', tipTaper = 0) {
  const x = anchor.x;
  const pointed = tip === 'point';
  const r = stemW / 2;
  // Beim runden Ende liegt der tiefste Punkt r unter dem Kreismittelpunkt.
  const tipY = pointed ? box.yMin - stemLen : box.yMin - stemLen + r;
  const top = Math.max(anchor.y, tipY + 4);
  const neck = Math.max(0.8, Math.min(anchor.width * 0.8, stemW));
  // Schulter: weitet den Hals über 3…16 mm auf die volle Stegbreite.
  const taper = Math.min(16, Math.max(3, (stemW - neck) * 2.4));
  const shoulderY = Math.max(top - taper, tipY + 1.5);

  const pts = [
    [x + neck / 2, top],
    [x + stemW / 2, shoulderY],
  ];

  if (pointed) {
    // Kegel: „Spitze ab“ sagt, über wie vielen Millimetern der Steg auf einen
    // Punkt zuläuft. Ohne eigenen Wert gilt die Stegbreite (wie bisher).
    const wanted = Number(tipTaper) > 0 ? Number(tipTaper) : Math.max(stemW * 0.9, 2.5);
    const cone = Math.min(wanted, Math.max(1.5, (shoulderY - tipY) * 0.85));
    pts.push([x + stemW / 2, tipY + cone], [x, tipY], [x - stemW / 2, tipY + cone]);
  } else {
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const a = (Math.PI * i) / steps;
      pts.push([x + r * Math.cos(a), tipY - r * Math.sin(a)]);
    }
  }
  pts.push([x - stemW / 2, shoulderY], [x - neck / 2, top]);
  return pts;
}

/* ------------------------------------------------------------------ */
/* Modell bauen                                                        */
/* ------------------------------------------------------------------ */

/**
 * @param {object} o
 * @param {object} o.font          opentype-Font
 * @param {string} o.text          Text (Zeilenumbruch = neue Zeile)
 * @param {number} o.widthMM       Gesamtbreite in mm
 * @param {number} o.thicknessMM   Dicke/Extrusion in mm
 * @param {number} o.tracking      Laufweite in em
 * @param {number} o.connect       erzwungene Überlappung (Anteil der Schriftgröße)
 * @param {number} o.slant         Schrägstellung (0 = aufrecht, 0.22 = deutlich kursiv)
 * @param {object} o.stick         { enabled, lengthMM, widthMM, offsetMM, marks, face, tip, tipTaper, fullThickness, thicknessMM }
 *                                 marks = Zeichen-Indizes, die je einen Stiel bekommen (leer = ein Stiel)
 * @param {Array}  o.nudges        je Zeichen { dx, dy } in mm (Feinjustage)
 * @param {boolean} o.heartDots    i- und j-Punkte als Herz an den Buchstaben hängen
 * @param {number}  o.heartScale   Herzgröße als Faktor (1 = automatisch)
 * @param {number}  o.letterOffsetMM Zuschlag in mm je Seite, um den die Buchstaben dicker werden (0 = unverändert)
 */
export function buildTopper(o) {
  const font = o.font;
  const widthMM = Math.max(5, Number(o.widthMM) || 80);
  const thickness = Math.max(0.4, Number(o.thicknessMM) || 4);
  const opts = {
    fontSize: 1000,
    tracking: Number(o.tracking) || 0,
    connect: o.connect == null ? 0.055 : Number(o.connect),
    tolerance: Number(o.tolerance) || 0.9,
    slant: Number(o.slant) || 0,
  };

  const layout = layoutText(font, o.text || '', opts);
  if (layout.contours.length === 0) {
    return { triangles: [], shapes: 0, bridges: 0, size: { width: 0, height: 0, depth: thickness }, empty: true, layout };
  }

  const box = layout.box;
  const scale = widthMM / Math.max(box.width, 1e-6);

  // Konturen auf mm skalieren und zentrieren
  const cx = (box.xMin + box.xMax) / 2;
  const cy = (box.yMin + box.yMax) / 2;
  const em = 1000 * scale; // mm pro em (fontSize ist 1000)
  const nudges = Array.isArray(o.nudges) ? o.nudges : [];

  // Je Zeichen ein Ring-Satz in mm, bereits zentriert und von Hand verschoben.
  const itemRings = [];
  const itemChars = [];
  const itemLine = [];
  let index = 0;
  for (let li = 0; li < layout.lines.length; li++) {
    for (const item of layout.lines[li].line.items) {
      const nudge = nudges[index] || {};
      const dx = Number(nudge.dx) || 0;
      const dy = Number(nudge.dy) || 0;
      const rings = item.contours.map((ring) => ring.map(([x, y]) => [(x - cx) * scale + dx, (y - cy) * scale + dy]));
      itemRings.push(rings);
      itemChars.push(item.ch);
      itemLine.push(li);
      index += 1;
    }
  }

  // Herzen erst nach allen Zeichen setzen: so sind die Nachbarn bekannt.
  if (o.heartDots) {
    const heartScale = Math.max(0.5, Math.min(2, Number(o.heartScale) || 1));
    for (let i = 0; i < itemRings.length; i++) {
      // Nur i und j haben einen abgesetzten Punkt, der zum Herz werden kann.
      if (itemChars[i] !== 'i' && itemChars[i] !== 'j') continue;
      const others = [];
      for (let j = 0; j < itemRings.length; j++) if (j !== i) others.push(...itemRings[j]);
      itemRings[i] = heartsForDots(itemRings[i], others, heartScale);
    }
  }

  // Buchstaben dicker: jeden Umriss um den Zuschlag nach außen aufdicken
  // (Löcher werden dabei kleiner). Bei 0 bleibt die Geometrie unverändert.
  // Die Breite bleibt wie eingestellt: das verdickte Ergebnis wird auf die
  // Breite ohne Zuschlag gebracht, damit der Topper nicht breiter wird.
  const letterOffset = Math.max(0, Math.min(2, Number(o.letterOffsetMM) || 0));
  if (letterOffset > 0) {
    const before = bboxOf(itemRings.flat());
    const thick = itemRings.map((rings) => (rings.length ? offsetContours(rings, letterOffset) : rings));
    const after = bboxOf(thick.flat());
    const k = after.width > 1e-6 ? before.width / after.width : 1;
    const bx = (before.xMin + before.xMax) / 2;
    const by = (before.yMin + before.yMax) / 2;
    for (let i = 0; i < thick.length; i++) {
      itemRings[i] = thick[i].map((ring) => ring.map(([x, y]) => [bx + (x - bx) * k, by + (y - by) * k]));
    }
  }

  const shapes = [];
  for (const rings of itemRings) if (rings.length) shapes.push(...shapesFromContours(rings));

  // Verbindungsstücke sind eigene Körper wie die Buchstaben selbst und
  // überlappen sie; Slicer verschmelzen überlappende Körper. Sie werden nach
  // dem Verschieben gesetzt, damit sie die eingestellten Positionen nutzen.
  const bridgeWidth = Math.min(Math.max(estimateStrokeWidth(itemRings), 0.03 * em), 0.1 * em);
  const touching = Math.max(0.002 * em, 0.001);
  const bridges = [];
  for (let j = 1; j < itemRings.length; j++) {
    const a = itemRings[j - 1];
    const b = itemRings[j];
    if (itemLine[j] !== itemLine[j - 1] || !a.length || !b.length) continue;
    // Grundlinie der Zeile: dort verbindet Schreibschrift ihre Buchstaben
    const baseY = (layout.lines[itemLine[j]].dy - cy) * scale;
    const gap = closestGap(a, b, [baseY - 0.06 * em, baseY + 0.28 * em]);
    if (gap.a && gap.d > touching) bridges.push(capsuleRing(gap.a, gap.b, bridgeWidth));
  }
  for (const ring of bridges) shapes.push(...shapesFromContours([ring]));

  const triangles = extrudeShapes(shapes, thickness, 0);

  let meshBox = null;
  let size = { width: 0, height: 0, depth: thickness };
  if (shapes.length) {
    meshBox = bboxOf(shapes.flatMap((s) => [s.outer, ...s.holes]));
    size = { width: meshBox.width, height: meshBox.height, depth: thickness, yMin: meshBox.yMin, yMax: meshBox.yMax };
  }

  // Optionaler Halter-Steg: setzt spitz im Schriftzug an (Oberkante dadurch
  // unsichtbar) und ist dünner als die Platte, liegt aber bündig mit einer
  // Plattenseite, damit der Topper flach auf dem Druckbett aufliegt.
  if (o.stick && o.stick.enabled && meshBox) {
    const stemW = Math.max(1.5, Math.min(20, Number(o.stick.widthMM) || 6));
    const stemLen = Math.max(5, Math.min(300, Number(o.stick.lengthMM) || 90));
    const rings = shapes.flatMap((s) => [s.outer, ...s.holes]);
    const centerX = (meshBox.xMin + meshBox.xMax) / 2;
    const tipShape = o.stick.tip === 'point' ? 'point' : 'round';
    const tipTaper = Math.max(0, Math.min(60, Number(o.stick.tipTaper) || 0));
    // Ohne Haken: ein Stiel an der eingestellten Position. Mit Haken: je
    // gewähltem Buchstaben ein Stiel, der sich unter diesem Buchstaben ansetzt.
    const targets = [];
    const marks = Array.isArray(o.stick.marks) ? [...new Set(o.stick.marks)] : [];
    for (const idx of marks) {
      const charRings = itemRings[idx];
      if (!charRings || !charRings.length) continue;
      const charBox = bboxOf(charRings);
      targets.push({ rings: charRings, offset: (charBox.xMin + charBox.xMax) / 2 - centerX });
    }
    if (!targets.length) targets.push({ rings, offset: Number(o.stick.offsetMM) || 0 });

    const stemShapes = [];
    for (const target of targets) {
      const anchor = findStemAnchor(target.rings, meshBox, stemW, target.offset);
      const ring = stemOutline(anchor, stemW, stemLen, meshBox, tipShape, tipTaper);
      stemShapes.push(...shapesFromContours([ring]));
    }
    if (stemShapes.length) {
      // Dicke des Stegs: eigener Wert (thicknessMM), sonst volle Plattendicke
      // (fullThickness), sonst etwas dünner als die Platte. Der Steg liegt mit
      // einer Seite glatt in einer Plattenebene: 'front' = Seite mit dem Namen
      // (Oberkante z = Dicke), 'back' = die andere (z = 0). Diese Seite steht
      // beim Drucken auf. Ein dickerer Steg darf über die Platte hinausragen.
      const wantedStem = Number(o.stick.thicknessMM);
      const stemThickness =
        Number.isFinite(wantedStem) && wantedStem > 0
          ? Math.max(0.6, Math.min(40, wantedStem))
          : o.stick.fullThickness
            ? thickness
            : Math.min(thickness, Math.max(1.1, thickness * 0.72));
      const stemZ = o.stick.face === 'back' ? 0 : thickness - stemThickness;
      triangles.push(...extrudeShapes(stemShapes, stemThickness, stemZ));
      shapes.push(...stemShapes);
    }
  }

  // Modell mittig auf den Ursprung legen (Druckbett-Mitte)
  let bxMin = Infinity;
  let byMin = Infinity;
  let bzMin = Infinity;
  let bxMax = -Infinity;
  let byMax = -Infinity;
  let bzMax = -Infinity;
  for (const t of triangles) {
    for (const p of t) {
      if (p[0] < bxMin) bxMin = p[0];
      if (p[1] < byMin) byMin = p[1];
      if (p[2] < bzMin) bzMin = p[2];
      if (p[0] > bxMax) bxMax = p[0];
      if (p[1] > byMax) byMax = p[1];
      if (p[2] > bzMax) bzMax = p[2];
    }
  }
  if (Number.isFinite(bxMin)) {
    const dx = (bxMin + bxMax) / 2;
    const dy = (byMin + byMax) / 2;
    // Nichts darf unter dem Druckbett liegen (dickerer Steg auf der Frontseite).
    const dz = Number.isFinite(bzMin) ? bzMin : 0;
    const moved = new Set();
    for (const t of triangles) {
      for (const p of t) {
        if (moved.has(p)) continue; // geteilte Punkte nur einmal verschieben
        moved.add(p);
        p[0] -= dx;
        p[1] -= dy;
        p[2] -= dz;
      }
    }
    size = { width: bxMax - bxMin, height: byMax - byMin, depth: bzMax - bzMin };
  }

  return { triangles, shapes: shapes.length, bridges: bridges.length, size, empty: false, layout };
}

/* ------------------------------------------------------------------ */
/* STL                                                                 */
/* ------------------------------------------------------------------ */

export function trianglesToSTL(triangles) {
  const count = triangles.length;
  const buffer = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buffer);
  const encoder = new TextEncoder();
  const header = encoder.encode('Cake Topper STL - generated');
  new Uint8Array(buffer, 0, Math.min(80, header.length)).set(header.subarray(0, 80));
  view.setUint32(80, count, true);

  let offset = 84;
  for (let t = 0; t < count; t++) {
    const [a, b, c] = triangles[t];
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    view.setFloat32(offset, nx, true);
    view.setFloat32(offset + 4, ny, true);
    view.setFloat32(offset + 8, nz, true);
    offset += 12;
    for (const p of [a, b, c]) {
      view.setFloat32(offset, p[0], true);
      view.setFloat32(offset + 4, p[1], true);
      view.setFloat32(offset + 8, p[2], true);
      offset += 12;
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return buffer;
}
