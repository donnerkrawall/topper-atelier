import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { FONTS, parseFont, buildTopper, trianglesToSTL } from './topper-core.js';

/* ------------------------------------------------------------------ */
/* Zustand                                                             */
/* ------------------------------------------------------------------ */

const PRESETS = [
  { name: 'Rosé', hex: '#f2bac8' },
  { name: 'Altrosa', hex: '#c97f92' },
  { name: 'Bordeaux', hex: '#7c2c3e' },
  { name: 'Weiß', hex: '#fbf8f4' },
  { name: 'Schwarz', hex: '#2b2427' },
  { name: 'Gold', hex: '#c9a227', metal: 0.85, rough: 0.3 },
  { name: 'Silber', hex: '#b9bfc6', metal: 0.85, rough: 0.24 },
  { name: 'Mint', hex: '#a9d4c7' },
  { name: 'Lavendel', hex: '#c6b6de' },
  { name: 'Terrakotta', hex: '#c5795c' },
];

const state = {
  text: 'Emilia',
  fontId: 'sacramento',
  color: PRESETS[1].hex,
  metal: 0.04,
  rough: 0.45,
  width: 90,
  thickness: 4,
  connect: 40,
  nudges: [],
  stick: false,
  stickLength: 90,
  stickWidth: 6,
  stickOffset: 0,
  stickFace: 'front',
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
  stickFaceField: document.getElementById('stickFaceField'),
  advanced: document.getElementById('advanced'),
  advancedInner: document.getElementById('advancedInner'),
  advancedToggle: document.getElementById('advancedToggle'),
  letterThickness: document.getElementById('letterThickness'),
  letterThicknessLabel: document.getElementById('letterThicknessLabel'),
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
