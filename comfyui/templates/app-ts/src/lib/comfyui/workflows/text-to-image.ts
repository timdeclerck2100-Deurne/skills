// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
// TEXT_TO_IMAGE only: flux.json or krea2.json. Never takes source images.

import { configError } from '../errors';
import { setOptionalLora } from '../lora';
import { sizeFor } from '../sizes';
import { applyPrefix, checkBool, checkSeed, checkText, dateParts, expectNode, imageSelector, materialize, type BuiltWorkflow } from './template';

export type ImageModel = 'flux' | 'krea2';

export interface TextToImageInput {
  model: ImageModel;
  prompt: string;
  aspectRatio: string;
  /** Default: random. */
  seed?: number;
  /** Bundled optional LoRA; default true. */
  useLora?: boolean;
  /** filename_prefix; default the workflow's own `<root>/<date>/<time>`. */
  prefix?: string;
  /** Date and time for the default prefix; default now. */
  now?: Date;
}

const MODELS = {
  flux: { file: 'flux.json', prompt: '95', sampler: '106', latent: '97', latentClass: 'EmptyFlux2LatentImage', save: '105', lora: '103' },
  krea2: { file: 'krea2.json', prompt: '4', sampler: '6', latent: '7', latentClass: 'EmptyLatentImage', save: '11', lora: '3' },
} as const;

export function buildTextToImage(input: TextToImageInput): BuiltWorkflow {
  if (!input || typeof input !== 'object') throw configError('Missing text-to-image input.');
  if ('images' in input) throw configError('TEXT_TO_IMAGE takes no source images.');
  if (!Object.hasOwn(MODELS, input.model)) throw configError("model must be 'flux' or 'krea2'.");
  const m = MODELS[input.model];
  const prompt = checkText('prompt', input.prompt);
  const { width, height } = sizeFor(input.aspectRatio);
  const seed = checkSeed(input.seed);
  const useLora = checkBool('useLora', input.useLora, true);
  const { date, time } = dateParts(input.now);
  const graph = materialize(m.file, [
    { placeholder: '<Enter text prompt>', count: 1, value: prompt, kind: 'str' },
    { placeholder: '<Enter width>', count: 1, value: width, kind: 'raw' },
    { placeholder: '<enter height>', count: 1, value: height, kind: 'raw' },
    { placeholder: '<enter seed>', count: 1, value: seed, kind: 'raw' },
    { placeholder: '< enter current date format YYYY-MM-DD>', count: 1, value: date, kind: 'str' },
    { placeholder: '<enter time in hours and minutes>', count: 1, value: time, kind: 'str' },
  ]);
  expectNode(graph, m.file, m.prompt, 'CLIPTextEncode');
  expectNode(graph, m.file, m.sampler, 'KSampler');
  expectNode(graph, m.file, m.latent, m.latentClass);
  applyPrefix(expectNode(graph, m.file, m.save, 'SaveImage'), input.prefix);
  setOptionalLora(graph, m.lora, useLora);
  return { graph, outputSelector: imageSelector(), expectedKind: 'image', workflow: m.file, loraNode: m.lora };
}
