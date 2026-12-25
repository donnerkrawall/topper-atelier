import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { FONTS, parseFont, buildTopper, trianglesToSTL } from './topper-core.js';

/* ------------------------------------------------------------------ */
/* Zustand                                                             */
/* ------------------------------------------------------------------ */

const PRESETS = [
  { name: 'Jet-Schwarz', hex: '#141414' },
  { name: 'Jade-Weiß', hex: '#f0f5ef' },
  { name: 'Sakura-Pink', hex: '#e8a4b8' },
  { name: 'Kobalt-Blau', hex: '#2e7dd1' },
  { name: 'Cyan', hex: '#30cbd8' },
  { name: 'Eis-Blau', hex: '#a8dce8' },
];

const DEFAULT_COLOR = PRESETS.find((p) => p.name === 'Sakura-Pink').hex;

const state = {
  text: 'Emilia',
  fontId: 'sacramento',
  color: DEFAULT_COLOR,
  metal: 0.04,
  rough: 0.45,
  width: 90,
  thickness: 4,
  letterOffset: 0,
  connect: 40,
  nudges: [],
  stems: [],
  stick: true,
  stickLength: 90,
  stickWidth: 6,
  stickOffset: 0,
  stickFace: 'front',
  stickTip: 'round',
  stickTaper: 5,
  heartDots: false,
  heartScale: 100,
  stickFull: false,
  stemThickness: null,
  advancedOpen: false,
};

const els = {
  text: document.getElementById('text'),
  font: document.getElementById('font'),
  fontFile: document.getElementById('fontFile'),
  fontHint: document.getElementById('fontHint'),
  swatches: document.getElementById('swatches'),
  color: document.getElementById('color'),
  colorValue: document.getElementById('colorValue'),
  pipette: document.getElementById('pipette'),
  width: document.getElementById('width'),
  thickness: document.getElementById('thickness'),
  connect: document.getElementById('connect'),
  connectValue: document.getElementById('connectValue'),
  nudgeList: document.getElementById('nudgeList'),
  nudgeReset: document.getElementById('nudgeReset'),
  stick: document.getElementById('stick'),
  stickOptions: document.getElementById('stickOptions'),
  stickLength: document.getElementById('stickLength'),
  stickWidth: document.getElementById('stickWidth'),
  stickOffset: document.getElementById('stickOffset'),
  stickOffsetValue: document.getElementById('stickOffsetValue'),
  stickFaceInputs: Array.from(document.querySelectorAll('input[name="stickFace"]')),
  stickFull: document.getElementById('stickFull'),
  stickTipInputs: Array.from(document.querySelectorAll('input[name="stickTip"]')),
  stickTaper: document.getElementById('stickTaper'),
  stickTaperField: document.getElementById('stickTaperField'),
  heartDots: document.getElementById('heartDots'),
  heartSizeField: document.getElementById('heartSizeField'),
  heartSize: document.getElementById('heartSize'),
  heartSizeValue: document.getElementById('heartSizeValue'),
  stickFaceField: document.getElementById('stickFaceField'),
  advanced: document.getElementById('advanced'),
  advancedInner: document.getElementById('advancedInner'),
  advancedToggle: document.getElementById('advancedToggle'),
  letterThickness: document.getElementById('letterThickness'),
  letterThicknessLabel: document.getElementById('letterThicknessLabel'),
  letterOffset: document.getElementById('letterOffset'),
  letterOffsetValue: document.getElementById('letterOffsetValue'),
  stemThickness: document.getElementById('stemThickness'),
  stemThicknessField: document.getElementById('stemThicknessField'),
  download: document.getElementById('download'),
  status: document.getElementById('status'),
  stage: document.querySelector('.stage'),
  stageEmpty: document.getElementById('stageEmpty'),
  specWidth: document.getElementById('specWidth'),
  specHeight: document.getElementById('specHeight'),
  specDepth: document.getElementById('specDepth'),
  specTris: document.getElementById('specTris'),
};

const nf = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('de-DE');

/* ------------------------------------------------------------------ */
/* Schriften                                                           */
/* ------------------------------------------------------------------ */

const fontCache = new Map();
const customFonts = [];

function fontOptions() {
  return [...FONTS, ...customFonts];
}

async function getFont(id) {
  if (fontCache.has(id)) return fontCache.get(id);
  const custom = customFonts.find((f) => f.id === id);
  const font = custom
    ? parseFont(custom.buffer.slice(0))
    : parseFont(await (await fetch(FONTS.find((f) => f.id === id).file)).arrayBuffer());
  fontCache.set(id, font);
  return font;
}

function populateFontSelect() {
  els.font.innerHTML = '';
  for (const meta of fontOptions()) {
    const opt = document.createElement('option');
    opt.value = meta.id;
    opt.textContent = meta.custom ? `${meta.name} (eigene)` : meta.name;
    opt.selected = meta.id === state.fontId;
    els.font.append(opt);
  }
}

async function addCustomFont(file) {
  els.status.className = 'status';
  els.status.textContent = 'Schrift wird geladen …';
  try {
    const buffer = await file.arrayBuffer();
    const font = parseFont(buffer);
    if (!font.unitsPerEm) throw new Error('Keine gültige Schriftdatei');
    const id = `custom-${customFonts.length + 1}`;
    const name = file.name.replace(/\.(ttf|otf)$/i, '');
    customFonts.push({ id, name, buffer, custom: true });
    fontCache.set(id, font);
    state.fontId = id;
    populateFontSelect();
    els.fontHint.textContent = `Eigene Schrift: ${name}`;
    await rebuild();
  } catch (err) {
    els.status.className = 'status error';
    els.status.textContent = 'Diese Datei konnte nicht als Schrift gelesen werden. Bitte TTF oder OTF verwenden.';
  }
}

/* ------------------------------------------------------------------ */
/* 3D-Ansicht                                                          */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 1, 6000);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.09;
controls.rotateSpeed = 0.85;
controls.zoomSpeed = 0.8;
controls.enablePan = false;

scene.add(new THREE.HemisphereLight(0xfff6f2, 0xc4a9a6, 1.15));

const keyLight = new THREE.DirectionalLight(0xfff2ea, 2.1);
keyLight.position.set(-160, 230, 270);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffe0e8, 0.95);
fillLight.position.set(260, -90, 150);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffffff, 1.5);
rimLight.position.set(70, -70, -240);
scene.add(rimLight);

const material = new THREE.MeshPhysicalMaterial({
  color: state.color,
  roughness: state.rough,
  metalness: state.metal,
  clearcoat: 0.4,
  clearcoatRoughness: 0.4,
  side: THREE.FrontSide,
});

let mesh = null;

function applyMaterial() {
  material.color.set(state.color);
  material.metalness = state.metal;
  material.roughness = state.rough;
  material.needsUpdate = true;
}

function updateMesh(model) {
  if (mesh) {
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh = null;
  }
  if (!model.triangles.length) return;

  const count = model.triangles.length * 3;
  const positions = new Float32Array(count * 3);
  let i = 0;
  for (const tri of model.triangles) {
    for (const p of tri) {
      positions[i++] = p[0];
      positions[i++] = p[1];
      positions[i++] = p[2];
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
}

let fitHeight = 0;

function frameModel(size) {
  const target = new THREE.Vector3(0, 0, size.depth * 0.5);
  const fov = (camera.fov * Math.PI) / 180;
  const aspect = Math.max(camera.aspect, 0.4);
  const hFov = 2 * Math.atan(Math.tan(fov / 2) * aspect);
  const distV = size.height / 2 / Math.tan(fov / 2);
  const distH = size.width / 2 / Math.tan(hFov / 2);
  const radius = Math.max(distV, distH, 30) * 1.28 + size.depth;

  let dir = camera.position.clone().sub(controls.target);
  if (!Number.isFinite(dir.length()) || dir.length() < 1e-3) dir = new THREE.Vector3(0.45, 0.38, 1);
  dir.normalize();

  controls.target.copy(target);
  camera.position.copy(target).add(dir.multiplyScalar(radius));
  controls.minDistance = Math.max(15, radius * 0.3);
  controls.maxDistance = radius * 5;
  controls.update();
}

function resize() {
  const rect = els.stage.getBoundingClientRect();
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

new ResizeObserver(resize).observe(els.stage);
resize();
controls.target.set(0, 0, 2);
camera.position.set(42, 36, 120);
controls.update();

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

/* ------------------------------------------------------------------ */
/* UI aufbauen                                                         */
/* ------------------------------------------------------------------ */

function buildSwatches() {
  els.swatches.innerHTML = '';
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swatch';
    btn.title = preset.name;
    btn.setAttribute('aria-label', preset.name);
    btn.style.background = preset.metal
      ? `linear-gradient(135deg, #f0e3b0 0%, ${preset.hex} 45%, #8f7118 100%)`
      : preset.hex;
    btn.addEventListener('click', () => {
      state.color = preset.hex;
      state.metal = preset.metal || 0.04;
      state.rough = preset.rough || 0.45;
      syncColorUI();
      applyMaterial();
    });
    els.swatches.append(btn);
  }
  syncColorUI();
}

function syncColorUI() {
  for (const [i, btn] of [...els.swatches.children].entries()) {
    btn.setAttribute('aria-pressed', String(PRESETS[i].hex.toLowerCase() === state.color.toLowerCase()));
  }
  els.color.value = state.color;
  els.colorValue.textContent = state.color.toUpperCase();
  els.pipette.style.background = state.color;
}

const CONNECT_WORDS = [
  [15, 'locker'],
  [55, 'verbunden'],
  [80, 'eng'],
  [101, 'stark überlappend'],
];

function connectLabel(v) {
  return CONNECT_WORDS.find(([max]) => v < max)[1];
}

/* Zeichenliste wie im Layout: getrimmte Zeilen, Zeichen für Zeichen. */
function layoutChars(text) {
  const chars = [];
  for (const line of String(text).split(/\r?\n/).map((l) => l.trim())) {
    if (!line) continue;
    for (const ch of Array.from(line)) chars.push({ char: ch, blank: ch.trim() === '' });
  }
  return chars;
}

function renderNudges(chars) {
  els.nudgeList.innerHTML = '';
  chars.forEach((c, i) => {
    const row = document.createElement('div');
    row.className = c.blank ? 'nudge-row is-blank' : 'nudge-row';

    const name = document.createElement('span');
    name.className = 'nudge-char';
    name.textContent = c.blank ? '␣' : c.char;
    row.append(name);

    for (const axis of ['dx', 'dy']) {
      const cell = document.createElement('label');
      cell.className = 'nudge-cell';
      const sign = document.createElement('span');
      sign.textContent = axis === 'dx' ? '↔' : '↕';
      const input = document.createElement('input');
      input.type = 'number';
      input.step = '0.5';
      input.min = '-40';
      input.max = '40';
      input.value = String(state.nudges[i]?.[axis] || 0);
      input.disabled = c.blank;
      input.setAttribute(
        'aria-label',
        `${c.blank ? 'Leerzeichen' : c.char} ${axis === 'dx' ? 'seitlich' : 'hoch/runter'} in mm`
      );
      input.dataset.i = String(i);
      input.dataset.axis = axis;
      input.addEventListener('input', onNudgeInput);
      cell.append(sign, input);
      row.append(cell);
    }
    // Dritte Spalte: Haken setzt einen Stiel unter diesen Buchstaben.
    const stemCell = document.createElement('label');
    stemCell.className = 'nudge-stem';
    const stemBox = document.createElement('input');
    stemBox.type = 'checkbox';
    stemBox.checked = Boolean(state.stems[i]);
    stemBox.disabled = c.blank;
    stemBox.dataset.i = String(i);
    stemBox.title = 'Stiel unter diesem Buchstaben';
    stemBox.setAttribute('aria-label', `Stiel unter ${c.blank ? 'Leerzeichen' : c.char}`);
    stemBox.addEventListener('change', onStemToggle);
    stemCell.append(stemBox);
    row.append(stemCell);

    els.nudgeList.append(row);
  });
}

function refreshNudges() {
  const chars = layoutChars(state.text);
  state.nudges = chars.map((_, i) => state.nudges[i] || { dx: 0, dy: 0 });
  state.stems = chars.map((_, i) => Boolean(state.stems[i]));
  renderNudges(chars);
}

function onStemToggle(event) {
  const i = Number(event.target.dataset.i);
  state.stems[i] = event.target.checked;
  debouncedRebuild();
}

function onNudgeInput(event) {
  const i = Number(event.target.dataset.i);
  const axis = event.target.dataset.axis;
  const v = Number(event.target.value);
  if (!state.nudges[i]) state.nudges[i] = { dx: 0, dy: 0 };
  state.nudges[i][axis] = Number.isFinite(v) ? Math.max(-40, Math.min(40, v)) : 0;
  debouncedRebuild();
}

/** Standard-Stegdicke: etwas dünner als die Schrift (wie bisher). */
function autoStemThickness() {
  const v = Math.min(state.thickness, Math.max(1.1, state.thickness * 0.72));
  return Math.round(v * 10) / 10;
}

function stemThicknessValue() {
  return state.stemThickness == null ? autoStemThickness() : state.stemThickness;
}

/** Dicke-Felder unten: Schrift immer, Stiel nur bei getrennter Einstellung. */
function syncThicknessUI() {
  els.letterThickness.value = String(state.thickness);
  els.stemThickness.value = String(stemThicknessValue());
  els.stickFull.checked = state.stickFull;
  els.stemThicknessField.hidden = !state.stick || state.stickFull;
  els.letterThicknessLabel.textContent = state.stickFull ? 'Schrift & Stiel' : 'Schrift';
}

function syncSizeUI() {
  els.width.value = String(state.width);
  syncThicknessUI();
  els.connect.value = String(state.connect);
  els.connectValue.textContent = connectLabel(state.connect);
  els.letterOffset.value = String(state.letterOffset);
  els.letterOffsetValue.textContent = `${nf.format(state.letterOffset)} mm Zuschlag`;
  els.stick.checked = state.stick;
  els.heartDots.checked = state.heartDots;
  els.heartSize.value = String(state.heartScale);
  els.heartSizeValue.textContent = `${state.heartScale} %`;
  els.heartSizeField.hidden = !state.heartDots;
  els.stickOptions.hidden = !state.stick;
  els.stickLength.value = String(state.stickLength);
  els.stickWidth.value = String(state.stickWidth);
  els.stickOffset.value = String(state.stickOffset);
  syncStickOffsetLabel();
  // In voller Plattendicke ist der Steg beidseitig bündig – die Seitenwahl fällt weg.
  els.stickFaceField.hidden = state.stickFull;
  for (const input of els.stickFaceInputs) input.checked = input.value === state.stickFace;
  for (const input of els.stickTipInputs) input.checked = input.value === state.stickTip;
  els.stickTaper.value = String(state.stickTaper);
  // „Spitze ab“ ergibt nur bei spitzem Ende einen Sinn.
  els.stickTaperField.hidden = !state.stick || state.stickTip !== 'point';
}

function syncStickOffsetLabel() {
  const v = state.stickOffset;
  const side = v === 0 ? 'mittig' : `${v > 0 ? 'rechts' : 'links'} ${nf.format(Math.abs(v))} mm`;
  els.stickOffsetValue.textContent = side;
}

/** Extras sind zugeklappt, bis man „Weitere Einstellungen“ antippt. */
function syncAdvancedUI() {
  const open = state.advancedOpen;
  els.advanced.classList.toggle('is-open', open);
  els.advancedToggle.setAttribute('aria-expanded', String(open));
  els.advancedInner.inert = !open;
  els.advancedToggle.querySelector('.advanced-toggle-text').textContent = open
    ? 'Weniger anzeigen'
    : 'Weitere Einstellungen';
}

/* ------------------------------------------------------------------ */
/* Modell bauen                                                        */
/* ------------------------------------------------------------------ */

let current = null;
let rebuildToken = 0;

async function rebuild() {
  const token = ++rebuildToken;
  els.status.className = 'status';
  els.status.textContent = 'Geometrie wird berechnet …';

  let font;
  try {
    font = await getFont(state.fontId);
  } catch (err) {
    els.status.className = 'status error';
    els.status.textContent = 'Schrift konnte nicht geladen werden.';
    return;
  }
  if (token !== rebuildToken) return;

  const fontMeta = fontOptions().find((f) => f.id === state.fontId);
  const model = buildTopper({
    font,
    slant: fontMeta?.slant || 0,
    text: state.text,
    widthMM: state.width,
    thicknessMM: state.thickness,
    letterOffsetMM: state.letterOffset,
    tracking: 0,
    connect: (state.connect / 100) * 0.13,
    heartDots: state.heartDots,
    heartScale: state.heartScale / 100,
    nudges: state.nudges,
    stick: {
      enabled: state.stick,
      lengthMM: state.stickLength,
      widthMM: state.stickWidth,
      offsetMM: state.stickOffset,
      marks: state.stems.map((on, i) => (on ? i : -1)).filter((i) => i >= 0),
      face: state.stickFace,
      tip: state.stickTip,
      tipTaper: state.stickTaper,
      fullThickness: state.stickFull,
      thicknessMM: state.stickFull ? undefined : stemThicknessValue(),
    },
  });
  if (token !== rebuildToken) return;

  current = model;
  updateMesh(model);

  const empty = !model.triangles.length;
  els.stageEmpty.hidden = !empty;
  els.download.disabled = empty;

  if (empty) {
    els.status.textContent = 'Text eingeben, dann kann die STL gespeichert werden.';
    els.specWidth.textContent = '–';
    els.specHeight.textContent = '–';
    els.specDepth.textContent = '–';
    els.specTris.textContent = '–';
    return;
  }

  els.specWidth.textContent = `${nf.format(model.size.width)} mm`;
  els.specHeight.textContent = `${nf.format(model.size.height)} mm`;
  els.specDepth.textContent = `${nf.format(model.size.depth)} mm`;
  els.specTris.textContent = nf0.format(model.triangles.length);

  const kb = (84 + model.triangles.length * 50) / 1024;
  els.status.textContent = `Bereit: STL mit ${nf0.format(model.triangles.length)} Dreiecken, ${nf.format(kb)} kB.`;

  if (Math.abs(model.size.height - fitHeight) > Math.max(4, fitHeight * 0.12)) {
    fitHeight = model.size.height;
    frameModel(model.size);
  }
}

/* ------------------------------------------------------------------ */
/* Ereignisse                                                          */
/* ------------------------------------------------------------------ */

let textTimer = null;
els.text.addEventListener('input', () => {
  state.text = els.text.value;
  refreshNudges();
  clearTimeout(textTimer);
  textTimer = setTimeout(rebuild, 140);
});

els.font.addEventListener('change', () => {
  state.fontId = els.font.value;
  els.fontHint.textContent = FONTS.find((f) => f.id === state.fontId)?.note || 'Eigene Schrift';
  rebuild();
});

els.fontFile.addEventListener('change', () => {
  const file = els.fontFile.files?.[0];
  if (file) addCustomFont(file);
  els.fontFile.value = '';
});

els.color.addEventListener('input', () => {
  state.color = els.color.value;
  state.metal = 0.04;
  state.rough = 0.45;
  syncColorUI();
  applyMaterial();
});

els.width.addEventListener('input', () => {
  const v = Number(els.width.value);
  if (!Number.isFinite(v) || v < 10) return;
  state.width = Math.min(400, v);
  debouncedRebuild();
});

function setLetterThickness(raw, source) {
  const v = Number(raw);
  if (!Number.isFinite(v) || v <= 0) return;
  state.thickness = Math.max(0.6, Math.min(20, v));
  if (source !== els.thickness) els.thickness.value = String(state.thickness);
  if (source !== els.letterThickness) els.letterThickness.value = String(state.thickness);
  if (state.stemThickness == null) els.stemThickness.value = String(autoStemThickness());
  debouncedRebuild();
}

els.thickness.addEventListener('input', () => setLetterThickness(els.thickness.value, els.thickness));
els.letterThickness.addEventListener('input', () =>
  setLetterThickness(els.letterThickness.value, els.letterThickness)
);
els.letterOffset.addEventListener('input', () => {
  const v = Number(els.letterOffset.value);
  state.letterOffset = Number.isFinite(v) ? Math.max(0, Math.min(2, v)) : 0;
  els.letterOffsetValue.textContent = `${nf.format(state.letterOffset)} mm Zuschlag`;
  debouncedRebuild();
});

els.stemThickness.addEventListener('input', () => {
  const v = Number(els.stemThickness.value);
  if (!Number.isFinite(v) || v <= 0) return;
  state.stemThickness = Math.max(0.6, Math.min(40, v));
  debouncedRebuild();
});

els.connect.addEventListener('input', () => {
  state.connect = Number(els.connect.value);
  els.connectValue.textContent = connectLabel(state.connect);
  debouncedRebuild();
});

els.advancedToggle.addEventListener('click', () => {
  state.advancedOpen = !state.advancedOpen;
  syncAdvancedUI();
});

els.nudgeReset.addEventListener('click', () => {
  state.nudges = state.nudges.map(() => ({ dx: 0, dy: 0 }));
  renderNudges(layoutChars(state.text));
  rebuild();
});

els.stick.addEventListener('change', () => {
  state.stick = els.stick.checked;
  els.stickOptions.hidden = !state.stick;
  syncThicknessUI();
  rebuild();
});

els.heartDots.addEventListener('change', () => {
  state.heartDots = els.heartDots.checked;
  els.heartSizeField.hidden = !state.heartDots;
  rebuild();
});

els.heartSize.addEventListener('input', () => {
  state.heartScale = Math.max(60, Math.min(200, Number(els.heartSize.value) || 100));
  els.heartSizeValue.textContent = `${state.heartScale} %`;
  debouncedRebuild();
});

els.stickLength.addEventListener('input', () => {
  const v = Number(els.stickLength.value);
  if (!Number.isFinite(v) || v <= 0) return;
  state.stickLength = v;
  debouncedRebuild();
});

els.stickWidth.addEventListener('input', () => {
  const v = Number(els.stickWidth.value);
  if (!Number.isFinite(v) || v <= 0) return;
  state.stickWidth = v;
  debouncedRebuild();
});

els.stickFull.addEventListener('change', () => {
  state.stickFull = els.stickFull.checked;
  syncThicknessUI();
  els.stickFaceField.hidden = state.stickFull;
  rebuild();
});

for (const input of els.stickFaceInputs) {
  input.addEventListener('change', () => {
    if (!input.checked) return;
    state.stickFace = input.value;
    debouncedRebuild();
  });
}

for (const input of els.stickTipInputs) {
  input.addEventListener('change', () => {
    if (!input.checked) return;
    state.stickTip = input.value;
    els.stickTaperField.hidden = !state.stick || state.stickTip !== 'point';
    debouncedRebuild();
  });
}

els.stickTaper.addEventListener('input', () => {
  const v = Number(els.stickTaper.value);
  if (!Number.isFinite(v) || v <= 0) return;
  state.stickTaper = Math.max(1, Math.min(60, v));
  debouncedRebuild();
});

els.stickOffset.addEventListener('input', () => {
  const v = Number(els.stickOffset.value);
  state.stickOffset = Number.isFinite(v) ? Math.max(-80, Math.min(80, v)) : 0;
  syncStickOffsetLabel();
  debouncedRebuild();
});

let paramTimer = null;
function debouncedRebuild() {
  clearTimeout(paramTimer);
  paramTimer = setTimeout(rebuild, 90);
}

function slugify(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

els.download.addEventListener('click', () => {
  if (!current || !current.triangles.length) return;
  const stl = trianglesToSTL(current.triangles);
  const blob = new Blob([stl], { type: 'model/stl' });
  const url = URL.createObjectURL(blob);
  const firstLine = state.text.split(/\r?\n/).find((l) => l.trim()) || 'topper';
  const fontMeta = fontOptions().find((f) => f.id === state.fontId);
  const name = `topper-${slugify(firstLine) || 'design'}-${slugify(fontMeta?.name || 'schrift')}.stl`;
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  els.status.textContent = `${name} gespeichert – ${nf.format(blob.size / 1024)} kB.`;
});

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

buildSwatches();
populateFontSelect();
syncSizeUI();
syncAdvancedUI();
refreshNudges();
applyMaterial();
frameModel({ width: 90, height: 40, depth: 4 });
rebuild();
