import * as THREE from 'three';

// Camera and timing tools shared by every poem. Each poem's module (chihayaburu.js,
// seWoHayami.js) lists its own shots and cues and turns them into a sequence here.

// Object motion steps at 12 fps ("on twos"), like hand-drawn animation; the camera stays smooth
export const TWOS_FPS = 12;
// Shots are composed for 16:9. Narrower (portrait) screens widen the vertical field of view,
// up to this factor, so the subject keeps its width instead of being cropped.
const COMPOSED_ASPECT = 16 / 9;
const MAX_FOV_STRETCH = 2.2;

/**************************************************************
Timing
***************************************************************/
export function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

export function getProgress(time, start, end) {
  return clamp01((time - start) / (end - start));
}

export function easeInOutSine(t) {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

export function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function onTwos(time) {
  return Math.floor(time * TWOS_FPS) / TWOS_FPS;
}

/**************************************************************
Camera
***************************************************************/
export function pose(position, target, fov) {
  return { position, target, fov };
}

export function near(base, x, y, z) {
  return base.clone().add(new THREE.Vector3(x, y, z));
}

// A slow camera move across a flat insert drawing
export function sheetMove(zoom, panX = 0, panY = 0) {
  return { zoom, panX, panY };
}

export function fitFieldOfView(fov, aspect) {
  if (aspect >= COMPOSED_ASPECT) return fov;
  const stretch = Math.min(COMPOSED_ASPECT / aspect, MAX_FOV_STRETCH);
  const halfAngle = Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * stretch);
  return THREE.MathUtils.radToDeg(halfAngle * 2);
}

/**************************************************************
Sequence
***************************************************************/
// Turns a shot list into a pure function of time. Each shot moves between two camera poses
// (from, to), or across a flat drawing if it has an insert. getFx returns the poem's effect
// values. Two more settings are optional:
// - follow(time) carries both poses along with whatever that function tracks.
// - aside aims the camera this many centimetres to the left, which moves the subject right and
//   leaves room for the poem beside it. Upright screens show the poem above, so they skip it.
export function createSequence({ shots, cues, getFx }) {
  const camera = pose(new THREE.Vector3(), new THREE.Vector3(), 35);

  function blendInsert({ name, from, to }, blend) {
    return {
      name,
      zoom: THREE.MathUtils.lerp(from.zoom, to.zoom, blend),
      panX: THREE.MathUtils.lerp(from.panX, to.panX, blend),
      panY: THREE.MathUtils.lerp(from.panY, to.panY, blend),
    };
  }

  function placeCamera(shot, { blend, time, aspect }) {
    camera.position.lerpVectors(shot.from.position, shot.to.position, blend);
    camera.target.lerpVectors(shot.from.target, shot.to.target, blend);
    camera.fov = THREE.MathUtils.lerp(shot.from.fov, shot.to.fov, blend);
    if (shot.follow) {
      const offset = shot.follow(time);
      camera.position.add(offset);
      camera.target.add(offset);
    }
    if (shot.aside && aspect > 1) {
      camera.target.x -= shot.aside;
    }
  }

  // An insert shot returns its sheet move, and the 3D camera keeps its last pose
  function getFrame(time, { reducedMotion, aspect }) {
    const shot = shots.find(({ start, end }) => time >= start && time < end) ?? shots[shots.length - 1];
    const blend = easeInOutSine(getProgress(time, shot.start, shot.end));
    if (!shot.insert) {
      placeCamera(shot, { blend, time, aspect });
    }

    const drawnTime = onTwos(time);
    return {
      shot,
      world: shot.world ?? 'hall',
      insert: shot.insert ? blendInsert(shot.insert, blend) : null,
      camera,
      drawnTime,
      fx: getFx({ time, drawnTime, shot, reducedMotion }),
    };
  }

  // One moment for each world and drawing the sequence visits
  const sceneTimes = [...new Map(shots.map((shot) => [shot.insert?.name ?? shot.world, shot.start])).values()];

  // Names of the cues passed since the last frame, so each one fires once
  function getCues(previousTime, time) {
    return cues.filter((cue) => cue.time > previousTime && cue.time <= time).map((cue) => cue.name);
  }

  return { getFrame, getCues, sceneTimes };
}
