import * as THREE from 'three';

// Effect meshes (light beams, dust, sparkles) live on this layer. The normal pass skips it,
// so effects never get ink outlines.
export const FX_LAYER = 1;

// Settings for devices that can't keep up, tried in order. Antialiasing goes first: it is the
// most expensive step on a weak GPU, and the ink lines hide most of the difference. After that
// the picture is drawn smaller and scaled up.
export const QUALITY_LEVELS = [
  { scale: 1, antialias: true },
  { scale: 1, antialias: false },
  { scale: 0.8, antialias: false },
  { scale: 0.65, antialias: false },
];

const COLOR_SAMPLES = 4;
// Rehearsals fill only a corner this many pixels wide: the driver builds its shaders all the same
const REHEARSAL_SIZE = 16;
const LINE_WIDTH = 1;
const INK_COLOR = new THREE.Color('#3b2418');
const INK_STRENGTH = 0.85;
const PAPER_COLOR = new THREE.Color('#fbf4e4');
const ACCENT_COLOR = '#b3122e';

// The glow is worked out on a picture this many times smaller, then blurred twice: once
// tightly and once widely
const GLOW_SHRINK = 4;
const GLOW_BLUR_STEPS = [1, 2.6];

/**************************************************************
Shaders
***************************************************************/
const vertexShader = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  #include <packing>

  uniform sampler2D tColor;
  uniform sampler2D tNormal;
  uniform sampler2D tDepth;
  uniform sampler2D tGlow;
  uniform vec2 resolution;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform float lineWidth;
  uniform vec3 inkColor;
  uniform float inkStrength;
  uniform float creaseInk;
  uniform float time;
  uniform float grainAmount;
  uniform float vignetteAmount;
  uniform vec3 paperColor;
  uniform vec3 accentColor;
  uniform float impact;
  uniform vec3 impactPaperColor;
  uniform vec3 impactInkColor;
  uniform float speedLines;
  uniform vec2 speedCenter;
  uniform float glow;
  uniform float fade;

  varying vec2 vUv;

  // 1 / distance changes linearly across a flat surface in screen space, so its
  // Laplacian stays near zero on planes and spikes only where geometry steps
  float readInverseDistance(vec2 uv) {
    float viewZ = perspectiveDepthToViewZ(texture2D(tDepth, uv).x, cameraNear, cameraFar);
    return 1.0 / -viewZ;
  }

  vec3 readNormal(vec2 uv) {
    return texture2D(tNormal, uv).xyz * 2.0 - 1.0;
  }

  float hash(vec2 point) {
    point = fract(point * vec2(123.34, 456.21));
    point += dot(point, point + 45.32);
    return fract(point.x * point.y);
  }

  // Ink lines from depth steps (silhouettes) and normal changes (creases)
  float findInk() {
    vec2 texel = lineWidth / resolution;
    vec2 offsetX = vec2(texel.x, 0.0);
    vec2 offsetY = vec2(0.0, texel.y);

    float centerDepth = readInverseDistance(vUv);
    float depthLaplacian = readInverseDistance(vUv + offsetX) + readInverseDistance(vUv - offsetX)
      + readInverseDistance(vUv + offsetY) + readInverseDistance(vUv - offsetY) - 4.0 * centerDepth;
    float depthEdge = smoothstep(0.004, 0.012, abs(depthLaplacian) / centerDepth);

    vec3 centerNormal = readNormal(vUv);
    float normalDelta = distance(readNormal(vUv + offsetX), centerNormal)
      + distance(readNormal(vUv - offsetX), centerNormal)
      + distance(readNormal(vUv + offsetY), centerNormal)
      + distance(readNormal(vUv - offsetY), centerNormal);
    float normalEdge = smoothstep(0.6, 1.0, normalDelta) * creaseInk;

    return max(depthEdge, normalEdge) * inkStrength;
  }

  void main() {
    vec4 picture = texture2D(tColor, vUv);
    vec3 color = picture.rgb;

    // Flat drawings carry their own lines (inkStrength 0), so the ten lookups are skipped.
    // Painted effects write a low alpha to keep the ink off themselves (see paint.js).
    float ink = 0.0;
    if (inkStrength > 0.0) {
      ink = findInk() * clamp(picture.a, 0.0, 1.0);
    }
    color = mix(color, inkColor, ink);

    // Bright areas bleed softly into their surroundings, like a diffusion filter on the lens.
    // Blending by "screen" keeps detail in the highlights, where adding would burn them out.
    if (glow > 0.0) {
      vec3 light = clamp(texture2D(tGlow, vUv).rgb * glow, 0.0, 1.0);
      color = 1.0 - (1.0 - clamp(color, 0.0, 1.0)) * (1.0 - light);
    }

    // Impact frame: for an instant the picture collapses to paper and ink, lines in crimson
    if (impact > 0.5) {
      float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(luminance > 0.3 ? impactPaperColor : impactInkColor, accentColor, ink);
    }

    // Speed lines radiate from the action and are redrawn 12 times a second
    if (speedLines > 0.0) {
      vec2 fromCenter = (vUv - speedCenter) * vec2(resolution.x / resolution.y, 1.0);
      float lane = floor((atan(fromCenter.y, fromCenter.x) / 6.28318 + 0.5) * 520.0);
      float isLine = step(0.86, hash(vec2(lane, floor(time * 12.0))));
      float reach = smoothstep(0.1, 0.5, length(fromCenter));
      color = mix(color, paperColor, isLine * reach * speedLines * 0.8);
    }

    vec2 centered = (vUv - 0.5) * vec2(resolution.x / resolution.y, 1.0);
    color *= 1.0 - vignetteAmount * smoothstep(0.35, 1.0, length(centered));

    // A slow fade through paper joins one poem to the next
    color = mix(color, paperColor, fade);

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>

    // Grain is re-rolled 12 times a second, in step with animation on twos
    float grain = hash(gl_FragCoord.xy + floor(time * 12.0) * 17.0) - 0.5;
    gl_FragColor.rgb += grain * grainAmount;
  }
`;

// Shrinks the picture and keeps only what is bright enough to glow
const glowPickShader = /* glsl */ `
  uniform sampler2D tColor;
  uniform vec2 texel;
  varying vec2 vUv;

  void main() {
    vec3 color = 0.25 * (
      texture2D(tColor, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tColor, vUv + texel * vec2(1.0, -1.0)).rgb
      + texture2D(tColor, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tColor, vUv + texel * vec2(1.0, 1.0)).rgb
    );
    float brightness = max(color.r, max(color.g, color.b));
    gl_FragColor = vec4(min(color, 2.0) * smoothstep(0.55, 1.0, brightness), 1.0);
  }
`;

// One direction of a Gaussian blur: nine samples for the price of five lookups
const glowBlurShader = /* glsl */ `
  uniform sampler2D tColor;
  uniform vec2 texel;
  varying vec2 vUv;

  void main() {
    vec3 color = texture2D(tColor, vUv).rgb * 0.227027;
    color += (texture2D(tColor, vUv + texel * 1.384615).rgb + texture2D(tColor, vUv - texel * 1.384615).rgb) * 0.316216;
    color += (texture2D(tColor, vUv + texel * 3.230769).rgb + texture2D(tColor, vUv - texel * 3.230769).rgb) * 0.070270;
    gl_FragColor = vec4(color, 1.0);
  }
`;

/**************************************************************
Helpers
***************************************************************/
// The colour pass never reads its depth back, and copying it out is slow on weak GPUs
function createColorTarget(samples) {
  return new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples,
    resolveDepthBuffer: false,
  });
}

function createScreenMaterial(fragment, uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: fragment,
    depthTest: false,
    depthWrite: false,
  });
}

/**************************************************************
Post pass
***************************************************************/
export function createPostPass(renderer, mainCamera) {
  // Flat drawings always use the antialiased target: they have no ink lines to hide rough
  // edges, and they are cheap to draw
  const smoothTarget = createColorTarget(COLOR_SAMPLES);
  const fastTarget = createColorTarget(0);
  const normalTarget = new THREE.WebGLRenderTarget(1, 1, {
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  const glowTargets = [0, 1].map(
    () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false })
  );
  const normalMaterial = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
  let isAntialiased = true;

  const uniforms = {
    tColor: { value: null },
    tNormal: { value: null },
    tDepth: { value: null },
    tGlow: { value: glowTargets[0].texture },
    resolution: { value: new THREE.Vector2(1, 1) },
    cameraNear: { value: mainCamera.near },
    cameraFar: { value: mainCamera.far },
    lineWidth: { value: LINE_WIDTH },
    inkColor: { value: INK_COLOR.clone() },
    inkStrength: { value: INK_STRENGTH },
    creaseInk: { value: 1 },
    time: { value: 0 },
    grainAmount: { value: 0.035 },
    vignetteAmount: { value: 0.22 },
    paperColor: { value: PAPER_COLOR.clone() },
    accentColor: { value: new THREE.Color(ACCENT_COLOR) },
    impact: { value: 0 },
    impactPaperColor: { value: PAPER_COLOR.clone() },
    impactInkColor: { value: INK_COLOR.clone() },
    speedLines: { value: 0 },
    speedCenter: { value: new THREE.Vector2(0.5, 0.5) },
    glow: { value: 0 },
    fade: { value: 0 },
  };

  const compositeMaterial = createScreenMaterial(fragmentShader, uniforms);
  const glowPickMaterial = createScreenMaterial(glowPickShader, {
    tColor: { value: null },
    texel: { value: new THREE.Vector2() },
  });
  const glowBlurMaterial = createScreenMaterial(glowBlurShader, {
    tColor: { value: null },
    texel: { value: new THREE.Vector2() },
  });

  const screenQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compositeMaterial);
  screenQuad.frustumCulled = false;
  const screenScene = new THREE.Scene();
  screenScene.add(screenQuad);
  const screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // The shadow map is redrawn only when something that casts a shadow has moved, which each
  // scene reports as its shadowState. A lost GPU context takes the maps with it.
  renderer.shadowMap.autoUpdate = false;
  const drawnShadows = new Map();
  renderer.domElement.addEventListener('webglcontextrestored', () => drawnShadows.clear());
  mainCamera.layers.enable(FX_LAYER);

  function drawToScreenQuad(material, target) {
    screenQuad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(screenScene, screenCamera);
  }

  function setSize(width, height, pixelRatio, { antialias }) {
    isAntialiased = antialias;
    [smoothTarget, fastTarget, normalTarget].forEach((target) => target.setSize(width, height));
    glowTargets.forEach((target) => target.setSize(Math.ceil(width / GLOW_SHRINK), Math.ceil(height / GLOW_SHRINK)));
    uniforms.resolution.value.set(width, height);
    uniforms.lineWidth.value = LINE_WIDTH * pixelRatio;
  }

  // Starts building a scene's shaders ahead of time; many drivers do it in the background. The
  // colour target has to be set, because drawing to the screen needs different shaders.
  function prepare(scene) {
    renderer.setRenderTarget(smoothTarget);
    renderer.compile(scene, mainCamera);
    renderer.setRenderTarget(null);
  }

  function drawGlow(colorTarget) {
    const [first, second] = glowTargets;
    glowPickMaterial.uniforms.tColor.value = colorTarget.texture;
    glowPickMaterial.uniforms.texel.value.set(1 / colorTarget.width, 1 / colorTarget.height);
    drawToScreenQuad(glowPickMaterial, first);

    GLOW_BLUR_STEPS.forEach((step) => {
      glowBlurMaterial.uniforms.tColor.value = first.texture;
      glowBlurMaterial.uniforms.texel.value.set(step / first.width, 0);
      drawToScreenQuad(glowBlurMaterial, second);
      glowBlurMaterial.uniforms.tColor.value = second.texture;
      glowBlurMaterial.uniforms.texel.value.set(0, step / first.height);
      drawToScreenQuad(glowBlurMaterial, first);
    });
  }

  // view says what to draw: a scene and its camera, and whether it gets ink lines (insert art
  // carries its own, so the normal pass is skipped). creases: false inks silhouettes only. A world
  // can also bring its own ink colour, its own pair of colours for the impact frame, and its
  // shadowState if it has shadows.
  function render(time, view) {
    const { scene, camera, ink, creases = true, shadowState, inkColor = INK_COLOR } = view;
    const { impactColors = { paper: PAPER_COLOR, ink: INK_COLOR } } = view;
    const colorTarget = ink && !isAntialiased ? fastTarget : smoothTarget;
    renderer.shadowMap.needsUpdate = drawnShadows.get(scene) !== shadowState;
    drawnShadows.set(scene, shadowState);
    renderer.setRenderTarget(colorTarget);
    renderer.render(scene, camera);

    if (ink) {
      camera.layers.disable(FX_LAYER);
      scene.overrideMaterial = normalMaterial;
      renderer.setRenderTarget(normalTarget);
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      camera.layers.enable(FX_LAYER);
      uniforms.cameraNear.value = camera.near;
      uniforms.cameraFar.value = camera.far;
    }
    if (uniforms.glow.value > 0) {
      drawGlow(colorTarget);
    }

    uniforms.tColor.value = colorTarget.texture;
    // A flat drawing must leave the depth texture alone. three.js gives it a new size only when it
    // next draws to its target; used before that, it would stay at its old size, and the ink
    // lines would be gone for good.
    uniforms.tNormal.value = ink ? normalTarget.texture : null;
    uniforms.tDepth.value = ink ? normalTarget.depthTexture : null;
    uniforms.inkStrength.value = ink ? INK_STRENGTH : 0;
    uniforms.creaseInk.value = creases ? 1 : 0;
    uniforms.inkColor.value.copy(inkColor);
    uniforms.impactPaperColor.value.copy(impactColors.paper);
    uniforms.impactInkColor.value.copy(impactColors.ink);
    uniforms.time.value = time;
    drawToScreenQuad(compositeMaterial, null);
  }

  // Draws a view with everything in it, hidden objects too, so nothing is left to build later.
  // Their shadows are now in the shadow map as well, so the next frame has to redraw it.
  function rehearse(time, view) {
    const targets = [smoothTarget, fastTarget, normalTarget, ...glowTargets];
    targets.forEach(({ viewport }) => viewport.set(0, 0, REHEARSAL_SIZE, REHEARSAL_SIZE));
    const hiddenObjects = [];
    view.scene.traverse((object) => {
      if (object.visible) return;
      hiddenObjects.push(object);
      object.visible = true;
    });
    render(time, view);
    hiddenObjects.forEach((object) => {
      object.visible = false;
    });
    drawnShadows.delete(view.scene);
    targets.forEach(({ viewport, width, height }) => viewport.set(0, 0, width, height));
  }

  return { uniforms, setSize, prepare, rehearse, render };
}
