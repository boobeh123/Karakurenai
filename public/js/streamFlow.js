import { clamp01 } from './director.js';

// The stream around the boulder in poem No. 77, as ideal flow. In an ideal fluid, the current
// that meets a rock divides, slides past on both sides, and closes again behind it: streamlines
// that part always meet again. The water shader, the two cards and the leaves all follow these
// equations, so they always agree.

// Centimetres and seconds. x runs across the stream and z along it: the current flows toward +z.
export const STREAM = {
  // The current passes the boulder outside an ellipse this wide (from the middle) and this many
  // times longer. The boulder itself is a little smaller, which leaves room for foam.
  radius: 15,
  stretch: 3,
  // Rapids down to the boulder's tail, then the water slows into a pool
  rapidsSpeed: 26,
  poolSpeed: 10,
  poolStart: 40,
  poolEnd: 110,
};

const POOL_LENGTH = STREAM.poolEnd - STREAM.poolStart;
const POOL_SLOWNESS = 1 / STREAM.poolSpeed - 1 / STREAM.rapidsSpeed;
// How far upstream and downstream positions are searched for
const REACH = { min: -400, max: 900 };
const SEARCH_STEPS = 36;

/**************************************************************
Helpers
***************************************************************/
// Finds where a rising function crosses a value
function findCrossing(getValue, wanted, start, end) {
  let low = start;
  let high = end;
  for (let step = 0; step < SEARCH_STEPS; step += 1) {
    const middle = (low + high) / 2;
    if (getValue(middle) < wanted) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return (low + high) / 2;
}

/**************************************************************
Flow
***************************************************************/
// Seconds the current takes from the boulder's middle (z = 0) to z; negative upstream
export function getTravelTime(z) {
  const eased = clamp01((z - STREAM.poolStart) / POOL_LENGTH);
  const slowed = POOL_LENGTH * (eased ** 3 - eased ** 4 / 2) + Math.max(0, z - STREAM.poolEnd);
  return z / STREAM.rapidsSpeed + POOL_SLOWNESS * slowed;
}

// Where the current has carried something after that many seconds
export function getDistance(travelTime) {
  return findCrossing(getTravelTime, travelTime, REACH.min, REACH.max);
}

// The path of whatever started `lane` centimetres from the middle, far upstream. Solves the
// stream function x * (1 - r² / (x² + (z / stretch)²)) = lane for x.
export function getStreamlineX(lane, z) {
  const start = Math.abs(lane);
  const alongSquared = (z / STREAM.stretch) ** 2;
  const radiusSquared = STREAM.radius ** 2;
  const getLane = (x) => x * (1 - radiusSquared / (x * x + alongSquared));
  const nearest = Math.max(start, Math.sqrt(Math.max(0, radiusSquared - alongSquared)));
  return Math.sign(lane) * findCrossing(getLane, start, nearest, start + STREAM.radius);
}

// The same equations for shaders
export const streamFlowChunk = /* glsl */ `
  const float STREAM_RADIUS = ${STREAM.radius.toFixed(4)};
  const float STREAM_STRETCH = ${STREAM.stretch.toFixed(4)};
  const float POOL_START = ${STREAM.poolStart.toFixed(4)};
  const float POOL_END = ${STREAM.poolEnd.toFixed(4)};
  const float POOL_LENGTH = ${POOL_LENGTH.toFixed(4)};

  // Distance from the boulder's middle, measured so the current's edge is a circle
  float getRockDistance(vec2 point) {
    return length(vec2(point.x, point.y / STREAM_STRETCH));
  }

  float getLane(vec2 point) {
    float fromRock = max(getRockDistance(point), 1.0);
    return point.x * (1.0 - STREAM_RADIUS * STREAM_RADIUS / (fromRock * fromRock));
  }

  float getTravelTime(float z) {
    float eased = clamp((z - POOL_START) / POOL_LENGTH, 0.0, 1.0);
    float slowed = POOL_LENGTH * (eased * eased * eased - 0.5 * eased * eased * eased * eased) + max(0.0, z - POOL_END);
    return z / ${STREAM.rapidsSpeed.toFixed(4)} + ${POOL_SLOWNESS.toFixed(6)} * slowed;
  }
`;
