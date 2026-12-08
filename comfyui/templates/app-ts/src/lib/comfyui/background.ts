// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
//
// Optional background treatment (design 7, step 6), off by default; the app switches it on in code
// per its AGENTS.md. Prompt-writing tasks never mention it.
//   - applyBackgroundTreatment: the skill's fixed greenscreen clause, added by code before queueing.
//   - removeGreenScreen: the ClearFrame engine (moved from the skill's clearframe.example.ts, same
//     algorithm and output). Needs `sharp`, loaded lazily so apps without ClearFrame don't install it.

import { ComfyError } from './errors';

export type BackgroundMode = 'none' | 'greenscreen';

/** Skill 11-game-assets-clearframe.md, "Greenscreen prompt treatment". Code-owned, never model-written. */
export const GREENSCREEN_CLAUSE =
  'Isolate the complete subject against a seamless solid matte dark-green chroma-key greenscreen. The background is flat, uniform, textureless, shadow-free, and evenly illuminated. Keep strong physical and lighting separation between the subject and the greenscreen. The dark-green background must not reflect, bounce, spill, bleed, rim-light, or cast any green tint onto the subject. No green contamination on skin, hair, fur, clothing, props, edges, glossy surfaces, metallic surfaces, glass, highlights, or shadows. Preserve clean neutral subject colors and a crisp silhouette suitable for chroma-key background removal.';

export function applyBackgroundTreatment(prompt: string, mode: BackgroundMode): string {
  if (mode === 'none') return prompt;
  if (mode !== 'greenscreen') throw new ComfyError('config', { detail: "background must be 'none' or 'greenscreen'." });
  return `${prompt.trim()} ${GREENSCREEN_CLAUSE}`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sharp = any;
const SHARP = 'sharp';

async function loadSharp(): Promise<Sharp> {
  try {
    const mod = await import(SHARP);
    return mod.default ?? mod;
  } catch {
    throw new ComfyError('config', { detail: 'Background removal needs the sharp package (npm i sharp).' });
  }
}

/** Fails with `config` when sharp is missing; the runner calls it before queueing a greenscreen job. */
export async function ensureBackgroundSupport(): Promise<void> {
  await loadSharp();
}

export class NoGreenScreenDetectedError extends Error {
  constructor(message = "No green screen detected") {
    super(message);
    this.name = "NoGreenScreenDetectedError";
  }
}

export interface KeyColor {
  r: number;
  g: number;
  b: number;
  /** mean green excess (g - max(r,b)) of the sampled key-color pixels */
  excess: number;
}

const BORDER_FRACTION = 0.05;
const MIN_EXCESS = 10;
const MIN_CANDIDATE_RATIO = 0.3;

/**
 * Samples a border band of the image and detects the dominant green-screen key color.
 * Operates on raw RGBA (or RGB) pixel data — no I/O, no sharp dependency.
 */
export function detectKeyColor(
  data: Uint8Array | Buffer,
  width: number,
  height: number,
  channels: number,
): KeyColor {
  const borderX = Math.max(1, Math.round(width * BORDER_FRACTION));
  const borderY = Math.max(1, Math.round(height * BORDER_FRACTION));

  let sampled = 0;
  let candidates = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumExcess = 0;

  const isBorder = (x: number, y: number) =>
    x < borderX || x >= width - borderX || y < borderY || y >= height - borderY;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isBorder(x, y)) continue;
      sampled++;

      const idx = (y * width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const excess = g - Math.max(r, b);
      if (g > r && g > b && excess > MIN_EXCESS) {
        candidates++;
        sumR += r;
        sumG += g;
        sumB += b;
        sumExcess += excess;
      }
    }
  }

  if (sampled === 0 || candidates / sampled < MIN_CANDIDATE_RATIO) {
    throw new NoGreenScreenDetectedError();
  }

  const meanR = sumR / candidates;
  const meanG = sumG / candidates;
  const meanB = sumB / candidates;
  return {
    r: meanR,
    g: meanG,
    b: meanB,
    excess: sumExcess / candidates,
  };
}

const LOW_THRESHOLD_FACTOR = 0.15;
const HIGH_THRESHOLD_FACTOR = 0.55;

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Per-pixel alpha via smoothstep on greenness excess relative to the key color's own excess.
 * 255 (opaque) below lowT, 0 (transparent) above highT, smooth ramp between.
 */
export function computeAlpha(
  r: number,
  g: number,
  b: number,
  key: KeyColor,
): number {
  const lowT = key.excess * LOW_THRESHOLD_FACTOR;
  const highT = key.excess * HIGH_THRESHOLD_FACTOR;
  const excess = g - Math.max(r, b);

  if (excess <= lowT) return 255;
  if (excess >= highT) return 0;

  const t = (excess - lowT) / (highT - lowT);
  return Math.round(255 * (1 - smoothstep(t)));
}

/**
 * Suppresses green spill by pulling the green channel toward max(r,b). The weight grows with the
 * pixel's own green excess and is full from computeAlpha's lowT upward. Never touches r/b, and
 * never boosts g.
 */
export function suppressSpill(
  r: number,
  g: number,
  b: number,
  key: KeyColor,
): { r: number; g: number; b: number } {
  const greenExcess = Math.max(0, g - Math.max(r, b));
  const spillWeight = Math.min(
    1,
    greenExcess / (key.excess * LOW_THRESHOLD_FACTOR),
  );

  return {
    r,
    g: g - spillWeight * greenExcess,
    b,
  };
}

/** below this opacity the unmix amplifies noise into pink specks, so it is not applied harder */
const MIN_UNMIX_ALPHA = 0.5;

/**
 * A partially transparent pixel is a mix of foreground and key color. Removes the key's share to
 * recover the foreground color. Fully opaque and fully transparent pixels are returned unchanged.
 */
export function decontaminate(
  r: number,
  g: number,
  b: number,
  alpha: number,
  key: KeyColor,
): { r: number; g: number; b: number } {
  if (alpha <= 0 || alpha >= 255) return { r, g, b };

  const a = Math.max(alpha / 255, MIN_UNMIX_ALPHA);
  const unmix = (observed: number, keyChannel: number) =>
    Math.min(255, Math.max(0, (observed - (1 - a) * keyChannel) / a));

  return { r: unmix(r, key.r), g: unmix(g, key.g), b: unmix(b, key.b) };
}

/** spill is only suppressed this close (in pixels) to a mostly transparent pixel */
const SPILL_REACH = 3;

/** Grows the set pixels of a 0/1 mask by `radius` in every direction (square neighbourhood). */
function dilate(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  // one horizontal and one vertical pass add up to the square
  const pass = (src: Uint8Array, dx: number, dy: number) => {
    const out = new Uint8Array(src.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!src[y * width + x]) continue;
        for (let k = -radius; k <= radius; k++) {
          const nx = x + k * dx;
          const ny = y + k * dy;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            out[ny * width + nx] = 1;
          }
        }
      }
    }
    return out;
  };

  return pass(pass(mask, 1, 0), 0, 1);
}

/**
 * Anti-aliases the matte edge: a radius-1 box blur of the alpha plane, applied only in a narrow
 * band around the boundary (pixels whose 3x3 neighbourhood holds both a mostly transparent and a
 * mostly opaque pixel, grown by 1). Everything outside the band is returned unchanged.
 */
export function featherAlpha(
  alpha: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const nearLow = dilate(
    alpha.map((a) => (a < 128 ? 1 : 0)),
    width,
    height,
    1,
  );
  const nearHigh = dilate(
    alpha.map((a) => (a >= 128 ? 1 : 0)),
    width,
    height,
    1,
  );
  const band = dilate(
    nearLow.map((low, i) => low & nearHigh[i]),
    width,
    height,
    1,
  );

  // reads come from `alpha`, writes go to the copy, so the blur never feeds back on itself
  const out = alpha.slice();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!band[y * width + x]) continue;

      let sum = 0;
      let count = 0;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          sum += alpha[ny * width + nx];
          count++;
        }
      }
      out[y * width + x] = Math.round(sum / count);
    }
  }
  return out;
}

/**
 * Full pipeline: decode an input image buffer, auto-detect the green-screen key color,
 * apply per-pixel alpha, an edge-limited feather, edge decontamination and spill suppression, and re-encode as a transparent PNG with the
 * exact same dimensions as the input. Never resizes/crops.
 */
export async function removeGreenScreen(input: Uint8Array): Promise<Buffer> {
  const sharp = await loadSharp();
  const { data, info } = await sharp(Buffer.from(input))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const key = detectKeyColor(data, width, height, channels);

  const pixels = width * height;
  const keyed = new Uint8Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const idx = i * channels;
    keyed[i] = computeAlpha(data[idx], data[idx + 1], data[idx + 2], key);
  }

  const alpha = featherAlpha(keyed, width, height);

  const nearOutline = dilate(
    alpha.map((a) => (a < 128 ? 1 : 0)),
    width,
    height,
    SPILL_REACH,
  );

  const output = Buffer.from(data);
  for (let i = 0; i < pixels; i++) {
    const idx = i * channels;
    let color = decontaminate(
      data[idx],
      data[idx + 1],
      data[idx + 2],
      // A partial keyed alpha describes the pixel's own color mix; feathering does not change
      // that mix. Keyed-out pixels that the feather made visible only have the new alpha.
      keyed[i] === 0 ? alpha[i] : keyed[i],
      key,
    );
    if (nearOutline[i]) {
      color = suppressSpill(color.r, color.g, color.b, key);
    }

    output[idx] = Math.round(color.r);
    output[idx + 1] = Math.round(color.g);
    output[idx + 2] = Math.round(color.b);
    output[idx + 3] = alpha[i];
  }

  return sharp(output, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}
