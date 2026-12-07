// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
// One builder per atomic task type (skill task-routing.json). No universal builder.

import { buildCombineThreeImages, buildCombineTwoImages, buildEditOneImage } from './edit';
import { buildImageToVideo } from './image-to-video';
import { buildMusic } from './music';
import { buildTextToImage } from './text-to-image';

export * from './template';
export * from './text-to-image';
export * from './edit';
export * from './image-to-video';
export * from './music';

export const COMFY_TASKS = [
  'TEXT_TO_IMAGE',
  'EDIT_ONE_IMAGE',
  'COMBINE_TWO_IMAGES',
  'COMBINE_THREE_IMAGES',
  'LTX23_IMAGE_TO_VIDEO',
  'MUSIC_GENERATION',
] as const;
export type ComfyTask = (typeof COMFY_TASKS)[number];

/** The builder of each task, and how many uploaded images it takes. */
export const TASK_BUILDERS = {
  TEXT_TO_IMAGE: { build: buildTextToImage, images: 0 },
  EDIT_ONE_IMAGE: { build: buildEditOneImage, images: 1 },
  COMBINE_TWO_IMAGES: { build: buildCombineTwoImages, images: 2 },
  COMBINE_THREE_IMAGES: { build: buildCombineThreeImages, images: 3 },
  LTX23_IMAGE_TO_VIDEO: { build: buildImageToVideo, images: 1 },
  MUSIC_GENERATION: { build: buildMusic, images: 0 },
} as const;
