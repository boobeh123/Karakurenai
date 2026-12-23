import * as THREE from 'three';
import { fitFieldOfView } from './director.js';
import { createFrameBudget } from './frameBudget.js';
import { createPoems } from './poemList.js';
import { createPostPass, QUALITY_LEVELS } from './postPass.js';
import { createSoundscape } from './soundscape.js';

/**************************************************************
DOM selectors
***************************************************************/
const sceneCanvas = document.querySelector('.sceneCanvas');
const sceneLoading = document.querySelector('.sceneLoading');
const sceneError = document.querySelector('.sceneError');
const syllableCue = document.querySelector('.syllableCue');
const poemCards = [...document.querySelectorAll('.poemCard')];
const poemPicker = document.querySelector('.poemPicker');
const poemButtons = [...document.querySelectorAll('.poemButton')];
const poemCredits = [...document.querySelectorAll('.creditPoem')];
const motionToggle = document.querySelector('.motionToggle');
const motionToggleLabel = document.querySelector('.motionToggleLabel');
const soundToggle = document.querySelector('.soundToggle');
const soundToggleState = document.querySelector('.soundToggleState');

const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const MAX_PIXEL_RATIO = 2;
// Caps the time step after a stall so the scene never jumps ahead
const MAX_FRAME_SECONDS = 0.1;
// How long after the first frame the other poems' shaders are built: once it is on screen, but
// while a playing scene is still fading in from blank paper
const PREPARE_DELAY_MS = 100;

let renderer = null;
let camera = null;
let postPass = null;
let poems = [];
let poem = null;
let poemTime = 0;
let previousPoemTime = 0;
let isPlaying = !reducedMotionQuery.matches;
let lastFrameTime = null;
let qualityLevel = 0;
const rehearsedPoems = new Set();
const frameBudget = createFrameBudget();
const soundscape = createSoundscape();
const drawingBufferSize = new THREE.Vector2();
const shakeOffset = new THREE.Vector3();
const speedCenter = new THREE.Vector3();

/**************************************************************
Helpers
***************************************************************/
function showError(message) {
  sceneError.textContent = message;
  sceneError.hidden = false;
  sceneLoading.hidden = true;
  motionToggle.hidden = true;
  soundToggle.hidden = true;
  poemPicker.hidden = true;
}

// The renderer exists before the fonts load; the scene is only ready once setup finishes
function isSceneReady() {
  return renderer !== null && postPass !== null;
}

function updateMotionToggle() {
  motionToggleLabel.textContent = isPlaying ? 'Pause' : 'Play';
}

// Sound that is switched on still waits for the animation, and the label says so
function updateSoundToggle() {
  if (soundToggle.disabled) return;
  const isOn = soundscape.isEnabled();
  soundToggle.setAttribute('aria-pressed', String(isOn));
  soundToggleState.textContent = isOn ? (isPlaying ? 'on' : 'paused') : 'off';
}

// Sound follows the scene: it stops with Pause and while the tab is hidden
async function syncSound() {
  try {
    await soundscape.setRunning(isPlaying && !document.hidden);
  } catch (error) {
    console.warn('Sound could not follow the scene state.', error);
  }
}

// The dev server only: ?t=8 opens any poem paused at 8 seconds, to inspect that moment, and
// ?quality=2 holds one of the QUALITY_LEVELS. Vite removes this from production builds.
function getDevSetting(name) {
  if (!import.meta.env.DEV) return null;
  const param = new URLSearchParams(window.location.search).get(name);
  const value = Number(param);
  return param !== null && Number.isFinite(value) ? value : null;
}

// Poem links look like karakurenai.netlify.app/#77
function findLinkedPoem() {
  return poems.find(({ number }) => window.location.hash === `#${number}`);
}

function belongsToPoem(element) {
  return Number(element.dataset.poem) === poem.number;
}

function updateCamera({ camera: shot, fx }) {
  camera.position.copy(shot.position);
  if (fx.shake > 0) {
    shakeOffset.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
    camera.position.addScaledVector(shakeOffset, fx.shake * 2);
  }
  camera.lookAt(shot.target);

  const fov = fitFieldOfView(shot.fov, camera.aspect);
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  // three.js would only do this when it draws, too late for the speed lines, whose centre is
  // projected through the camera first
  camera.updateMatrixWorld();
}

// Converts a size in centimetres to pixels at 1 cm from the camera, for point sprites
function getPointScale() {
  renderer.getDrawingBufferSize(drawingBufferSize);
  return drawingBufferSize.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
}

function getFrameAt(time) {
  return poem.getFrame(time, { reducedMotion: reducedMotionQuery.matches, aspect: camera.aspect });
}

function updatePicture({ fx }) {
  const { uniforms } = postPass;
  uniforms.impact.value = fx.impact;
  uniforms.fade.value = fx.fade;
  uniforms.glow.value = fx.glow ?? 0;
  uniforms.speedLines.value = fx.speedLines;
  if (fx.speedLines > 0) {
    speedCenter.copy(poem.getActionPoint()).project(camera);
    uniforms.speedCenter.value.set(speedCenter.x * 0.5 + 0.5, speedCenter.y * 0.5 + 0.5);
  }
}

function updateOverlays({ fx }) {
  syllableCue.classList.toggle('isVisible', fx.syllable);
  poemCards.forEach((card) => card.classList.toggle('isVisible', fx.poem && belongsToPoem(card)));
}

function updateSound({ fx }) {
  soundscape.setMusicDucked(fx.musicDucked);
  soundscape.setWater(fx.water);
  soundscape.setWaterSpread(fx.waterSpread ?? 0);
  poem.getCues(previousPoemTime, poemTime).forEach((cue) => soundscape.playCue(cue));
}

/**************************************************************
Main logic
***************************************************************/
// Moves the camera and the poem's world to a frame, and returns the view to draw
function stageFrame(frame, time) {
  // Insert shots are flat drawings with their own camera; the 3D camera holds still meanwhile
  if (!frame.insert) {
    updateCamera(frame);
  }
  const view = poem.getView({ frame, time, camera, pointScale: getPointScale() });
  updatePicture(frame);
  return view;
}

// Some graphics drivers only finish a shader when it first draws, and that wait would show as a
// stutter at the first cut to each world. So a poem draws all its worlds once before it starts
// playing, while the screen is still blank paper. A paused one has no cuts to prepare for.
function rehearsePoem() {
  rehearsedPoems.add(poem);
  poem.sceneTimes.forEach((time) => postPass.rehearse(time, stageFrame(getFrameAt(time), time)));
}

function renderFrame() {
  if (isPlaying && !rehearsedPoems.has(poem)) {
    rehearsePoem();
  }
  const frame = getFrameAt(poemTime);
  const view = stageFrame(frame, poemTime);
  updateOverlays(frame);
  updateSound(frame);
  previousPoemTime = poemTime;
  postPass.render(poemTime, view);
}

function preparePoem({ scenes }) {
  scenes.forEach(postPass.prepare);
}

function prepareOtherPoems() {
  poems.filter((other) => !rehearsedPoems.has(other)).forEach(preparePoem);
}

function showPoem(nextPoem, startTime) {
  poem = nextPoem;
  poemTime = startTime;
  previousPoemTime = startTime;
  syllableCue.textContent = poem.syllable;
  sceneCanvas.setAttribute('aria-label', poem.description);
  poemCredits.forEach((credit) => {
    credit.hidden = !belongsToPoem(credit);
  });
  poemButtons.forEach((button) => button.setAttribute('aria-current', String(belongsToPoem(button))));
}

// The poems follow one another; after the last, the first comes round again
function advanceTime(seconds) {
  poemTime += seconds;
  if (poemTime >= poem.loopSeconds) {
    const nextPoem = poems[(poems.indexOf(poem) + 1) % poems.length];
    showPoem(nextPoem, poemTime - poem.loopSeconds);
  }
}

// A playing scene starts the chosen poem from the top; a paused one shows its still frame
function getOpeningTime(openingPoem) {
  return getDevSetting('t') ?? (isPlaying ? 0 : openingPoem.stillFrameTime);
}

function jumpToPoem(nextPoem) {
  showPoem(nextPoem, getOpeningTime(nextPoem));
  if (!isPlaying) {
    renderFrame();
  }
}

function lowerQuality() {
  if (qualityLevel === QUALITY_LEVELS.length - 1) return;
  qualityLevel += 1;
  resizeScene();
}

function animate(now) {
  if (lastFrameTime === null) {
    lastFrameTime = now;
  }
  const frameMs = now - lastFrameTime;
  lastFrameTime = now;
  if (getDevSetting('quality') === null && frameBudget.isTooSlow(frameMs)) {
    lowerQuality();
  }
  advanceTime(Math.min(frameMs / 1000, MAX_FRAME_SECONDS));
  renderFrame();
}

function startLoop() {
  lastFrameTime = null;
  frameBudget.reset();
  renderer.setAnimationLoop(animate);
}

function stopLoop() {
  renderer.setAnimationLoop(null);
}

function play() {
  isPlaying = true;
  updateMotionToggle();
  updateSoundToggle();
  if (!document.hidden) {
    startLoop();
  }
  syncSound();
}

function pause() {
  isPlaying = false;
  updateMotionToggle();
  updateSoundToggle();
  stopLoop();
  syncSound();
}

function resizeScene() {
  if (!isSceneReady()) return;
  const width = sceneCanvas.clientWidth;
  const height = sceneCanvas.clientHeight;
  const quality = QUALITY_LEVELS[qualityLevel];
  const pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO) * quality.scale;

  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  postPass.setSize(Math.round(width * pixelRatio), Math.round(height * pixelRatio), pixelRatio, quality);

  // A paused scene still needs to redraw at the new size
  if (!isPlaying) {
    renderFrame();
  }
}

/**************************************************************
Handlers
***************************************************************/
function toggleMotion() {
  if (!isSceneReady()) return;
  if (isPlaying) {
    pause();
  } else {
    play();
  }
}

// Browsers only let audio start from a click, so the soundscape is built here
async function toggleSound() {
  try {
    await soundscape.setEnabled(!soundscape.isEnabled());
    updateSoundToggle();
  } catch (error) {
    console.error(error);
    soundToggle.disabled = true;
    soundToggleState.textContent = 'unavailable';
  }
}

function handlePoemButton(event) {
  if (!isSceneReady()) return;
  const { poem: number } = event.currentTarget.dataset;
  window.history.replaceState(null, '', `#${number}`);
  jumpToPoem(findLinkedPoem());
}

function handleHashChange() {
  const linkedPoem = findLinkedPoem();
  if (isSceneReady() && linkedPoem) {
    jumpToPoem(linkedPoem);
  }
}

function handleVisibilityChange() {
  if (!isSceneReady()) return;
  if (document.hidden) {
    stopLoop();
  } else if (isPlaying) {
    startLoop();
  }
  syncSound();
}

function handleReducedMotionChange(event) {
  if (event.matches && isPlaying) {
    pause();
  }
}

// The browser can take the GPU away (a driver reset, a laptop waking up). three.js rebuilds
// its resources once it returns, but a paused scene has no next frame to draw them in.
function handleContextRestored() {
  rehearsedPoems.clear();
  if (isSceneReady() && !isPlaying) {
    window.requestAnimationFrame(renderFrame);
  }
}

async function init() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas: sceneCanvas, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    camera = new THREE.PerspectiveCamera(35, 1, 1, 2000);
    poems = await createPoems({ maxAnisotropy: renderer.capabilities.getMaxAnisotropy() });
    postPass = createPostPass(renderer, camera);
    qualityLevel = getDevSetting('quality') ?? 0;

    // Reduced motion opens paused on the poem's still frame, with the poem showing
    if (getDevSetting('t') !== null) {
      isPlaying = false;
    }
    const firstPoem = findLinkedPoem() ?? poems[0];
    showPoem(firstPoem, getOpeningTime(firstPoem));

    preparePoem(firstPoem);
    resizeScene();
    renderFrame();
    updateMotionToggle();
    sceneLoading.hidden = true;
    soundToggle.hidden = !soundscape.isSupported;
    if (isPlaying) {
      play();
    }
    window.setTimeout(prepareOtherPoems, PREPARE_DELAY_MS);
  } catch (error) {
    console.error(error);
    renderer = null;
    showError("The scene couldn't start. It needs a browser with WebGL 2 turned on.");
  }
}

/**************************************************************
Event listeners
***************************************************************/
motionToggle.addEventListener('click', toggleMotion);
soundToggle.addEventListener('click', toggleSound);
poemButtons.forEach((button) => button.addEventListener('click', handlePoemButton));
sceneCanvas.addEventListener('webglcontextrestored', handleContextRestored);
window.addEventListener('resize', resizeScene);
window.addEventListener('hashchange', handleHashChange);
document.addEventListener('visibilitychange', handleVisibilityChange);
reducedMotionQuery.addEventListener('change', handleReducedMotionChange);

init();
