// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
// LTX23_IMAGE_TO_VIDEO: one uploaded image, 24 fps, 0 < duration ≤ 15 s, 1280×720.
// use_lora toggles only node 184 ("Optional LoRAs"); node 132 (distilled LoRA) always stays on.

import { configError } from '../errors';
import { setOptionalLora } from '../lora';
import { applyPrefix, checkBool, checkImageNames, checkSeed, checkText, dateParts, expectNode, materialize, type BuiltWorkflow } from './template';

export const LTX_MODELS = ['10Eros_v1-Q4_K_M.gguf', 'ltx-2.3-22b-dev-Q4_K_M.gguf'] as const;
export type LtxModel = (typeof LTX_MODELS)[number];
export const DEFAULT_LTX_MODEL: LtxModel = LTX_MODELS[0];

/** The skill's fixed typical negative prompt. Code-owned: never written by a model. */
export const DEFAULT_LTX_NEGATIVE =
  'flicker, jitter, warped anatomy, duplicate limbs, identity drift, changing clothes, object duplication, sudden camera jump';

export const LTX_FPS = 24;
export const LTX_MAX_SECONDS = 15;
export const LTX_SIZE = { width: 1280, height: 720 } as const;

export interface ImageToVideoInput {
  prompt: string;
  /** App-fixed text; default DEFAULT_LTX_NEGATIVE. */
  negativePrompt?: string;
  durationSeconds: number;
  model?: LtxModel;
  seed?: number;
  useLora?: boolean;
  /** Uploaded image name. */
  image: string;
  prefix?: string;
  now?: Date;
}

const FILE = 'LTX23_Image2video.json';

/** Frames = round(duration × 24), half up, at least 1. */
export function framesFor(durationSeconds: number): number {
  return Math.max(1, Math.floor(durationSeconds * LTX_FPS + 0.5));
}

export function buildImageToVideo(input: ImageToVideoInput): BuiltWorkflow {
  if (!input || typeof input !== 'object') throw configError('Missing image-to-video input.');
  const prompt = checkText('prompt', input.prompt);
  const negative = checkText('negativePrompt', input.negativePrompt ?? DEFAULT_LTX_NEGATIVE, { allowEmpty: true });
  const d = input.durationSeconds;
  if (typeof d !== 'number' || !Number.isFinite(d) || d <= 0 || d > LTX_MAX_SECONDS) {
    throw configError(`durationSeconds must be greater than 0 and at most ${LTX_MAX_SECONDS}.`);
  }
  const model = input.model ?? DEFAULT_LTX_MODEL;
  if (!(LTX_MODELS as readonly string[]).includes(model)) throw configError(`Unsupported LTX-2.3 model; use one of ${LTX_MODELS.join(', ')}.`);
  const [image] = checkImageNames([input.image], 1);
  const seed = checkSeed(input.seed);
  const useLora = checkBool('useLora', input.useLora, true);
  const { date, time } = dateParts(input.now);
  const graph = materialize(FILE, [
    { placeholder: '<Enter positive prompt>', count: 1, value: prompt, kind: 'str' },
    { placeholder: '<enter negative prompt>', count: 1, value: negative, kind: 'str' },
    { placeholder: '<Enter width>', count: 1, value: LTX_SIZE.width, kind: 'raw' },
    { placeholder: '<enter height>', count: 1, value: LTX_SIZE.height, kind: 'raw' },
    { placeholder: '<total frames calculated runtime in seconds multiplied by 24 frames per second>', count: 1, value: framesFor(d), kind: 'raw' },
    { placeholder: '<enter seed>', count: 2, value: seed, kind: 'raw' },
    { placeholder: '<Enter LTX-2.3 model filename>', count: 1, value: model, kind: 'str' },
    { placeholder: '< enter current date format YYYY-MM-DD>', count: 1, value: date, kind: 'str' },
    { placeholder: '<enter time in hours and minutes>', count: 1, value: time, kind: 'str' },
    {
      placeholder: '<location of imput image 1 after uploading it to comfyui. location will be in response from comfyui>',
      count: 1,
      value: image,
      kind: 'str',
    },
  ]);
  expectNode(graph, FILE, '121', 'CLIPTextEncode');
  expectNode(graph, FILE, '110', 'CLIPTextEncode');
  expectNode(graph, FILE, '111', 'EmptyImage');
  expectNode(graph, FILE, '112', 'PrimitiveInt');
  expectNode(graph, FILE, '114', 'RandomNoise');
  expectNode(graph, FILE, '115', 'RandomNoise');
  expectNode(graph, FILE, '187', 'UnetLoaderGGUF');
  expectNode(graph, FILE, '191', 'LoadImage');
  expectNode(graph, FILE, '132', 'LoraLoaderModelOnly');
  applyPrefix(expectNode(graph, FILE, '75', 'SaveVideo'), input.prefix);
  setOptionalLora(graph, '184', useLora);
  return {
    graph,
    outputSelector: { kind: 'video', nodes: ['75'], classTypes: [], extensions: ['.mp4'], type: 'output' },
    expectedKind: 'video',
    workflow: FILE,
    loraNode: '184',
  };
}
