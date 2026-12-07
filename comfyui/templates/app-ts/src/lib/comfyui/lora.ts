// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
// Optional LoRA bypass (skill 11-lora-toggle.md): never deletes or edits the LoRA node; rewires every
// downstream consumer of its model output to the LoRA's own upstream model.

import { configError } from './errors';
import type { ComfyGraph } from './workflows/template';

export function setOptionalLora(graph: ComfyGraph, nodeId: string, enabled: boolean): void {
  if (typeof enabled !== 'boolean') throw configError('useLora must be a boolean.');
  if (enabled) return;
  const node = graph[nodeId];
  if (!node || node.class_type !== 'LoraLoaderModelOnly') throw configError(`Node ${nodeId} is not a LoraLoaderModelOnly node.`);
  const upstream = node.inputs?.model;
  if (!Array.isArray(upstream) || upstream.length !== 2) throw configError(`LoRA node ${nodeId} has no valid upstream model link.`);
  let rewired = 0;
  for (const other of Object.values(graph)) {
    const inputs = other?.inputs;
    if (!inputs || typeof inputs !== 'object') continue;
    for (const [key, value] of Object.entries(inputs)) {
      if (Array.isArray(value) && value.length === 2 && String(value[0]) === nodeId && value[1] === 0) {
        inputs[key] = [...upstream];
        rewired++;
      }
    }
  }
  if (rewired === 0) throw configError(`LoRA node ${nodeId} is not connected to any downstream node.`);
}
