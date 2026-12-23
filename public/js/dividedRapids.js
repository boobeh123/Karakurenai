import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { createReadingCardTexture, createSeededRandom } from './materials.js';
import { createNoiseTexture, createRockMaterial, PAINTED_BLENDING, toUniform } from './paint.js';
import { READING_LINES } from './poems.js';
import { FX_LAYER } from './postPass.js';
import { getDistance, getStreamlineX, STREAM, streamFlowChunk } from './streamFlow.js';
import { createLeafShape } from './tatsutaRiver.js';
import { createValley, SKY_TOP_COLOR } from './valley.js';

// Poem No. 77's image made literal: rapids that a boulder splits in two, and the pool where the
// halves meet again. Two cards ride the current. The reader's card carries the upper verse and
// the player's card the lower, so when they meet, right to left, the poem is whole.
// World units are centimetres; the water surface is y = 0 and flows toward +z.

const BOULDER = { halfWidth: 11.5, height: 12, halfLength: 41 };
const WATERFALL = { width: 66, height: 58, lipZ: -158, footZ: -147 };
const WATER = { width: 560, startZ: -170, endZ: 380 };
// Half the stream's width, in the rapids and in the pool
const BANK = { rapids: 62, pool: 108, startZ: 50, endZ: 170 };

// Each card starts this far from the middle. That puts it on a streamline that clears the rock.
const CARD_LANE = 3.2;
// Side by side, edges just touching
const CARD_TOUCHING_X = 2.62;
const CARD_FLOAT_HEIGHT = 0.35;

// How crisply two faces of a rock meet: higher is sharper
const EDGE_SHARPNESS = 26;
const LEAF_COUNT = 44;
const SPRAY_COUNT = 90;
const FIREFLY_COUNT = 80;

// Points toward the last of the light, low behind the waterfall
const SUN_DIRECTION = new THREE.Vector3(-0.42, 0.74, -0.52).normalize();
const INK_COLOR = new THREE.Color('#171a38');

const COLORS = {
  haze: '#9a86ad',
  waterDeep: '#16305a',
  waterMid: '#2b628f',
  waterLight: '#73b5cc',
  foam: '#f7faff',
  foamShade: '#a6c3e6',
  poolDeep: '#14385a',
  poolMid: '#23567a',
  dusk: '#6d62a0',
  rose: '#b87aa2',
  afterglow: '#f2a48e',
  treeMirror: '#173447',
  gold: '#ffdf9e',
  thread: '#cf1735',
  threadDeep: '#8a1030',
  threadLight: '#f2576b',
  cardBack: '#3f7a4c',
  // The dusk falling on the cards' faces
  cardLight: '#ddd3ea',
  firefly: '#dcff8a',
};
const ROCK_COLORS = {
  rockDark: '#262a49',
  rockMid: '#474e72',
  rockLit: '#8790ad',
  mossDark: '#1d4748',
  mossMid: '#3a7757',
  mossLit: '#9ab866',
  wet: '#1a2144',
  haze: COLORS.haze,
};
const LEAF_COLORS = ['#7fb55c', '#5d9a58', '#a9c763', '#3f7f55', '#c9b04f'];

/**************************************************************
Helpers
***************************************************************/
function getBankX(z) {
  return THREE.MathUtils.lerp(BANK.rapids, BANK.pool, THREE.MathUtils.smoothstep(z, BANK.startZ, BANK.endZ));
}

/**************************************************************
Rocks
***************************************************************/
function createBoulderCuts(random) {
  return Array.from({ length: 18 }, () => ({
    facing: new THREE.Vector3(random() - 0.5, random() - 0.4, random() - 0.5).normalize(),
    distance: 0.72 + random() * 0.24,
  }));
}

// A block with a level top and steep sides, chipped at the corners
function createCliffCuts(random) {
  const lean = () => (random() - 0.5) * 0.24;
  const sides = [
    [lean(), 1, 0.12 + lean()],
    [1, 0.08, lean()],
    [-1, 0.08, lean()],
    [lean(), 0.1, 1],
    [lean(), 0, -1],
  ].map((facing) => ({ facing: new THREE.Vector3(...facing).normalize(), distance: 0.82 + random() * 0.12 }));
  const chips = Array.from({ length: 12 }, () => ({
    facing: new THREE.Vector3(random() - 0.5, random() * 0.7 - 0.1, random() - 0.3).normalize(),
    distance: 0.94 + random() * 0.2,
  }));
  return [...sides, ...chips];
}

// A ball cut by planes: flat faces with worn edges, the way anime backgrounds paint rock.
// reach is how far a corner may stick out where no plane cuts it off.
function createRockGeometry({ detail, scale, cuts, reach = 1 }) {
  const ball = new THREE.IcosahedronGeometry(1, detail);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  const geometry = mergeVertices(ball);

  const positions = geometry.attributes.position;
  const direction = new THREE.Vector3();
  Array.from({ length: positions.count }).forEach((_, index) => {
    direction.fromBufferAttribute(positions, index).normalize();
    // The nearest cut wins; the high power rounds the edge between two cuts just a little
    const sum = cuts.reduce(
      (total, { facing, distance }) => total + Math.max(0, direction.dot(facing) / distance) ** EDGE_SHARPNESS,
      reach ** -EDGE_SHARPNESS
    );
    direction.multiplyScalar(sum ** (-1 / EDGE_SHARPNESS));
    positions.setXYZ(index, direction.x * scale[0], direction.y * scale[1], direction.z * scale[2]);
  });
  geometry.computeVertexNormals();
  return geometry;
}

function createRocks(random, material) {
  const group = new THREE.Group();

  // The boulder that divides the stream
  const boulder = new THREE.Mesh(
    createRockGeometry({
      detail: 22,
      scale: [BOULDER.halfWidth, BOULDER.height, BOULDER.halfLength],
      cuts: createBoulderCuts(random),
    }),
    material
  );
  boulder.position.y = -0.5;
  group.add(boulder);

  // Cliffs on both sides of the waterfall, stepping down to the water
  [
    { position: [-62, 6, -176], scale: [31, 72, 26] },
    { position: [63, 2, -174], scale: [32, 66, 24] },
    { position: [-57, -6, -146], scale: [19, 38, 15] },
    { position: [60, -8, -148], scale: [22, 48, 14] },
    { position: [-94, 0, -152], scale: [27, 60, 20] },
    { position: [98, -4, -150], scale: [26, 40, 20] },
    { position: [-128, 14, -188], scale: [44, 92, 30] },
    { position: [132, 10, -190], scale: [46, 84, 32] },
  ].forEach(({ position, scale }) => {
    const cliff = new THREE.Mesh(
      createRockGeometry({ detail: 14, scale, cuts: createCliffCuts(random), reach: 1.35 }),
      material
    );
    cliff.position.set(...position);
    cliff.rotation.y = (random() - 0.5) * 0.4;
    group.add(cliff);
  });

  // Rocks along both banks: a low row at the water's edge and a taller one behind it
  const spots = [-1, 1].flatMap((side) =>
    Array.from({ length: 64 }, (_, index) => {
      const isFront = index % 2 === 0;
      const z = -165 + Math.floor(index / 2) * 16 + random() * 8;
      const size = isFront ? 9 + random() * 11 : 20 + random() * 18;
      return {
        x: side * (getBankX(z) + (isFront ? 2 + random() * 8 : 30 + random() * 16)),
        y: isFront ? -1 : 3,
        z,
        size: [size, size * (0.5 + random() * 0.35), size * (0.8 + random() * 0.5)],
        turn: random() * Math.PI * 2,
      };
    })
  );
  const placer = new THREE.Object3D();
  const shapes = [0, 1, 2].map(() =>
    createRockGeometry({ detail: 5, scale: [1, 1, 1], cuts: createBoulderCuts(random) })
  );
  shapes.forEach((shape, shapeIndex) => {
    const mine = spots.filter((_, index) => index % shapes.length === shapeIndex);
    const rocks = new THREE.InstancedMesh(shape, material, mine.length);
    mine.forEach(({ x, y, z, size, turn }, index) => {
      placer.position.set(x, y, z);
      placer.rotation.set(0, turn, 0);
      placer.scale.set(...size);
      placer.updateMatrix();
      rocks.setMatrixAt(index, placer.matrix);
    });
    // Placed once, so the bounds only need working out once
    rocks.computeBoundingSphere();
    group.add(rocks);
  });

  return group;
}

/**************************************************************
Water
***************************************************************/
// Cel-shaded rapids: flat tones and white foam drawn out along the streamlines, a crimson thread
// down the middle that the boulder parts, and a pool that mirrors the evening sky
function createWater(noise) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: noise },
      // How far the current has carried the cards, in seconds of travel from the boulder
      clock: { value: 0 },
      cards: { value: [new THREE.Vector2(), new THREE.Vector2()] },
      // Seconds since the cards touched; negative before
      ringSeconds: { value: -1 },
      ringCenter: { value: new THREE.Vector2() },
      deepColor: toUniform(COLORS.waterDeep),
      midColor: toUniform(COLORS.waterMid),
      lightColor: toUniform(COLORS.waterLight),
      foamColor: toUniform(COLORS.foam),
      foamShadeColor: toUniform(COLORS.foamShade),
      poolDeepColor: toUniform(COLORS.poolDeep),
      poolMidColor: toUniform(COLORS.poolMid),
      duskColor: toUniform(COLORS.dusk),
      afterglowColor: toUniform(COLORS.afterglow),
      goldColor: toUniform(COLORS.gold),
      roseColor: toUniform(COLORS.rose),
      treeColor: toUniform(COLORS.treeMirror),
      threadColor: toUniform(COLORS.thread),
      threadDeepColor: toUniform(COLORS.threadDeep),
      threadLightColor: toUniform(COLORS.threadLight),
      hazeColor: toUniform(COLORS.haze),
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;

      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float clock;
      uniform vec2 cards[2];
      uniform float ringSeconds;
      uniform vec2 ringCenter;
      uniform vec3 deepColor;
      uniform vec3 midColor;
      uniform vec3 lightColor;
      uniform vec3 foamColor;
      uniform vec3 foamShadeColor;
      uniform vec3 poolDeepColor;
      uniform vec3 poolMidColor;
      uniform vec3 duskColor;
      uniform vec3 afterglowColor;
      uniform vec3 goldColor;
      uniform vec3 roseColor;
      uniform vec3 treeColor;
      uniform vec3 threadColor;
      uniform vec3 threadDeepColor;
      uniform vec3 threadLightColor;
      uniform vec3 hazeColor;

      varying vec3 vWorldPosition;

      // Centimetres between two strands of the crimson thread, upstream of the boulder
      const float STRAND_SPACING = 0.6;
      // How far from the middle the mirrored trees stand
      const float TREE_LINE = 165.0;

      ${streamFlowChunk}

      void main() {
        vec2 point = vWorldPosition.xz;
        float lane = getLane(point);
        float travel = getTravelTime(point.y);
        float fromRock = getRockDistance(point);
        float pool = smoothstep(POOL_START, POOL_END, point.y);

        // Noise in the stream's own coordinates: across by streamline, along by travel time. It
        // stretches where the water is fast and bends around the boulder by itself. The
        // surface runs faster than the cards do, so foam keeps overtaking them. Right beside
        // the boulder the streamlines crowd together, so plain distance across takes over.
        float across = mix(lane, point.x, 1.0 - smoothstep(13.0, 20.0, fromRock));
        vec2 slow = texture2D(tNoise, vec2(across * 0.0105, (travel - clock * 1.15) * 0.075)).rg;
        vec2 fast = texture2D(tNoise, vec2(across * 0.021 + 0.37, (travel - clock * 1.6) * 0.17)).rg;
        vec2 fine = texture2D(tNoise, vec2(across * 0.055 + 0.71, (travel - clock * 1.6) * 0.34)).rg;

        // Rapids: three flat tones
        float tone = slow.g * 0.55 + fast.g * 0.45;
        vec3 rapidsColor = tone < 0.45 ? deepColor : (tone < 0.6 ? midColor : lightColor);

        // Pool: deep water from above. Seen at a low angle it is a mirror, broken into bands by
        // the ripples: the trees on both banks, and the evening sky in the gap between them.
        float band = texture2D(tNoise, vec2(point.x * 0.006, point.y * 0.03 - clock * 0.05)).g;
        float ripple = texture2D(tNoise, vec2(point.x * 0.004 + 0.4, point.y * 0.055 - clock * 0.09)).r - 0.5;
        vec3 poolColor = band < 0.52 ? poolDeepColor : poolMidColor;
        vec3 sight = normalize(vWorldPosition - cameraPosition);
        float sightX = sight.x + ripple * 0.22;
        float toTrees = TREE_LINE - point.x * sign(sightX);
        float treeMeets = point.y + sight.z / abs(sightX) * toTrees;
        float treeHeight = -sight.y / abs(sightX) * toTrees;
        float skyHeight = -sight.y + ripple * 0.12;
        vec3 mirrored = skyHeight < 0.23 ? afterglowColor : (skyHeight < 0.34 ? roseColor : duskColor);
        mirrored = treeMeets > -230.0 && treeHeight < 150.0 + ripple * 110.0 ? treeColor : mirrored;
        poolColor = mix(poolColor, mirrored, step(0.62, 1.0 + sight.y + ripple * 0.3) * 0.85);
        vec3 color = mix(rapidsColor, poolColor, step(0.5, pool + (fine.r - 0.5) * 0.5));

        // How much of the surface breaks into foam: everywhere in the rapids, most of all under
        // the waterfall, where the current hits the boulder, along the banks, and in its wake
        float underFall = 1.0 - smoothstep(-150.0, -100.0, point.y);
        float onRock = exp(-max(0.0, fromRock - 12.0) * 0.55);
        float bow = onRock * smoothstep(-4.0, -40.0, point.y);
        float wake = exp(-abs(lane) * 0.3) * smoothstep(30.0, 52.0, point.y) * (1.0 - smoothstep(56.0, 112.0, point.y));
        float bank = mix(${BANK.rapids.toFixed(1)}, ${BANK.pool.toFixed(1)}, smoothstep(${BANK.startZ.toFixed(1)}, ${BANK.endZ.toFixed(1)}, point.y));
        float onBank = exp(-max(0.0, bank - abs(point.x)) * 0.35);
        float amount = mix(0.35, 0.02, pool) + underFall * 0.36 + onRock * 0.15 + bow * 0.34 + wake * 0.1 + onBank * mix(0.26, 0.12, pool);
        float foamNoise = fast.r * 0.4 + fine.r * 0.35 + fine.g * 0.25;
        float soften = fwidth(foamNoise) + 0.004;
        float shade = smoothstep(-soften, soften, foamNoise - (0.92 - amount));
        float foam = smoothstep(-soften, soften, foamNoise - (0.99 - amount));
        color = mix(mix(color, foamShadeColor, shade * 0.85), foamColor, foam);

        // Glints of the last light on the pool: hairlines close by, broader strokes far away
        float farness = smoothstep(60.0, 150.0, distance(cameraPosition, vWorldPosition));
        float glintNear = texture2D(tNoise, vec2(point.x * 0.034 + 0.2, point.y * 0.36 - clock * 0.42)).g;
        float glintFar = texture2D(tNoise, vec2(point.x * 0.014 + 0.6, point.y * 0.12 - clock * 0.17)).g;
        float glintSize = 0.835 - farness * 0.04 + (1.0 - pool) * 0.6 + (band - 0.5) * 0.12;
        color = mix(color, goldColor, step(glintSize, mix(glintNear, glintFar, step(0.5, farness))) * 0.92);

        // The crimson thread: strands of silk on the surface, following the streamlines nearest
        // the middle. Those are the ones that divide on the boulder, so the strands part there
        // and close again below it, just as the cards do.
        float drift = (slow.r - 0.5) * 3.4 + (fast.r - 0.5) * 1.4;
        float strandAt = (lane + drift) / STRAND_SPACING;
        float strandSoft = fwidth(strandAt) * STRAND_SPACING;
        float fromStrand = abs(fract(strandAt) - 0.5) * STRAND_SPACING;
        // Every strand has its own weight, and a few catch the light
        float weight = fract(sin(floor(strandAt) * 12.9898) * 43758.5453);
        float strandWidth = 0.05 + weight * 0.1 + fine.g * 0.05;
        float silk = 1.0 - smoothstep(2.6, 3.2, abs(lane + drift * 0.35));
        // Seen from far off, the strands run together into one ribbon
        float strand = mix(1.0 - smoothstep(strandWidth - strandSoft, strandWidth + strandSoft, fromStrand), 0.6, smoothstep(0.2, 0.6, strandSoft));
        color = mix(color, threadDeepColor, silk * 0.34);
        color = mix(color, weight > 0.72 ? threadLightColor : threadColor, silk * strand);

        // The cards shade the water around them, and send three wide rings out when they touch
        float nearCard = min(distance(point, cards[0]), distance(point, cards[1]));
        color *= 1.0 - 0.35 * (1.0 - smoothstep(2.0, 5.5, nearCard));
        if (ringSeconds > 0.0) {
          float fromTouch = distance(point, ringCenter);
          float rings = 0.0;
          for (int index = 0; index < 3; index++) {
            float age = ringSeconds - float(index) * 0.42;
            float radius = 5.0 + age * 15.0;
            float width = 0.35 + age * 0.12;
            rings += step(0.0, age) * (1.0 - smoothstep(width * 0.5, width, abs(fromTouch - radius))) * max(0.0, 1.0 - age / 4.0);
          }
          color = mix(color, goldColor, clamp(rings, 0.0, 1.0) * 0.95);
        }

        float haze = smoothstep(140.0, 520.0, distance(cameraPosition, vWorldPosition)) * 0.45;
        gl_FragColor = vec4(mix(color, hazeColor, haze), 1.0);
      }
    `,
  });

  const depth = WATER.endZ - WATER.startZ;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(WATER.width, depth), material);
  water.rotation.x = -Math.PI / 2;
  water.position.z = WATER.startZ + depth / 2;
  return water;
}

// A sheet of water over the lip of the cliff
function createWaterfall(noise) {
  const segments = 24;
  const geometry = new THREE.PlaneGeometry(WATERFALL.width, 1, 1, segments);
  const { position, uv } = geometry.attributes;
  Array.from({ length: position.count }).forEach((_, index) => {
    // The first quarter runs level toward the lip; the rest curves over and drops
    const along = 1 - uv.getY(index);
    const drop = THREE.MathUtils.clamp((along - 0.25) / 0.75, 0, 1);
    const z = along < 0.25
      ? THREE.MathUtils.lerp(WATERFALL.lipZ - 30, WATERFALL.lipZ, along / 0.25)
      : THREE.MathUtils.lerp(WATERFALL.lipZ, WATERFALL.footZ, 1 - (1 - drop) ** 2);
    const spread = THREE.MathUtils.lerp(0.74, 1.04, Math.sqrt(drop));
    position.setXYZ(index, position.getX(index) * spread, WATERFALL.height * (1 - drop ** 1.7), z);
  });

  const material = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: noise },
      clock: { value: 0 },
      deepColor: toUniform(COLORS.waterMid),
      shadeColor: toUniform(COLORS.foamShade),
      foamColor: toUniform(COLORS.foam),
      hazeColor: toUniform(COLORS.haze),
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;

      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float clock;
      uniform vec3 deepColor;
      uniform vec3 shadeColor;
      uniform vec3 foamColor;
      uniform vec3 hazeColor;
      varying vec2 vUv;

      void main() {
        float fallen = 1.0 - vUv.y;
        float broad = texture2D(tNoise, vec2(vUv.x * 0.9, fallen * 0.16 - clock * 0.2)).g;
        float fine = texture2D(tNoise, vec2(vUv.x * 2.3 + 0.4, fallen * 0.24 - clock * 0.31)).g;
        // Whiter as it breaks up on the way down, and where it strikes a ledge halfway
        float fromLedge = fallen - 0.6 - (broad - 0.5) * 0.16;
        float ledge = exp(-fromLedge * fromLedge * (fromLedge < 0.0 ? 1800.0 : 160.0));
        float white = broad * 0.55 + fine * 0.45 + fallen * 0.1 + ledge * 0.14;
        vec3 color = white < 0.5 ? deepColor : (white < 0.62 ? shadeColor : foamColor);
        float fromMiddle = abs(vUv.x - 0.5) * 2.0;
        float cover = 1.0 - smoothstep(0.86, 0.9, fromMiddle + (fine - 0.5) * 0.24);
        gl_FragColor = vec4(mix(color, hazeColor, 0.12), cover);
      }
    `,
    side: THREE.DoubleSide,
    ...PAINTED_BLENDING,
  });
  const waterfall = new THREE.Mesh(geometry, material);
  waterfall.frustumCulled = false;
  waterfall.layers.set(FX_LAYER);
  return waterfall;
}

/**************************************************************
Foam, spray and fireflies
***************************************************************/
function createPoints({ count, attributes, uniforms, vertexShader, fragmentShader, blending }) {
  const geometry = new THREE.BufferGeometry();
  Object.entries(attributes).forEach(([name, { size, getValue }]) => {
    const values = Array.from({ length: count }, (_, index) => getValue(index)).flat();
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  });
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({ uniforms: { pointScale: { value: 1 }, ...uniforms }, vertexShader, fragmentShader, ...blending })
  );
  points.frustumCulled = false;
  points.layers.set(FX_LAYER);
  return points;
}

// Round puffs of foam that swell and vanish, redrawn on twos: heaps of them under the
// waterfall, and a collar where the current meets the boulder
function createFoamPuffs(random) {
  const sources = [
    ...Array.from({ length: 84 }, () => ({
      place: [(random() - 0.5) * WATERFALL.width * 0.98, random() * 4, WATERFALL.footZ + (random() - 0.35) * 16],
      drift: [(random() - 0.5) * 8, 5 + random() * 9, 5 + random() * 9],
      size: 7 + random() * 9,
    })),
    ...Array.from({ length: 46 }, () => {
      // Around the upstream half of the boulder, most of them at its nose
      const angle = (random() + random() - 1) * 1.25;
      return {
        place: [Math.sin(angle) * 12.6, 0.2 + random() * 1.4, -Math.cos(angle) * 42.5],
        drift: [Math.sin(angle) * 5, 2 + random() * 5, 3 + random() * 5],
        size: 2 + random() * 3,
      };
    }),
  ];
  return createPoints({
    count: sources.length,
    attributes: {
      position: { size: 3, getValue: (index) => sources[index].place },
      drift: { size: 3, getValue: (index) => sources[index].drift },
      size: { size: 1, getValue: (index) => sources[index].size },
      seed: { size: 1, getValue: () => random() },
    },
    uniforms: {
      time: { value: 0 },
      foamColor: toUniform(COLORS.foam),
      shadeColor: toUniform(COLORS.foamShade),
    },
    vertexShader: /* glsl */ `
      attribute vec3 drift;
      attribute float size;
      attribute float seed;
      uniform float time;
      uniform float pointScale;
      varying float vSeed;

      void main() {
        vSeed = seed;
        float life = fract(time * (0.7 + seed * 0.5) + seed * 7.0);
        vec4 viewPosition = modelViewMatrix * vec4(position + drift * life, 1.0);
        gl_PointSize = size * sin(life * 3.14159) * pointScale / -viewPosition.z;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 foamColor;
      uniform vec3 shadeColor;
      varying float vSeed;

      // Uneven lobes: a dab of the brush instead of a ball
      float getReach(vec2 point) {
        float angle = atan(point.y, point.x);
        return 0.84 + 0.09 * sin(angle * 2.0 + vSeed * 40.0) + 0.05 * sin(angle * 5.0 + vSeed * 90.0);
      }

      void main() {
        vec2 point = gl_PointCoord * 2.0 - 1.0;
        float reach = getReach(point);
        float cover = 1.0 - smoothstep(reach - 0.06, reach, length(point));
        // Lit from above: the lower part falls into shade
        vec2 lit = point - vec2(0.1, -0.26);
        vec3 color = length(lit) < getReach(lit) * 0.84 ? foamColor : shadeColor;
        gl_FragColor = vec4(color, cover);
      }
    `,
    blending: PAINTED_BLENDING,
  });
}

// The crown of water thrown up at the moment the cards are parted
function createSpray(random) {
  return createPoints({
    count: SPRAY_COUNT,
    attributes: {
      position: {
        size: 3,
        getValue: () => [(random() - 0.5) * 12, 0.5 + random() * 2, -STREAM.radius * STREAM.stretch + 2 + random() * 5],
      },
      velocity: {
        size: 3,
        getValue: () => [(random() - 0.5) * 74, 26 + random() * 50, (random() - 0.62) * 40],
      },
      size: { size: 1, getValue: () => 1 + random() ** 2 * 4 },
    },
    uniforms: { seconds: { value: -1 }, foamColor: toUniform(COLORS.foam), shadeColor: toUniform(COLORS.foamShade) },
    vertexShader: /* glsl */ `
      attribute vec3 velocity;
      attribute float size;
      uniform float seconds;
      uniform float pointScale;
      varying vec2 vHeading;

      const vec3 GRAVITY = vec3(0.0, -75.0, 0.0);

      void main() {
        vec3 flying = position + velocity * seconds + GRAVITY * seconds * seconds;
        vec4 viewPosition = modelViewMatrix * vec4(flying, 1.0);
        // Which way the drop is moving on screen; point coordinates count y downward
        vec3 heading = mat3(modelViewMatrix) * (velocity + 2.0 * GRAVITY * seconds);
        vHeading = vec2(heading.x, -heading.y) / max(length(heading.xy), 0.001);
        float isAloft = step(0.0, seconds) * step(0.0, flying.y);
        gl_PointSize = isAloft * size * (1.0 - seconds * 0.45) * pointScale / -viewPosition.z;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 foamColor;
      uniform vec3 shadeColor;
      varying vec2 vHeading;

      void main() {
        // A teardrop: round in front, drawn out to a point behind
        vec2 point = gl_PointCoord * 2.0 - 1.0;
        float along = dot(point, vHeading);
        float across = dot(point, vec2(-vHeading.y, vHeading.x));
        float halfWidth = along > 0.45 ? sqrt(max(0.0, 0.16 - (along - 0.45) * (along - 0.45))) : 0.4 * smoothstep(-1.0, 0.45, along);
        float cover = 1.0 - smoothstep(halfWidth - 0.08, halfWidth, abs(across));
        gl_FragColor = vec4(point.y < 0.25 ? foamColor : shadeColor, cover * step(0.02, halfWidth));
      }
    `,
    blending: PAINTED_BLENDING,
  });
}

// Fireflies over the pool, the old poets' image for a longing that burns without a sound
function createFireflies(random) {
  return createPoints({
    count: FIREFLY_COUNT,
    attributes: {
      position: {
        size: 3,
        // Every third one hovers low over the place where the cards meet
        getValue: (index) => index % 3 === 0
          ? [(random() - 0.5) * 60, 2 + random() * 10, 128 + random() * 56]
          : [(random() - 0.5) * 170, 2 + random() ** 1.6 * 58, 70 + random() * 200],
      },
      seed: { size: 1, getValue: () => random() },
    },
    uniforms: { time: { value: 0 }, strength: { value: 0 }, color: toUniform(COLORS.firefly) },
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float time;
      uniform float strength;
      uniform float pointScale;
      varying float vLight;

      void main() {
        float phase = seed * 6.2831;
        vec3 wander = vec3(
          sin(time * 0.6 + phase) * 7.0 + sin(time * 1.7 + phase * 3.0) * 1.5,
          sin(time * 0.45 + phase * 2.0) * 4.0,
          cos(time * 0.5 + phase * 1.6) * 7.0
        );
        vec4 viewPosition = modelViewMatrix * vec4(position + wander, 1.0);
        // They wake one by one, then breathe in and out
        float isAwake = smoothstep(seed * 0.8, seed * 0.8 + 0.2, strength);
        vLight = isAwake * (0.25 + 0.75 * pow(0.5 + 0.5 * sin(time * (1.1 + seed) + phase * 5.0), 2.0));
        // Never larger than a coin on screen, even right in front of the lens
        gl_PointSize = min(4.6 / -viewPosition.z, 0.1) * pointScale;
        gl_Position = projectionMatrix * viewPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      varying float vLight;

      void main() {
        float reach = length(gl_PointCoord * 2.0 - 1.0);
        float core = 1.0 - smoothstep(0.08, 0.2, reach);
        float halo = pow(max(0.0, 1.0 - reach), 2.5) * 0.55;
        gl_FragColor = vec4(mix(color, vec3(1.0), core * 0.7) * 1.5, (core + halo) * vLight);
      }
    `,
    blending: { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending },
  });
}

/**************************************************************
Leaves
***************************************************************/
// Green maple leaves on the current, each on its own streamline around the boulder
function createLeaves(random) {
  // Seconds of travel from under the waterfall to the far end of the pool
  const journey = { start: -5.4, seconds: 27 };
  const leaves = new THREE.InstancedMesh(
    new THREE.ShapeGeometry(createLeafShape()),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    LEAF_COUNT
  );
  leaves.frustumCulled = false;
  const settings = Array.from({ length: LEAF_COUNT }, (_, index) => {
    leaves.setColorAt(index, new THREE.Color(LEAF_COLORS[Math.floor(random() * LEAF_COLORS.length)]));
    return {
      // Off the cards' own lanes
      lane: (random() < 0.5 ? -1 : 1) * (7 + random() * 44),
      phase: random(),
      turn: random() * Math.PI * 2,
      spin: (random() - 0.5) * 1.6,
      size: 1.7 + random() * 0.9,
    };
  });

  const placer = new THREE.Object3D();
  function update(clock) {
    settings.forEach(({ lane, phase, turn, spin, size }, index) => {
      const along = (((clock / journey.seconds + phase) % 1) + 1) % 1;
      const travel = journey.start + along * journey.seconds;
      const z = getDistance(travel);
      placer.position.set(getStreamlineX(lane, z), 0.3, z);
      placer.rotation.set(-Math.PI / 2, 0, turn + travel * spin);
      placer.scale.setScalar(size);
      placer.updateMatrix();
      leaves.setMatrixAt(index, placer.matrix);
    });
    leaves.instanceMatrix.needsUpdate = true;
  }

  return { leaves, update };
}

/**************************************************************
Cards
***************************************************************/
// The two halves of the poem, right to left: the upper verse from the reader's card and the
// lower verse from the card the player took
function createCards({ heroCard, maxAnisotropy }) {
  const edgeMaterial = new THREE.MeshBasicMaterial({ color: COLORS.cardBack });
  const upperTexture = createReadingCardTexture({ lines: READING_LINES[77], width: 720, height: 1011, maxAnisotropy });
  const lowerTexture = heroCard.mesh.material[2].map;

  return [
    { side: 1, map: upperTexture },
    { side: -1, map: lowerTexture },
  ].map(({ side, map }) => {
    const faceMaterial = new THREE.MeshBasicMaterial({ map, color: COLORS.cardLight });
    // BoxGeometry face order: +x, -x, +y (the face), -y, +z, -z
    const materials = Array.from({ length: 6 }, (_, face) => (face === 2 ? faceMaterial : edgeMaterial));
    return { side, mesh: new THREE.Mesh(heroCard.mesh.geometry, materials) };
  });
}

/**************************************************************
Rapids
***************************************************************/
export function createDividedRapids({ heroCard, maxAnisotropy }) {
  const random = createSeededRandom(77);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY_TOP_COLOR);

  const noise = createNoiseTexture(random);
  const rockMaterial = createRockMaterial({ noise, sunDirection: SUN_DIRECTION, colors: ROCK_COLORS });
  const water = createWater(noise);
  const waterfall = createWaterfall(noise);
  const puffs = createFoamPuffs(random);
  const spray = createSpray(random);
  const fireflies = createFireflies(random);
  const { leaves, update: updateLeaves } = createLeaves(random);
  const cards = createCards({ heroCard, maxAnisotropy });
  scene.add(
    createValley(random, { hazeColor: COLORS.haze }),
    createRocks(random, rockMaterial),
    water,
    waterfall,
    puffs,
    spray,
    fireflies,
    leaves,
    ...cards.map(({ mesh }) => mesh)
  );

  // travel: seconds along the current from the boulder. meeting: 0 on the streamline, 1 side by
  // side. plunge: 1 at the lip of the waterfall, 0 on the water.
  function placeCard({ side, mesh }, { travel, meeting, plunge }, time) {
    const z = getDistance(travel);
    const streamX = getStreamlineX(side * CARD_LANE, z);
    const heading = Math.atan2(getStreamlineX(side * CARD_LANE, z + 1) - streamX, 1);
    // The rapids toss the cards, and turn each one right round on its way past the boulder
    const roughness = 1 - THREE.MathUtils.smoothstep(z, STREAM.poolStart, STREAM.poolEnd - 20);
    const tossed = THREE.MathUtils.smootherstep(z, -62, STREAM.poolEnd - 12) * Math.PI * 2;
    const beat = time * 7 + side;

    mesh.position.set(
      THREE.MathUtils.lerp(streamX, side * CARD_TOUCHING_X, meeting),
      CARD_FLOAT_HEIGHT + Math.sin(beat) * (0.05 + roughness * 0.5) + roughness * 0.6 + WATERFALL.height * plunge,
      z
    );
    mesh.rotation.set(
      Math.sin(beat * 0.8) * (0.02 + roughness * 0.24) + plunge * 5,
      heading * (1 - meeting) + side * (tossed + 0.02 * meeting),
      Math.cos(beat * 0.9) * (0.02 + roughness * 0.2) + plunge * side * 3
    );
  }

  function update({ time, drawnTime, fx, pointScale }) {
    cards.forEach((card) => placeCard(card, fx, time));
    updateLeaves(fx.travel);

    const { uniforms } = water.material;
    uniforms.clock.value = fx.travel;
    uniforms.ringSeconds.value = fx.ringSeconds;
    cards.forEach(({ mesh }, index) => uniforms.cards.value[index].set(mesh.position.x, mesh.position.z));
    uniforms.ringCenter.value.set(0, getDistance(fx.travel));
    waterfall.material.uniforms.clock.value = time;

    puffs.material.uniforms.time.value = drawnTime;
    spray.visible = fx.spraySeconds >= 0 && fx.spraySeconds < 1.6;
    spray.material.uniforms.seconds.value = fx.spraySeconds;
    fireflies.visible = fx.fireflies > 0;
    fireflies.material.uniforms.time.value = time;
    fireflies.material.uniforms.strength.value = fx.fireflies;
    [puffs, spray, fireflies].forEach(({ material }) => {
      material.uniforms.pointScale.value = pointScale;
    });
  }

  return { scene, inkColor: INK_COLOR, update };
}
