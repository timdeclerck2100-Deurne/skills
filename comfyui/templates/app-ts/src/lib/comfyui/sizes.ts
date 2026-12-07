// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
// Approved aspect ratios (skill 06-aspect-ratios.md): near one megapixel, divisible by 16.

import { configError } from './errors';

export const ASPECT_RATIOS = {
  '1:1': { width: 1008, height: 1008 },
  '2:3': { width: 832, height: 1248 },
  '3:2': { width: 1248, height: 832 },
  '3:4': { width: 864, height: 1152 },
  '4:3': { width: 1152, height: 864 },
  '9:16': { width: 752, height: 1328 },
  '16:9': { width: 1328, height: 752 },
} as const;

export type AspectRatio = keyof typeof ASPECT_RATIOS;

export function sizeFor(ratio: string): { width: number; height: number } {
  if (!Object.hasOwn(ASPECT_RATIOS, ratio)) {
    throw configError(`Unsupported aspect ratio; use one of ${Object.keys(ASPECT_RATIOS).join(', ')}.`);
  }
  return { ...ASPECT_RATIOS[ratio as AspectRatio] };
}
