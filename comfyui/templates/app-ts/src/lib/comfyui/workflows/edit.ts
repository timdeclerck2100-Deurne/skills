// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
// EDIT_ONE_IMAGE, COMBINE_TWO_IMAGES, COMBINE_THREE_IMAGES: one builder each, fixed image counts.
// `images` are the names ComfyUI returned from the upload, in role order (image 1, image 2, image 3).

import { configError } from '../errors';
import { setOptionalLora } from '../lora';
import { sizeFor } from '../sizes';
import {
  applyPrefix,
  checkBool,
  checkImageNames,
  checkSeed,
  checkText,
  dateParts,
  expectNode,
  imageSelector,
  materialize,
  type BuiltWorkflow,
} from './template';

interface EditInputBase {
  prompt: string;
  aspectRatio: string;
  seed?: number;
  useLora?: boolean;
  prefix?: string;
  now?: Date;
}
export interface EditOneImageInput extends EditInputBase { images: [string] }
export interface CombineTwoImagesInput extends EditInputBase { images: [string, string] }
export interface CombineThreeImagesInput extends EditInputBase { images: [string, string, string] }

const LAYOUTS = {
  1: { file: 'flux-image-edit.json', prompt: '5', sampler: '9', latent: '18', save: '11', lora: '16', images: ['4'] },
  2: { file: 'flux-2-image-edit.json', prompt: '107', sampler: '127', latent: '130', save: '94', lora: '126', images: ['76', '81'] },
  3: { file: 'flux-3-image-edit.json', prompt: '107', sampler: '127', latent: '130', save: '94', lora: '126', images: ['76', '81', '136'] },
} as const;

function buildEdit(count: 1 | 2 | 3, input: EditInputBase & { images: unknown }): BuiltWorkflow {
  if (!input || typeof input !== 'object') throw configError('Missing image-edit input.');
  const l = LAYOUTS[count];
  const images = checkImageNames(input.images, count);
  const prompt = checkText('prompt', input.prompt);
  const { width, height } = sizeFor(input.aspectRatio);
  const seed = checkSeed(input.seed);
  const useLora = checkBool('useLora', input.useLora, true);
  const { date, time } = dateParts(input.now);
  const graph = materialize(l.file, [
    { placeholder: '<PROMPT>', count: 1, value: prompt, kind: 'str' },
    { placeholder: '<WIDTH>', count: 1, value: width, kind: 'str' },
    { placeholder: '<HEIGHT>', count: 1, value: height, kind: 'str' },
    { placeholder: '<SEED>', count: 1, value: seed, kind: 'str' },
    { placeholder: '<DATE>', count: 1, value: date, kind: 'str' },
    { placeholder: '<TIME>', count: 1, value: time, kind: 'str' },
    ...images.map((name, i) => ({ placeholder: `<COMFYUI_INPUT_IMAGE_${i + 1}>`, count: 1, value: name, kind: 'str' as const })),
  ]);
  // Quoted numeric placeholders become real numbers, exactly as the runners set them.
  expectNode(graph, l.file, l.prompt, 'CLIPTextEncode');
  expectNode(graph, l.file, l.sampler, 'KSampler').inputs.seed = seed;
  Object.assign(expectNode(graph, l.file, l.latent, 'EmptyFlux2LatentImage').inputs, { width, height });
  l.images.forEach((id) => expectNode(graph, l.file, id, 'LoadImage'));
  applyPrefix(expectNode(graph, l.file, l.save, 'SaveImage'), input.prefix);
  setOptionalLora(graph, l.lora, useLora);
  return { graph, outputSelector: imageSelector(), expectedKind: 'image', workflow: l.file, loraNode: l.lora };
}

export const buildEditOneImage = (input: EditOneImageInput) => buildEdit(1, input);
export const buildCombineTwoImages = (input: CombineTwoImagesInput) => buildEdit(2, input);
export const buildCombineThreeImages = (input: CombineThreeImagesInput) => buildEdit(3, input);
