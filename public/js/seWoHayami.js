import * as THREE from 'three';
import {
  createSequence,
  easeInOutSine,
  easeOutCubic,
  getProgress,
  near,
  pose,
  sheetMove,
  TWOS_FPS,
} from './director.js';
import { createDividedRapids } from './dividedRapids.js';
import { createKarutaHall } from './karutaHall.js';
import { getDistance, getTravelTime, STREAM } from './streamFlow.js';

// Poem No. 77, "Se o hayami", by Claude Opus 5.6: later in the same match, as evening comes. No.
// 17's place on the board is empty now. One syllable is enough to know this card, and taking it
// leads to rapids that a boulder divides, and that meet again.

const LOOP_SECONDS = 28;
// With reduced motion the poem opens paused here: the two cards side by side, the poem showing
const STILL_FRAME_TIME = 22.4;

// The stream, in seconds from the start of the poem
const RAPIDS = {
  start: 7.9,
  plungeEnd: 8.7,
  // The cards reach the boulder and are parted
  split: 11.4,
  // From here the streamlines have closed again and the cards drift together until they touch
  meetStart: 17.4,
  touch: 19.7,
  poemStart: 20.5,
  poemEnd: 27,
};
// The last shot: how long the camera takes to stop drifting with the cards
const RISE = { start: 22.6, glideSeconds: 2.5 };
const FADE = { outStart: 27, inEnd: 0.5 };
// How far the view turns aside for the poem, in centimetres
const ASIDE = 6;
// Two koto lines play as the current divides, and lead back to one note as the cards touch. This
// is how long they take to get there (TWO_VOICES.approach in soundscape.js).
const APPROACH_SECONDS = 1.8;

// The sound reaches the ear in four drawings, on twos
const LISTEN = { start: 0.45, drawingSeconds: 2 / TWOS_FPS, drawings: 4 };

// Moments in the take, in seconds from its start. One syllable decides it, so it is quick.
const TAKE = {
  handStart: 0.06,
  smearStart: 0.15,
  contact: 0.24,
  // Held for two frames of 24 fps film, as in No. 17
  impactEnd: 0.24 + 2 / 24,
  shakeEnd: 0.54,
  skidEnd: 0.5,
  speedLinesEnd: 1.2,
  sparkleStart: 0.4,
  sparkleEnd: 1.6,
  flightEnd: 1.75,
};

// How this poem's card is taken, and the light it is taken in
const MATCH = {
  heroPoemNumber: 77,
  takenPoemNumbers: [17],
  // Lower than in No. 17's match: about 16 degrees above the horizon
  sunDirection: new THREE.Vector3(-0.3, 0.3, -1).normalize(),
  colors: { exterior: '#ffcf9c', sun: '#ff9d62', skyFill: '#7f7ce0', groundFill: '#d8a58c', beam: '#ffb27c' },
  // Across the centre line to the card in the opponent's far corner
  sweepPath: [new THREE.Vector3(-33, 2.5, -3), new THREE.Vector3(-36, 4.5, -9), new THREE.Vector3(-38.5, 2, -19)],
  mirrorHand: false,
  // Two tumbles, ending face up to the lens with the verse the right way up
  flight: {
    control: new THREE.Vector3(4, 14, -6),
    end: new THREE.Vector3(20, 11.5, -5),
    turn: new THREE.Vector3(1.2 - Math.PI * 4, -3.06, -1.01),
  },
};
const IMPACT_COLORS = { paper: new THREE.Color('#eef1ff'), ink: new THREE.Color('#161a40') };

/**************************************************************
Helpers
***************************************************************/
// Seconds of travel along the current: zero as the cards pass the boulder's middle
function getTravel(time) {
  return time - RAPIDS.split + getTravelTime(-STREAM.radius * STREAM.stretch);
}

// The point midway between the two cards
function getMiddle(time) {
  return new THREE.Vector3(0, 0, getDistance(getTravel(time)));
}

// The camera drifts along with the cards until the last shot, then glides to a stop
function getGlide(time) {
  const seconds = Math.min(time - RISE.start, RISE.glideSeconds);
  const drifted = STREAM.poolSpeed * (seconds - seconds ** 2 / (2 * RISE.glideSeconds));
  return getMiddle(RISE.start).add(new THREE.Vector3(0, 0, drifted));
}

// Rises from 0 to 1 between the first two times and falls back between the last two
function getSwell(time, riseStart, riseEnd, fallStart, fallEnd) {
  return easeInOutSine(getProgress(time, riseStart, riseEnd)) * (1 - easeInOutSine(getProgress(time, fallStart, fallEnd)));
}

/**************************************************************
Shots
***************************************************************/
function createShots({ hero, taken }) {
  // The reunion ends on this pose, and the last shot rises out of it without a cut
  const overTheCards = pose(new THREE.Vector3(-3, 30, 18), new THREE.Vector3(0, 0, 0), 34);
  const stoppedAt = getGlide(LOOP_SECONDS);

  return [
    {
      // From the empty place where No. 17 lay, back and up to the reader taking the next card
      name: 'gap',
      start: 0,
      end: 3.6,
      from: pose(near(taken, 7, 15, 25), near(taken, 0, 0, -2), 34),
      to: pose(new THREE.Vector3(26, 54, 122), new THREE.Vector3(-37, 43, -14), 40),
    },
    {
      // Insert: the player's ear, as the sound arrives
      name: 'listen',
      start: 3.6,
      end: 5.3,
      insert: { name: 'playerEar', from: sheetMove(1), to: sheetMove(1.12, -40, 10) },
    },
    {
      // Straight down on the board: the syllable spreads over the cards, and one answers. From
      // this high the side of a card is thinner than a pixel, so its crease line would break into
      // dots. The border painted on each card is outline enough.
      name: 'syllable',
      start: 5.3,
      end: 6.3,
      creases: false,
      from: pose(new THREE.Vector3(-4, 98, 20), new THREE.Vector3(-6, 0, 0), 42),
      to: pose(new THREE.Vector3(-8, 88, 18), new THREE.Vector3(-10, 0, -1), 42),
    },
    {
      // From the side: the hand crosses the centre line and drives the card out. The reader
      // would fill the background from here, so this shot leaves them out.
      name: 'take',
      start: 6.3,
      end: RAPIDS.start,
      from: pose(near(hero, 41, 19, 7), near(hero, 0, 4, 0), 34),
      to: pose(near(hero, 38, 17, 5), near(hero, 0, 5, -2), 34),
    },
    {
      // Backing downstream ahead of the cards, until the boulder comes into frame
      name: 'plunge',
      world: 'rapids',
      start: RAPIDS.start,
      end: 10.7,
      from: pose(new THREE.Vector3(5, 17, -78), new THREE.Vector3(0, 30, -160), 48),
      to: pose(new THREE.Vector3(0, 37, 34), new THREE.Vector3(0, 9, -100), 46),
    },
    {
      // Over the boulder's nose as the current breaks on it
      name: 'split',
      world: 'rapids',
      start: 10.7,
      end: 13.3,
      from: pose(new THREE.Vector3(33, 32, -14), new THREE.Vector3(-1, 1, -48), 42),
      to: pose(new THREE.Vector3(22, 56, 26), new THREE.Vector3(0, 0, -11), 42),
    },
    {
      // A bird's-eye view, carried along with the cards: the rock keeps them apart
      name: 'apart',
      world: 'rapids',
      start: 13.3,
      end: 16.7,
      follow: getMiddle,
      from: pose(new THREE.Vector3(0, 64, 13), new THREE.Vector3(0, 0, 1), 40),
      to: pose(new THREE.Vector3(0, 54, 13), new THREE.Vector3(0, 0, 1), 40),
    },
    {
      // Close above the pool as they drift together
      name: 'meet',
      world: 'rapids',
      start: 16.7,
      end: RISE.start,
      follow: getMiddle,
      aside: ASIDE,
      from: pose(new THREE.Vector3(3, 40, 26), new THREE.Vector3(2, 0, 0), 36),
      to: overTheCards,
    },
    {
      // Rising from the joined cards to look back up the whole valley
      name: 'rise',
      world: 'rapids',
      start: RISE.start,
      end: LOOP_SECONDS,
      follow: getGlide,
      aside: ASIDE,
      from: overTheCards,
      to: pose(new THREE.Vector3(-10, 58, 290).sub(stoppedAt), new THREE.Vector3(-8, 42, -160).sub(stoppedAt), 44),
    },
  ];
}

/**************************************************************
Poem
***************************************************************/
export function createSeWoHayami({ maxAnisotropy, inserts }) {
  const hall = createKarutaHall({ maxAnisotropy, match: MATCH });
  const rapids = createDividedRapids({ heroCard: hall.heroCard, maxAnisotropy });

  const shots = createShots({ hero: hall.heroRestPosition, taken: hall.takenPosition });
  const getStart = (name) => shots.find((shot) => shot.name === name).start;
  const listenStart = getStart('listen');
  const syllableStart = getStart('syllable');
  const takeStart = getStart('take');

  const cues = [
    { name: 'breath', time: listenStart + 0.2 },
    { name: 'bell', time: syllableStart + 0.05 },
    { name: 'slap', time: takeStart + TAKE.contact },
    { name: 'whoosh', time: takeStart + TAKE.contact + 0.02 },
    { name: 'crash', time: RAPIDS.split },
    { name: 'part', time: RAPIDS.split + 0.35 },
    { name: 'approach', time: RAPIDS.touch - APPROACH_SECONDS },
    { name: 'chime', time: RAPIDS.touch },
  ];

  function getFx({ time, drawnTime, shot, reducedMotion }) {
    const takeTime = time - takeStart;
    const drawnTakeTime = drawnTime - takeStart;
    const hasContact = takeTime >= TAKE.contact;
    const isImpact = hasContact && takeTime < TAKE.impactEnd;
    const takeShake = hasContact ? (1 - getProgress(takeTime, TAKE.contact, TAKE.shakeEnd)) ** 2 : 0;
    const splitShake = time >= RAPIDS.split ? (1 - getProgress(time, RAPIDS.split, RAPIDS.split + 0.5)) ** 2 : 0;
    const speedProgress = getProgress(takeTime, TAKE.contact, TAKE.speedLinesEnd);
    const isRapids = shot.world === 'rapids';

    return {
      smear: takeTime >= TAKE.smearStart && takeTime < TAKE.contact
        ? getProgress(takeTime, TAKE.smearStart, TAKE.contact)
        : 0,
      impact: !reducedMotion && isImpact ? 1 : 0,
      shake: reducedMotion ? 0 : takeShake * 1.2 + splitShake * 1.5,
      speedLines: !reducedMotion && hasContact && speedProgress < 1 ? 1 - speedProgress : 0,
      flight: drawnTakeTime >= TAKE.contact
        ? easeOutCubic(getProgress(drawnTakeTime, TAKE.contact, TAKE.flightEnd))
        : 0,
      skid: easeOutCubic(getProgress(drawnTakeTime, TAKE.contact, TAKE.skidEnd)),
      sparkle: getProgress(drawnTakeTime, TAKE.sparkleStart, TAKE.sparkleEnd),
      handVisible: takeTime >= TAKE.handStart && takeTime < TAKE.contact,
      handAlong: Math.min(1, getProgress(takeTime, TAKE.smearStart, TAKE.contact) * 1.2),
      readerHidden: shot.name === 'take',

      ring: getProgress(drawnTime, syllableStart + 0.05, syllableStart + 1),
      syllable: time >= syllableStart + 0.05 && time < takeStart,
      // The memory of the card just taken, then the eye finding the next one
      takenGlow: 1 - getProgress(drawnTime, 0.7, 2.6),
      heroGlow: getProgress(drawnTime, syllableStart + 0.3, syllableStart + 0.5) * (hasContact ? 0 : 1),
      earWave: Math.min(LISTEN.drawings, Math.floor((drawnTime - listenStart - LISTEN.start) / LISTEN.drawingSeconds) + 1),

      travel: getTravel(time),
      plunge: 1 - getProgress(time, RAPIDS.start, RAPIDS.plungeEnd) ** 2,
      meeting: easeInOutSine(getProgress(time, RAPIDS.meetStart, RAPIDS.touch)),
      spraySeconds: drawnTime - RAPIDS.split,
      ringSeconds: time - RAPIDS.touch,
      fireflies: getProgress(time, 17.5, 23),

      // Silent from the listening until the two cards have touched
      musicDucked: time >= listenStart - 0.1 && time < RAPIDS.poemStart,
      water: isRapids && time < FADE.outStart ? (time < RAPIDS.meetStart ? 'rapids' : 'river') : null,
      // The sound of the water parts to the left and right with the current, and closes with it
      waterSpread: getSwell(time, RAPIDS.split, RAPIDS.split + 1, 15.5, RAPIDS.meetStart),
      poem: time >= RAPIDS.poemStart && time < RAPIDS.poemEnd,
      glow: isRapids ? 0.5 : (shot.insert ? 0 : 0.35),
      fade: Math.max(getProgress(time, FADE.outStart, LOOP_SECONDS), 1 - getProgress(time, 0, FADE.inEnd)),
    };
  }

  // Moves this frame's world into place and says what the post pass should draw
  function getView({ frame, time, camera, pointScale }) {
    const { drawnTime, fx } = frame;
    if (frame.insert) return inserts.getView(frame, camera.aspect);
    if (frame.world === 'rapids') {
      rapids.update({ time, drawnTime, fx, pointScale });
      return { scene: rapids.scene, camera, ink: true, inkColor: rapids.inkColor };
    }
    const shadowState = hall.update({ time, drawnTime, fx, pointScale, cameraPosition: camera.position });
    const { creases } = frame.shot;
    return { scene: hall.scene, camera, ink: true, creases, shadowState, impactColors: IMPACT_COLORS };
  }

  return {
    number: MATCH.heroPoemNumber,
    syllable: 'せ',
    description:
      "Anime-style animated scene for poem No. 77: the karuta match goes on in low evening light, and one place on the board is empty. A player's ear catches the first syllable, se, and the player's hand drives the card across the mats. Two cards, the two halves of the poem, plunge into rapids. A boulder parts them, and a crimson thread in the water parts with them. Below the rock they drift back together in a still pool, among fireflies.",
    loopSeconds: LOOP_SECONDS,
    stillFrameTime: STILL_FRAME_TIME,
    scenes: [hall.scene, inserts.getScene('playerEar'), rapids.scene],
    ...createSequence({ shots, cues, getFx }),
    getView,
    getActionPoint: () => hall.heroCard.mesh.position,
  };
}
