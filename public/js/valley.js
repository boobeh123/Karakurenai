import * as THREE from 'three';
import { createCanvas, createCanvasTexture } from './materials.js';
import { PAINTED_BLENDING } from './paint.js';
import { FX_LAYER } from './postPass.js';

// The valley behind the rapids in poem No. 77, painted on canvas the way anime backgrounds are
// painted on paper: soft washes of colour, with the crisp cel-shaded stream in front of them.

// The backdrop, in centimetres. Its sky ends in the scene's background colour, so tall phone
// screens can look over the top of it.
const BACKDROP = { width: 1400, height: 480, bottom: -30, z: -340 };
const BACKDROP_CANVAS = { width: 2048, height: 702 };
const TREE_CANVAS_SIZE = 512;

export const SKY_TOP_COLOR = '#262b5e';
const SKY = [
  [0, SKY_TOP_COLOR],
  [0.3, '#4a4682'],
  [0.52, '#8b68a0'],
  [0.68, '#d98a98'],
  [0.8, '#ffc08a'],
  [1, '#ffd9a6'],
];
// From the farthest ridge to the nearest. Heights are fractions of the canvas, from the top.
const RIDGES = [
  { height: 0.56, swing: 0.1, color: '#9a7fb0', mist: '#e8a99c' },
  { height: 0.64, swing: 0.08, color: '#6f6aa6', mist: '#c393a6' },
  { height: 0.73, swing: 0.06, color: '#475487', mist: '#8f7ba3' },
];
const FORESTS = [
  { height: 0.8, treeHeight: 46, color: '#2c4166', mist: '#5a6390' },
  { height: 0.87, treeHeight: 64, color: '#1b2e49', mist: '#2b4560' },
];
// Foliage, from the shade underneath to the last light on top
const FOLIAGE = ['#0f2634', '#173a45', '#23524f', '#3f7560', '#a9a06c'];

/**************************************************************
Helpers
***************************************************************/
// A wash: a soft-edged ellipse of see-through colour
function paintWash(context, { x, y, width, height, color, opacity }) {
  context.save();
  context.translate(x, y);
  context.scale(width / 2, height / 2);
  const wash = context.createRadialGradient(0, 0, 0, 0, 0, 1);
  wash.addColorStop(0, color);
  wash.addColorStop(1, `${color}00`);
  context.globalAlpha = opacity;
  context.fillStyle = wash;
  context.fillRect(-1, -1, 2, 2);
  context.restore();
}

/**************************************************************
Backdrop
***************************************************************/
function paintSky(context, random) {
  const { width, height } = BACKDROP_CANVAS;
  const sky = context.createLinearGradient(0, 0, 0, height * 0.9);
  SKY.forEach(([stop, color]) => sky.addColorStop(stop, color));
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);

  // Pigment pooling unevenly, as it dries on wet paper
  Array.from({ length: 40 }).forEach(() => {
    paintWash(context, {
      x: random() * width,
      y: height * (0.12 + random() * 0.6),
      width: 300 + random() * 500,
      height: 60 + random() * 120,
      color: random() < 0.5 ? '#f3a6a0' : '#5a4f94',
      opacity: 0.1,
    });
  });
  // Long evening clouds, lit from below
  Array.from({ length: 16 }).forEach(() => {
    const x = random() * width;
    const y = height * (0.2 + random() * 0.34);
    const cloudWidth = 260 + random() * 460;
    paintWash(context, { x, y, width: cloudWidth, height: 26, color: '#5d4f8c', opacity: 0.55 });
    paintWash(context, { x: x + 14, y: y + 9, width: cloudWidth * 0.86, height: 12, color: '#ffb59a', opacity: 0.7 });
  });
  // The sun has just gone down upstream, behind the waterfall
  paintWash(context, { x: width / 2, y: height * 0.78, width: 1100, height: 420, color: '#fff0c4', opacity: 0.85 });

  context.fillStyle = '#ffffff';
  Array.from({ length: 70 }).forEach(() => {
    context.globalAlpha = 0.25 + random() * 0.6;
    const size = 1 + random() * 1.4;
    context.fillRect(random() * width, random() * height * 0.26, size, size);
  });
  context.globalAlpha = 1;
}

// Fades from the ridge's own colour into the mist at its foot
function fillWithMist(context, { top, color, mist }) {
  const { width, height } = BACKDROP_CANVAS;
  const wash = context.createLinearGradient(0, top, 0, top + height * 0.2);
  wash.addColorStop(0, color);
  wash.addColorStop(1, mist);
  context.fillStyle = wash;
  context.lineTo(width, height);
  context.lineTo(0, height);
  context.closePath();
  context.fill();
}

function paintRidge(context, random, { height: level, swing, color, mist }) {
  const { width, height } = BACKDROP_CANVAS;
  const waves = [1.3, 2.9, 6.1, 13, 29].map((rate, index) => ({
    rate: rate * (0.9 + random() * 0.2),
    phase: random() * Math.PI * 2,
    size: 0.5 / (index + 1),
  }));
  context.beginPath();
  for (let x = 0; x <= width; x += 4) {
    const rise = waves.reduce((sum, { rate, phase, size }) => sum + Math.sin((x / width) * rate * Math.PI + phase) * size, 0);
    context.lineTo(x, height * (level - rise * swing));
  }
  fillWithMist(context, { top: height * (level - swing), color, mist });
}

function paintForestLine(context, random, { height: level, treeHeight, color, mist }) {
  const { width, height } = BACKDROP_CANVAS;
  const base = height * level;
  context.beginPath();
  context.moveTo(0, base);
  let x = 0;
  while (x < width) {
    const treeWidth = treeHeight * (0.3 + random() * 0.22);
    const top = base - treeHeight * (0.45 + random() * 0.75) - Math.sin((x / width) * 9) * treeHeight * 0.3;
    // A cedar: three ragged tiers narrowing to a tip
    [0.5, 0.28, 0.34, 0.14, 0.18].forEach((reach, step) => {
      context.lineTo(x + treeWidth * (0.5 - reach), THREE.MathUtils.lerp(base, top, (step + 0.6) / 5.4));
    });
    context.lineTo(x + treeWidth * 0.5, top);
    [0.18, 0.14, 0.34, 0.28, 0.5].forEach((reach, step) => {
      context.lineTo(x + treeWidth * (0.5 + reach), THREE.MathUtils.lerp(top, base, (step + 0.8) / 5.4));
    });
    x += treeWidth * 0.8;
  }
  context.lineTo(width, base);
  fillWithMist(context, { top: base - treeHeight, color, mist });
}

function createBackdrop(random) {
  const canvas = createCanvas(BACKDROP_CANVAS.width, BACKDROP_CANVAS.height);
  const context = canvas.getContext('2d');
  paintSky(context, random);
  RIDGES.forEach((ridge) => paintRidge(context, random, ridge));
  FORESTS.forEach((forest) => paintForestLine(context, random, forest));

  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(BACKDROP.width, BACKDROP.height),
    new THREE.MeshBasicMaterial({ map: createCanvasTexture(canvas) })
  );
  backdrop.position.set(0, BACKDROP.bottom + BACKDROP.height / 2, BACKDROP.z);
  backdrop.layers.set(FX_LAYER);
  return backdrop;
}

/**************************************************************
Trees
***************************************************************/
// A stand of broadleaf trees: every crown is hundreds of leaf dabs, dark ones first and the lit
// ones on top
function paintTrees(random) {
  const canvas = createCanvas(TREE_CANVAS_SIZE, TREE_CANVAS_SIZE);
  const context = canvas.getContext('2d');
  // Kept clear of the canvas edges, where a crown would be cut off in a straight line
  const crowns = Array.from({ length: 8 }, (_, index) => {
    const fromMiddle = Math.abs(index - 3.5) / 3.5;
    return {
      x: 124 + index * 38 + (random() - 0.5) * 24,
      y: 150 + fromMiddle * 90 + random() * 90,
      size: 92 - fromMiddle * 22 + random() * 12,
    };
  });

  context.strokeStyle = '#1a1c2c';
  context.lineCap = 'round';
  crowns.forEach(({ x, y }) => {
    context.lineWidth = 7 + random() * 6;
    context.beginPath();
    context.moveTo(x + (random() - 0.5) * 30, TREE_CANVAS_SIZE);
    context.quadraticCurveTo(x + (random() - 0.5) * 24, y + 120, x, y);
    context.stroke();
  });

  const paintDab = (x, y, size) => {
    context.beginPath();
    context.ellipse(x, y, size, size * 0.55, random() * Math.PI, 0, Math.PI * 2);
    context.fill();
  };
  crowns.forEach(({ x, y, size }) => {
    FOLIAGE.forEach((color, tone) => {
      context.fillStyle = color;
      // Lighter tones gather toward the top of the crown and thin out
      const spread = size * (1 - tone * 0.13);
      Array.from({ length: [170, 130, 90, 46, 16][tone] }).forEach(() => {
        const angle = random() * Math.PI * 2;
        const reach = Math.sqrt(random()) * spread;
        paintDab(
          x + Math.cos(angle) * reach * 1.15,
          y + Math.sin(angle) * reach * 0.8 - tone * size * 0.14,
          8 - tone * 0.9 + random() * 4
        );
      });
    });
  });
  // Undergrowth hides where the trunks meet the ground
  context.fillStyle = FOLIAGE[0];
  Array.from({ length: 260 }).forEach(() => {
    const reach = random();
    const x = TREE_CANVAS_SIZE / 2 + (random() - 0.5) * (TREE_CANVAS_SIZE - 90) * (1 - reach * 0.4);
    paintDab(x, TREE_CANVAS_SIZE - reach ** 2 * 110, 10 + random() * 8);
  });
  return createCanvasTexture(canvas);
}

// Stands of trees along both banks, thinning into the evening haze upstream
function createForest(random, hazeColor) {
  const group = new THREE.Group();
  const textures = [paintTrees(random), paintTrees(random)];
  const geometry = new THREE.PlaneGeometry(1, 1);
  const haze = new THREE.Color(hazeColor);

  Array.from({ length: 18 }).forEach((_, index) => {
    const side = index % 2 === 0 ? -1 : 1;
    const row = Math.floor(index / 2);
    const z = 190 - row * 48 + random() * 20;
    const size = 170 + random() * 60;
    // The bank widens with the pool, so the trees stand farther back downstream
    const x = side * (150 + Math.max(0, z) * 0.28 + random() * 26);
    const material = new THREE.MeshBasicMaterial({
      map: textures[index % textures.length],
      color: new THREE.Color('#ffffff').lerp(haze, THREE.MathUtils.clamp((40 - z) / 420, 0, 0.6)),
      ...PAINTED_BLENDING,
    });
    const stand = new THREE.Mesh(geometry, material);
    stand.scale.set(size * (random() < 0.5 ? -1 : 1), size, 1);
    stand.position.set(x, size / 2 - 14, z);
    stand.rotation.y = -side * 0.5;
    stand.layers.set(FX_LAYER);
    group.add(stand);
  });
  return group;
}

/**************************************************************
Valley
***************************************************************/
export function createValley(random, { hazeColor }) {
  const group = new THREE.Group();
  group.add(createBackdrop(random), createForest(random, hazeColor));
  return group;
}
