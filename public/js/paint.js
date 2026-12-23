import * as THREE from 'three';

// Tools for poem No. 77's painted look: tiling noise for ragged brush edges, rock painted in
// flat tones, and paint that sits over the scene without ink lines.

const NOISE_SIZE = 512;
// Bumps across one tile: broad in the red channel, fine in the green
const NOISE_CELLS = [16, 32];

/**************************************************************
Helpers
***************************************************************/
export function toUniform(color) {
  return { value: new THREE.Color(color) };
}

/**************************************************************
Blending
***************************************************************/
// For foam, mist and trees. It lowers the picture's alpha wherever the paint lands, and the
// post pass reads that as "no ink lines here", so the outline of a rock never shows through the
// foam in front of it. Meshes that use it belong on FX_LAYER.
export const PAINTED_BLENDING = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
};

/**************************************************************
Noise
***************************************************************/
// Smooth noise that tiles. One texture lookup replaces the dozen sines a shader would spend
// working it out, which matters on small GPUs.
export function createNoiseTexture(random) {
  const lattices = NOISE_CELLS.map((cells) => Float32Array.from({ length: cells * cells }, () => random()));
  const data = new Uint16Array(NOISE_SIZE * NOISE_SIZE * NOISE_CELLS.length);

  const readLattice = (channel, u, v) => {
    const cells = NOISE_CELLS[channel];
    const lattice = lattices[channel];
    const column = Math.floor(u * cells);
    const row = Math.floor(v * cells);
    const x = u * cells - column;
    const y = v * cells - row;
    const smoothX = x * x * (3 - 2 * x);
    const smoothY = y * y * (3 - 2 * y);
    const nextColumn = (column + 1) % cells;
    const nextRow = ((row + 1) % cells) * cells;
    const top = THREE.MathUtils.lerp(lattice[row * cells + column], lattice[row * cells + nextColumn], smoothX);
    const bottom = THREE.MathUtils.lerp(lattice[nextRow + column], lattice[nextRow + nextColumn], smoothX);
    return THREE.MathUtils.lerp(top, bottom, smoothY);
  };

  for (let index = 0; index < data.length; index += 1) {
    const channel = index % NOISE_CELLS.length;
    const pixel = (index - channel) / NOISE_CELLS.length;
    const u = (pixel % NOISE_SIZE) / NOISE_SIZE;
    const v = Math.floor(pixel / NOISE_SIZE) / NOISE_SIZE;
    data[index] = THREE.DataUtils.toHalfFloat(readLattice(channel, u, v));
  }

  // Half floats, because eight bits would show as steps along the painted edges
  const texture = new THREE.DataTexture(data, NOISE_SIZE, NOISE_SIZE, THREE.RGFormat, THREE.HalfFloatType);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/**************************************************************
Rock
***************************************************************/
// Three flat tones of stone with ragged edges, moss wherever it faces the sky, a dark wet band
// at the waterline, and haze with distance. Works for single and instanced meshes.
export function createRockMaterial({ noise, sunDirection, colors }) {
  return new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: noise },
      sunDirection: { value: sunDirection },
      rockDark: toUniform(colors.rockDark),
      rockMid: toUniform(colors.rockMid),
      rockLit: toUniform(colors.rockLit),
      mossDark: toUniform(colors.mossDark),
      mossMid: toUniform(colors.mossMid),
      mossLit: toUniform(colors.mossLit),
      wetColor: toUniform(colors.wet),
      hazeColor: toUniform(colors.haze),
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPosition;

      void main() {
        vec4 placed = vec4(position, 1.0);
        vec3 facing = normal;
        #ifdef USE_INSTANCING
          mat3 turn = mat3(instanceMatrix);
          placed = instanceMatrix * placed;
          // Dividing by the squared scale keeps normals right on stretched rocks
          facing = turn * (facing / vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2])));
        #endif
        vec4 worldPosition = modelMatrix * placed;
        vWorldPosition = worldPosition.xyz;
        vWorldNormal = mat3(modelMatrix) * facing;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform vec3 sunDirection;
      uniform vec3 rockDark;
      uniform vec3 rockMid;
      uniform vec3 rockLit;
      uniform vec3 mossDark;
      uniform vec3 mossMid;
      uniform vec3 mossLit;
      uniform vec3 wetColor;
      uniform vec3 hazeColor;

      varying vec3 vWorldNormal;
      varying vec3 vWorldPosition;

      void main() {
        vec3 facing = normalize(vWorldNormal);
        vec2 fromAbove = texture2D(tNoise, vWorldPosition.xz * 0.021).rg;
        vec2 fromSide = texture2D(tNoise, vec2(vWorldPosition.x + vWorldPosition.z, vWorldPosition.y * 1.6) * 0.017).rg;
        float grain = mix(fromSide.g, fromAbove.g, abs(facing.y)) - 0.5;

        float light = dot(facing, sunDirection) * 0.5 + 0.5 + grain * 0.3;
        vec3 color = light < 0.42 ? rockDark : (light < 0.68 ? rockMid : rockLit);
        float moss = facing.y + (fromAbove.r - 0.5) * 0.6 + grain * 0.4;
        if (moss > 0.64) {
          color = light < 0.62 ? mossDark : (light < 0.9 ? mossMid : mossLit);
        }
        // Cracks drawn down the steep faces: the contour lines of noise stretched upright
        float grainLine = texture2D(tNoise, vec2((vWorldPosition.x + vWorldPosition.z) * 0.012, vWorldPosition.y * 0.0022)).r - 0.5;
        float crack = 1.0 - smoothstep(0.6, 1.5, abs(grainLine) / max(fwidth(grainLine), 0.0004));
        color = mix(color, rockDark * 0.45, crack * (1.0 - smoothstep(0.35, 0.6, abs(facing.y))) * 0.8);
        if (vWorldPosition.y + grain * 3.0 < 1.4) {
          color = mix(color, wetColor, 0.7);
        }

        float haze = smoothstep(140.0, 520.0, distance(cameraPosition, vWorldPosition)) * 0.65;
        gl_FragColor = vec4(mix(color, hazeColor, haze), 1.0);
      }
    `,
  });
}
