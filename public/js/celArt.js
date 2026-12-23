import * as THREE from 'three';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import playerEarSvg from '../art/playerEar.svg?raw';
import playerEyesSvg from '../art/playerEyes.svg?raw';
import playerEyes77Svg from '../art/playerEyes77.svg?raw';
import readerBreathSvg from '../art/readerBreath.svg?raw';
import readerBreath77Svg from '../art/readerBreath77.svg?raw';
import { createReadingCardTexture } from './materials.js';
import { READING_LINES } from './poems.js';

// Character art is drawn in SVG and turned into flat shapes, one per fill and per stroke,
// layered in document order: anime cels composited over the 3D room.

// Each shape sits a hair in front of the one before (in SVG units), so depth testing layers
// the drawing in document order and a cutout hides what is behind it like a solid object.
// Shapes inside <g data-layer="front"> jump further forward, so a textured plane (the
// reading card) can sit between the art's back and front.
const Z_STEP = 0.02;
const FRONT_Z = 40;
const CURVE_SEGMENTS = 16;

const SHEET = { width: 1600, height: 900 };
const READING_CARD_TEXTURE_WIDTH = 500;

// The layers behind each drawing of No. 77's eyes
const EYES_77 = {
  closed: ['closed', 'browsCalm'],
  half: ['gazeAhead', 'half', 'browsCalm'],
  wide: ['gazeAhead', 'wide', 'browsCalm'],
  locked: ['gazeCard', 'locked', 'browsDown'],
};

// Insert shots, drawn on a 1600 x 900 (16:9) sheet:
// - focus is the band (in sheet x) that narrow screens crop down to before any space above or
//   below the sheet shows.
// - card is the reading card: where its middle lies on the sheet, and its tilt in degrees.
// - getLayers names the layers this frame shows. Shapes outside a named layer always show.
const INSERTS = {
  readerBreath: {
    svg: readerBreathSvg,
    background: '#efe3c8',
    // The reader's mouth, the breath and the card
    focus: { left: 420, right: 1250 },
    card: { poemNumber: 17, x: 1080, y: 520, width: 250, height: 430, tilt: 5 },
    getLayers: (fx) => (fx.breathWisps ? ['breath'] : []),
  },
  playerEyes: {
    svg: playerEyesSvg,
    background: '#120c0e',
    // Both eyes: the strip letterboxes on black instead of cropping
    focus: { left: 0, right: 1600 },
    getLayers: (fx) => (fx.eyes === 'open' && fx.glint ? ['open', 'glint'] : [fx.eyes]),
  },
  readerBreath77: {
    svg: readerBreath77Svg,
    background: '#7b5672',
    focus: { left: 560, right: 1400 },
    card: { poemNumber: 77, x: 1180, y: 500, width: 243, height: 346, tilt: -8 },
    // The lips part for the first drawing of the breath, and stay parted after the last
    getLayers: ({ breathDrawing }) => [breathDrawing > 0 ? 'lipsParted' : 'lipsClosed', `breath${breathDrawing}`],
  },
  playerEar: {
    svg: playerEarSvg,
    background: '#2b1f2a',
    // The ear, and the rings of sound closing in on it
    focus: { left: 560, right: 1360 },
    getLayers: (fx) => [`wave${fx.earWave}`],
  },
  playerEyes77: {
    svg: playerEyes77Svg,
    background: '#17111b',
    // From lash to lash, between dark bars
    focus: { left: 190, right: 1430 },
    getLayers: (fx) => EYES_77[fx.eyes],
  },
};

const svgLoader = new SVGLoader();

/**************************************************************
Helpers
***************************************************************/
// The name of the nearest enclosing <g data-layer="…">, if any
function findLayerName(node) {
  let current = node;
  while (current && current.getAttribute) {
    const layer = current.getAttribute('data-layer');
    if (layer) return layer;
    current = current.parentNode;
  }
  return null;
}

// A path's fill and stroke as flat geometries
function getShapes(path) {
  const { style, node } = path.userData;
  const layerName = findLayerName(node);
  const opacity = style.opacity ?? 1;
  const shapes = [];

  if (style.fill && style.fill !== 'none') {
    path.toShapes().forEach((shape) => {
      const geometry = new THREE.ShapeGeometry(shape, CURVE_SEGMENTS);
      shapes.push({ geometry, color: path.color, opacity: style.fillOpacity * opacity, layerName });
    });
  }
  if (style.stroke && style.stroke !== 'none') {
    const color = new THREE.Color().setStyle(style.stroke);
    path.subPaths.forEach((subPath) => {
      const geometry = SVGLoader.pointsToStroke(subPath.getPoints(CURVE_SEGMENTS), style);
      if (geometry) shapes.push({ geometry, color, opacity: style.strokeOpacity * opacity, layerName });
    });
  }
  return shapes;
}

/**************************************************************
SVG to meshes
***************************************************************/
// Unlit and flat like a painted cel
function createCelMaterial(options) {
  return new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, shadowSide: THREE.DoubleSide, ...options });
}

// Any number of opaque shapes as one mesh, with each shape's colour in its vertices, so a
// detailed drawing is as quick to draw as a simple one
function createOpaqueMesh(shapes) {
  const geometries = shapes.map(({ geometry, color, z }) => {
    const triangles = geometry.index ? geometry.toNonIndexed() : geometry;
    const colors = new Float32Array(triangles.attributes.position.array.length);
    for (let start = 0; start < colors.length; start += 3) {
      color.toArray(colors, start);
    }
    triangles.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return triangles.translate(0, 0, z);
  });
  return new THREE.Mesh(mergeGeometries(geometries), createCelMaterial({ vertexColors: true }));
}

// See-through shapes blend with what is behind them, so each stays a mesh of its own, and
// three.js draws them from back to front
function createTranslucentMesh({ geometry, color, opacity, z }) {
  const mesh = new THREE.Mesh(geometry, createCelMaterial({ color, opacity, transparent: true, depthWrite: false }));
  mesh.position.z = z;
  return mesh;
}

// Cutouts stay on the default layer, so the normal pass sees them as solid: the edge
// detector then never inks the floor's lines through a character.
export function createCelArt(svgMarkup, { castShadow = false } = {}) {
  const shapes = svgLoader
    .parse(svgMarkup)
    .paths.flatMap(getShapes)
    .map((shape, index) => ({ ...shape, z: index * Z_STEP + (shape.layerName === 'front' ? FRONT_Z : 0) }));

  const layers = [...new Set(shapes.map(({ layerName }) => layerName))].map((name) => {
    const inLayer = shapes.filter(({ layerName }) => layerName === name);
    const opaque = inLayer.filter(({ opacity }) => opacity >= 1);
    const translucent = inLayer.filter(({ opacity }) => opacity < 1);
    const meshes = [...(opaque.length ? [createOpaqueMesh(opaque)] : []), ...translucent.map(createTranslucentMesh)];
    return { name, meshes };
  });

  const group = new THREE.Group();
  group.add(...layers.flatMap(({ meshes }) => meshes));
  group.children.forEach((mesh) => {
    mesh.castShadow = castShadow;
  });

  // Shows these named layers and hides the rest. "front" always shows: its name only says how
  // far forward it sits.
  function showLayers(names) {
    layers
      .filter(({ name }) => name && name !== 'front')
      .forEach(({ name, meshes }) => {
        meshes.forEach((mesh) => {
          mesh.visible = names.includes(name);
        });
      });
  }

  return { group, showLayers };
}

// A cutout that stands in the 3D room: SVG y runs down, so the art is flipped, and the anchor
// point of the drawing (in SVG units) lands on the group's origin. scale is centimetres per SVG
// unit. layerGap is how far apart neighbouring shapes sit, in centimetres. Seen from across the
// room, a finely scaled drawing needs a wider gap than its scale gives, or the depth buffer can't
// tell the shapes apart. Seen up close, a wide gap gets ink lines of its own.
export function createCutout({ svg, anchor, scale, layerGap = scale * Z_STEP, mirror = false, castShadow = false }) {
  const art = createCelArt(svg, { castShadow });
  const direction = mirror ? -1 : 1;
  art.group.scale.set(scale * direction, -scale, layerGap / Z_STEP);
  art.group.position.set(-anchor[0] * scale * direction, anchor[1] * scale, 0);
  const cutout = new THREE.Group();
  cutout.add(art.group);
  return cutout;
}

/**************************************************************
Insert shots
***************************************************************/
// The reading card is a textured plane layered between the drawing's back and front
function createReadingCard({ poemNumber, x, y, width, height, tilt }, maxAnisotropy) {
  const map = createReadingCardTexture({
    lines: READING_LINES[poemNumber],
    width: READING_CARD_TEXTURE_WIDTH,
    height: Math.round((READING_CARD_TEXTURE_WIDTH * height) / width),
    maxAnisotropy,
  });
  const card = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map }));
  card.position.set(x, -y, FRONT_Z - Z_STEP / 2);
  card.rotation.z = THREE.MathUtils.degToRad(tilt);
  return card;
}

function createInsert({ svg, background, card }, maxAnisotropy) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  const art = createCelArt(svg);
  art.group.scale.y = -1;
  scene.add(art.group);
  if (card) scene.add(createReadingCard(card, maxAnisotropy));
  // Far enough back to see the front layer, which sits FRONT_Z units forward
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  camera.position.z = 100;
  return { scene, camera, art };
}

// A 16:9 screen shows the whole sheet. Wider ones crop the top and bottom, because the art
// stops at the sheet's sides. Narrower ones crop the sides, keeping the focus band in view;
// once only the focus band is left, the view grows taller instead (the art bleeds, or the
// background colour fills). Then the shot's zoom and pan apply.
function frameSheet(camera, { zoom, panX, panY }, aspect, focus) {
  const fullHeightWidth = Math.min(SHEET.width, SHEET.height * aspect);
  const visibleWidth = Math.max(fullHeightWidth, Math.min(SHEET.width, focus.right - focus.left));
  const halfWidth = visibleWidth / 2 / zoom;
  const halfHeight = halfWidth / aspect;

  // Centre on the sheet where possible, shifting just enough to keep the focus band and
  // the sheet's sides in view
  const lowest = Math.max(focus.right - visibleWidth / 2, visibleWidth / 2);
  const highest = Math.min(focus.left + visibleWidth / 2, SHEET.width - visibleWidth / 2);
  const centerX = visibleWidth >= SHEET.width ? SHEET.width / 2 : THREE.MathUtils.clamp(SHEET.width / 2, lowest, highest);

  Object.assign(camera, { left: -halfWidth, right: halfWidth, top: halfHeight, bottom: -halfHeight });
  camera.position.set(centerX + panX, -SHEET.height / 2 - panY, 100);
  camera.updateProjectionMatrix();
}

// Full-screen 2D cuts to the characters, shared by the poems
export function createInsertShots({ maxAnisotropy }) {
  const inserts = Object.fromEntries(
    Object.entries(INSERTS).map(([name, insert]) => [name, createInsert(insert, maxAnisotropy)])
  );

  // The view postPass renders for an insert frame. Flat art carries its own ink lines, so
  // the edge-detection pass is skipped.
  function getView({ insert, fx }, aspect) {
    const { scene, camera, art } = inserts[insert.name];
    const { focus, getLayers } = INSERTS[insert.name];
    frameSheet(camera, insert, aspect, focus);
    art.showLayers(getLayers(fx));
    return { scene, camera, ink: false };
  }

  return { getView, getScene: (name) => inserts[name].scene };
}
