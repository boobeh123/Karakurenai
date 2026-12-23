// Watches how long frames take and says when the scene should drop to cheaper settings.

// Half the frames slower than this is under about 28 fps
const SLOW_FRAME_MS = 36;
// Frames are judged in batches of at least this long and this many. That is enough for the
// median to ignore a few one-off stalls, such as a shader compiling.
const BATCH_MS = 1000;
const BATCH_FRAMES = 12;

export function createFrameBudget() {
  let frames = [];
  let batchMs = 0;

  function reset() {
    frames = [];
    batchMs = 0;
  }

  // Call once per frame. True when the latest batch of frames was too slow.
  function isTooSlow(frameMs) {
    frames.push(frameMs);
    batchMs += frameMs;
    if (batchMs < BATCH_MS || frames.length < BATCH_FRAMES) return false;

    const median = frames.sort((a, b) => a - b)[Math.floor(frames.length / 2)];
    reset();
    return median > SLOW_FRAME_MS;
  }

  return { reset, isTooSlow };
}
