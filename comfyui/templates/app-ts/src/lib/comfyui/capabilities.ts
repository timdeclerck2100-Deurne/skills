// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
//
// checkCapabilities reads /object_info and lists plain problems (empty = OK): node classes the
// workflow uses that the server lacks, and model files missing from the loaders' option lists.
// Both lists come from the workflow JSON itself (built with placeholder inputs), never a hand-kept list.

import type { ComfyConfig } from './config';
import { getObjectInfo, type CallOptions } from './client';
import { configError } from './errors';
import { DEFAULT_LTX_MODEL, TASK_BUILDERS, type ComfyGraph, type ComfyTask, type ImageModel, type LtxModel } from './workflows';

export interface CapabilityOptions extends CallOptions {
  /** TEXT_TO_IMAGE: 'flux' (default) or 'krea2'; LTX23_IMAGE_TO_VIDEO: the GGUF filename. */
  model?: ImageModel | LtxModel;
  /** false: the optional LoRA file is not required. Default true. */
  useLora?: boolean;
}

const MODEL_FILE = /\.(safetensors|gguf|ckpt|pt|pth|bin|sft)$/i;

/** Builds the task's graph with neutral inputs, exactly as a job would (no I/O). */
export function probeGraph(task: ComfyTask, opts: Omit<CapabilityOptions, keyof CallOptions> = {}): { graph: ComfyGraph; outputs: string[] } {
  const entry = TASK_BUILDERS[task];
  if (!entry) throw configError('Unknown ComfyUI task.');
  const useLora = opts.useLora ?? true;
  const images = Array.from({ length: entry.images }, (_, i) => `probe-${i + 1}.png`);
  const base = { prompt: 'probe', aspectRatio: '1:1', seed: 1, useLora };
  let built;
  switch (task) {
    case 'TEXT_TO_IMAGE':
      built = TASK_BUILDERS.TEXT_TO_IMAGE.build({ ...base, model: (opts.model as ImageModel) ?? 'flux' });
      break;
    case 'EDIT_ONE_IMAGE':
      built = TASK_BUILDERS.EDIT_ONE_IMAGE.build({ ...base, images: images as [string] });
      break;
    case 'COMBINE_TWO_IMAGES':
      built = TASK_BUILDERS.COMBINE_TWO_IMAGES.build({ ...base, images: images as [string, string] });
      break;
    case 'COMBINE_THREE_IMAGES':
      built = TASK_BUILDERS.COMBINE_THREE_IMAGES.build({ ...base, images: images as [string, string, string] });
      break;
    case 'LTX23_IMAGE_TO_VIDEO':
      built = TASK_BUILDERS.LTX23_IMAGE_TO_VIDEO.build({
        prompt: 'probe', durationSeconds: 1, seed: 1, useLora, image: images[0], model: (opts.model as LtxModel) ?? DEFAULT_LTX_MODEL,
      });
      break;
    case 'MUSIC_GENERATION':
      built = TASK_BUILDERS.MUSIC_GENERATION.build({ style: 'probe', lyrics: '', seed: 1 });
      break;
  }
  const sel = built.outputSelector;
  const outputs = sel.nodes.length
    ? sel.nodes
    : Object.entries(built.graph).filter(([, n]) => sel.classTypes.includes(n.class_type)).map(([id]) => id);
  return { graph: built.graph, outputs };
}

/** Nodes the output nodes depend on (what ComfyUI actually validates and runs). */
export function reachableNodes(graph: ComfyGraph, outputs: string[]): Set<string> {
  const seen = new Set<string>();
  const stack = [...outputs];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || !graph[id]) continue;
    seen.add(id);
    for (const v of Object.values(graph[id].inputs ?? {})) {
      if (Array.isArray(v) && v.length === 2 && typeof v[1] === 'number') stack.push(String(v[0]));
    }
  }
  return seen;
}

/** The option list of one input in /object_info (old `[[...]]` and new `["COMBO", {options}]` formats). */
export function inputOptions(info: unknown, input: string): string[] | null {
  const def = (info as { input?: { required?: Record<string, unknown>; optional?: Record<string, unknown> } })?.input;
  const spec = def?.required?.[input] ?? def?.optional?.[input];
  if (!Array.isArray(spec)) return null;
  if (Array.isArray(spec[0])) return spec[0].filter((v): v is string => typeof v === 'string');
  if (spec[0] === 'COMBO' && Array.isArray((spec[1] as { options?: unknown })?.options)) {
    return ((spec[1] as { options: unknown[] }).options).filter((v): v is string => typeof v === 'string');
  }
  return null;
}

/** Problems for one graph against an /object_info answer. Pure; shared by the app's settings page and tests. */
export function capabilityProblems(graph: ComfyGraph, outputs: string[], objectInfo: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const missingClasses = new Set<string>();
  for (const id of [...reachableNodes(graph, outputs)].sort()) {
    const node = graph[id];
    const info = objectInfo[node.class_type];
    if (!info) {
      missingClasses.add(node.class_type);
      continue;
    }
    for (const [input, value] of Object.entries(node.inputs ?? {})) {
      if (typeof value !== 'string' || !MODEL_FILE.test(value)) continue;
      const options = inputOptions(info, input);
      if (options && !options.includes(value)) problems.push(`Missing model file ${value} (${node.class_type}.${input}).`);
    }
  }
  return [...[...missingClasses].sort().map((c) => `Missing node class ${c}.`), ...problems];
}

export async function checkCapabilities(cfg: ComfyConfig, task: ComfyTask, opts: CapabilityOptions = {}): Promise<string[]> {
  const { graph, outputs } = probeGraph(task, { model: opts.model, useLora: opts.useLora });
  const info = await getObjectInfo(cfg, { abortSignal: opts.abortSignal });
  return capabilityProblems(graph, outputs, info);
}
