import * as THREE from 'three';
import playerHandSvg from '../art/playerHand.svg?raw';
import readerSvg from '../art/reader.svg?raw';
import {
  createSequence,
  easeOutCubic,
  getProgress,
  near,
  pose,
  sheetMove,
  TWOS_FPS,
} from './director.js';
import { createKarutaHall } from './karutaHall.js';
import { createTatsutaRiver } from './tatsutaRiver.js';

// Poem No. 17, "Chihayaburu", by Claude Opus 5.5: a match in the afternoon light, then the
// Tatsuta River dyed crimson.

// One pass through the sequence, in seconds: the match in the hall, then the Tatsuta River
const LOOP_SECONDS = 24;
// With reduced motion the poem opens paused here: the river, with the poem showing
const STILL_FRAME_TIME = 17.5;

// The river: the card falls from the sky, lands, and the crimson spreads for ten seconds
const RIVER = {
  fallStart: 11,
  landing: 12,
  rippleEnd: 13.6,
  dyeEnd: 23.5,
  poemStart: 15.5,
  poemEnd: 23,
};
// The sequence ends by fading to paper, and the next poem fades back in from it
const FADE = { outStart: 23, inEnd: 0.5 };

// Moments in the eyes insert, in seconds from its start: closed, one half-open in-between
// (a single drawing on twos), then open, then a glint of resolve
const EYES = {
  halfOpen: 0.5,
  open: 0.5 + 1 / TWOS_FPS,
  glint: 0.95,
};

// The breath is drawn in just after the breath cue sounds
const BREATH_WISPS_DELAY = 0.25;

// Moments in the sweep shot, in seconds from its start
const SWEEP = {
  // The player's hand appears at the ready, then leads the smear
  handStart: 0.16,
  smearStart: 0.25,
  contact: 0.34,
  // Held for two frames of 24 fps film, as a drawn impact frame would be
  impactEnd: 0.34 + 2 / 24,
  shakeEnd: 0.64,
  skidEnd: 0.6,
  speedLinesEnd: 1.4,
  sparkleStart: 0.5,
  sparkleEnd: 1.9,
  flightEnd: 2,
};

// How this poem's card is taken, and the light it is taken in
const MATCH = {
  heroPoemNumber: 17,
  takenPoemNumbers: [],
  // Points toward a low afternoon sun, about 30 degrees above the horizon
  sunDirection: new THREE.Vector3(-0.3, 0.62, -1).normalize(),
  colors: { exterior: '#fff4dc', sun: '#ffdcaa', skyFill: '#aa9cf0', groundFill: '#e6cda8', beam: '#ffe6b8' },
  // The path of the sweep across the player's cards, from the player's right to left. It starts
  // inside the sweep shot's frame, so the hand is seen at the ready.
  sweepPath: [new THREE.Vector3(1, 2.5, 20), new THREE.Vector3(-8, 4, 16), new THREE.Vector3(-26, 3, 8)],
  // Character cutouts, in SVG units: the point of the drawing that lands on the cutout's
  // origin, and centimetres per SVG unit. The reader kneels about 90 cm tall. The hand is
  // drawn smaller than life (about 10 cm): the sweep shot's lens is only a hand's length from
  // the cards, where a true-size hand would fill the screen. It is mirrored so the fingers lead
  // the sweep toward the player's left.
  reader: { svg: readerSvg, anchor: [255, 660], scale: 0.169 },
  hand: { svg: playerHandSvg, anchor: [200, 140], scale: 0.07, lift: 2.5, mirror: true },
  // The swept card arcs up toward the camera and tumbles end over end. The path is relative to
  // the card; turn is how far it rotates about each axis along the way, in radians.
  flight: {
    control: new THREE.Vector3(1, 15, 4),
    end: new THREE.Vector3(4, 10, 11),
    turn: new THREE.Vector3(-Math.PI * 5, 0.6, Math.PI * 1.5),
  },
};

/**************************************************************
Helpers
***************************************************************/
function getEyesDrawing(eyesTime) {
  if (eyesTime < EYES.halfOpen) return 'closed';
  if (eyesTime < EYES.open) return 'half';
  return 'open';
}

/**************************************************************
Shots
***************************************************************/
// Hall shots are placed relative to the hero card and the reader, and river shots follow the
// card as the current carries it, so the camera tracks the layouts in karutaHall.js and
// tatsutaRiver.js
function createShots({ hero, reader, riverCardAfter }) {
  const floatingCard = (time) => riverCardAfter(time - RIVER.landing);

  return [
    {
      // Crane down over the match, ending on the reader kneeling beside the board, with the
      // window light behind
      name: 'hall',
      start: 0,
      end: 4.5,
      from: pose(new THREE.Vector3(45, 170, 215), new THREE.Vector3(-25, 0, -15), 42),
      to: pose(new THREE.Vector3(40, 75, 165), new THREE.Vector3(-30, 38, -20), 38),
    },
    {
      // Insert: the reader in close-up, drawing breath before the first syllable
      name: 'breath',
      start: 4.5,
      end: 6,
      insert: { name: 'readerBreath', from: sheetMove(1), to: sheetMove(1.06, 30, -10) },
    },
    {
      // Insert: the player's eyes opening
      name: 'eyes',
      start: 6,
      end: 7.5,
      insert: { name: 'playerEyes', from: sheetMove(1), to: sheetMove(1.1) },
    },
    {
      // Low across the hero card toward the reader as the first syllable sounds
      name: 'syllable',
      start: 7.5,
      end: 9,
      from: pose(near(hero, 22, 7, 6.5), near(reader, 0, 3, 8), 30),
      to: pose(near(hero, 17, 6, 4.5), near(reader, 0, 3, 8), 30),
    },
    {
      // Facing the player's side as the card is swept toward the lens
      name: 'sweep',
      start: 9,
      end: RIVER.fallStart,
      from: pose(near(hero, 2, 14, 35), near(hero, 0, 5, -1), 34),
      to: pose(near(hero, 1, 12, 31), near(hero, 0, 5, -1), 34),
    },
    {
      // Hard cut on the spinning card: it falls from the sky onto the Tatsuta River
      name: 'landing',
      world: 'river',
      start: RIVER.fallStart,
      end: 15,
      from: pose(new THREE.Vector3(-45, 115, 125), new THREE.Vector3(0, 10, 0), 40),
      to: pose(new THREE.Vector3(-35, 95, 105), new THREE.Vector3(3, 0, 0), 38),
    },
    {
      // Drifting after the card as the crimson spreads, leaving room for the poem on the left
      name: 'river',
      world: 'river',
      start: 15,
      end: 20,
      from: pose(near(floatingCard(15), -15, 65, 105), near(floatingCard(15), -12, 0, 0), 36),
      to: pose(near(floatingCard(20), -5, 55, 95), near(floatingCard(20), -12, 0, 0), 34),
    },
    {
      // Rising from the dyed water through the falling leaves to the maples on the far bank
      name: 'rise',
      world: 'river',
      start: 20,
      end: LOOP_SECONDS,
      from: pose(near(floatingCard(20), -5, 35, 80), floatingCard(20), 36),
      to: pose(near(floatingCard(24), -20, 45, 110), new THREE.Vector3(20, 110, -300), 42),
    },
  ];
}

/**************************************************************
Poem
***************************************************************/
export function createChihayaburu({ maxAnisotropy, inserts }) {
  const hall = createKarutaHall({ maxAnisotropy, match: MATCH });
  const river = createTatsutaRiver({ heroCard: hall.heroCard });

  const shots = createShots({
    hero: hall.heroRestPosition,
    reader: hall.readerPosition,
    riverCardAfter: river.getCardPositionAfter,
  });
  const getStart = (name) => shots.find((shot) => shot.name === name).start;
  const breathStart = getStart('breath');
  const eyesStart = getStart('eyes');
  const syllableStart = getStart('syllable');
  const sweepStart = getStart('sweep');

  // Sounds fire once, as the sequence passes their time
  const cues = [
    { name: 'breath', time: 4.7 },
    { name: 'bell', time: syllableStart + 0.1 },
    { name: 'slap', time: sweepStart + SWEEP.contact },
    { name: 'whoosh', time: sweepStart + SWEEP.contact + 0.02 },
    { name: 'splash', time: RIVER.landing },
  ];

  function getFx({ time, drawnTime, shot, reducedMotion }) {
    const sweepTime = time - sweepStart;
    const drawnSweepTime = drawnTime - sweepStart;
    const isImpact = sweepTime >= SWEEP.contact && sweepTime < SWEEP.impactEnd;
    const shakeProgress = getProgress(sweepTime, SWEEP.contact, SWEEP.shakeEnd);
    const speedProgress = getProgress(sweepTime, SWEEP.contact, SWEEP.speedLinesEnd);
    const hasContact = sweepTime >= SWEEP.contact;

    return {
      // The smear is the one thing animated on ones: it only lasts a few frames
      smear: sweepTime >= SWEEP.smearStart && sweepTime < SWEEP.contact
        ? getProgress(sweepTime, SWEEP.smearStart, SWEEP.contact)
        : 0,
      impact: !reducedMotion && isImpact ? 1 : 0,
      shake: !reducedMotion && hasContact && shakeProgress < 1 ? 1.2 * (1 - shakeProgress) ** 2 : 0,
      speedLines: !reducedMotion && hasContact && speedProgress < 1 ? 1 - speedProgress : 0,
      flight: drawnSweepTime >= SWEEP.contact
        ? easeOutCubic(getProgress(drawnSweepTime, SWEEP.contact, SWEEP.flightEnd))
        : 0,
      skid: easeOutCubic(getProgress(drawnSweepTime, SWEEP.contact, SWEEP.skidEnd)),
      sparkle: getProgress(drawnSweepTime, SWEEP.sparkleStart, SWEEP.sparkleEnd),
      ring: getProgress(drawnTime, syllableStart + 0.1, syllableStart + 1.5),
      syllable: time >= syllableStart + 0.1 && time < syllableStart + 1.4,
      // Silent from the breath until the card reaches the river
      musicDucked: time >= 4.4 && time < RIVER.fallStart,
      cardFall: getProgress(drawnTime, RIVER.fallStart, RIVER.landing),
      floatSeconds: drawnTime - RIVER.landing,
      ripple: drawnTime >= RIVER.landing ? getProgress(drawnTime, RIVER.landing, RIVER.rippleEnd) : 0,
      // Spreads at a steady pace, so the river shot sees a plume in blue water before the
      // crimson fills the view
      dye: getProgress(drawnTime, RIVER.landing, RIVER.dyeEnd),
      poem: time >= RIVER.poemStart && time < RIVER.poemEnd,
      water: shot.world === 'river' && time < FADE.outStart ? 'river' : null,
      fade: Math.max(getProgress(time, FADE.outStart, LOOP_SECONDS), 1 - getProgress(time, 0, FADE.inEnd)),
      breathWisps: time >= breathStart + BREATH_WISPS_DELAY,
      eyes: getEyesDrawing(drawnTime - eyesStart),
      glint: drawnTime - eyesStart >= EYES.glint,
      // The hand waits at the ready, then rides the smear's leading edge (on ones)
      handVisible: sweepTime >= SWEEP.handStart && sweepTime < SWEEP.contact,
      handAlong: Math.min(1, getProgress(sweepTime, SWEEP.smearStart, SWEEP.contact) * 1.2),
    };
  }

  // Moves this frame's world into place and says what the post pass should draw
  function getView({ frame, time, camera, pointScale }) {
    if (frame.insert) return inserts.getView(frame, camera.aspect);
    if (frame.world === 'river') {
      river.update({ drawnTime: frame.drawnTime, fx: frame.fx });
      return { scene: river.scene, camera, ink: true };
    }
    const { drawnTime, fx } = frame;
    const shadowState = hall.update({ time, drawnTime, fx, pointScale, cameraPosition: camera.position });
    return { scene: hall.scene, camera, ink: true, shadowState };
  }

  return {
    number: MATCH.heroPoemNumber,
    syllable: 'ち',
    description:
      "Anime-style animated scene for poem No. 17: a competitive karuta match on tatami mats in warm afternoon light. The reader, kneeling beside the board in an orange jacket, draws breath. A player's eyes open. The first syllable, chi, sounds, and the player's hand sweeps the card karakurenai ni into the air. It falls onto the Tatsuta River in autumn, where maple leaves drift and the water around the card turns crimson.",
    loopSeconds: LOOP_SECONDS,
    stillFrameTime: STILL_FRAME_TIME,
    scenes: [hall.scene, inserts.getScene('readerBreath'), inserts.getScene('playerEyes'), river.scene],
    ...createSequence({ shots, cues, getFx }),
    getView,
    // Speed lines radiate from wherever the flying card is
    getActionPoint: () => hall.heroCard.mesh.position,
  };
}
