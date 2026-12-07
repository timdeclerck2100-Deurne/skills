// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
//
// Loads the skill's workflow JSON files unchanged (byte copies in this folder) and fills only their
// documented placeholders (design 6.2). Never rebuilds a graph. A placeholder that occurs a different
// number of times than expected, or any other `<...>` left in the template, is a fatal config error.

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';
import { configError } from '../errors';

export interface ComfyNode {
  class_type: string;
  inputs: Record<string, unknown>;
  _meta?: { title?: string };
}
export type ComfyGraph = Record<string, ComfyNode>;

export type OutputKind = 'image' | 'video' | 'audio';

/** Which history outputs are the task's result (data, so the Python module uses the same shape). */
export interface OutputSelector {
  kind: OutputKind;
  /** Output node IDs; empty = every node of `classTypes`. */
  nodes: string[];
  /** For image tasks: SaveImage nodes. */
  classTypes: string[];
  /** Accepted file extensions, lower case, with the dot. */
  extensions: string[];
  /** Only entries of this type (ComfyUI `type`: output, temp, input). */
  type: 'output';
}

export interface BuiltWorkflow {
  graph: ComfyGraph;
  outputSelector: OutputSelector;
  expectedKind: OutputKind;
  /** The workflow file the graph came from (for capability checks and logs). */
  workflow: string;
  /** The optional LoRA node of this workflow, if any. */
  loraNode?: string;
}

export interface Fill {
  placeholder: string;
  /** How often the placeholder occurs in the file. */
  count: number;
  value: string | number;
  /** raw: an unquoted JSON number; str: inside a JSON string. */
  kind: 'raw' | 'str';
}

const PLACEHOLDER = /<[^<>"\n]*>/g;
const cache = new Map<string, string>();

/**
 * The folder holding the workflow copies: COMFY_WORKFLOWS_DIR, else this module's own folder, else
 * src/lib/comfyui/workflows under the working directory (bundled server builds).
 */
export function workflowsDir(): string {
  if (process.env.COMFY_WORKFLOWS_DIR) return path.resolve(process.env.COMFY_WORKFLOWS_DIR);
  try {
    const here = path.dirname(fileURLToPath(import.meta.url));
    if (existsSync(path.join(here, 'flux.json'))) return here;
  } catch {
    // not a file: URL (bundled); use the project path below
  }
  return path.resolve(process.cwd(), 'src/lib/comfyui/workflows');
}

export function readWorkflowText(file: string): string {
  const full = path.join(workflowsDir(), file);
  let text = cache.get(full);
  if (text === undefined) {
    try {
      text = readFileSync(full, 'utf8');
    } catch {
      throw configError(`Workflow file missing: ${file}.`);
    }
    cache.set(full, text);
  }
  return text;
}

/** Fills the placeholders and parses the graph; a wrapped `{ "prompt": {...} }` file is unwrapped. */
export function materialize(file: string, fills: Fill[]): ComfyGraph {
  let text = readWorkflowText(file);
  fills.forEach((f, i) => {
    const found = text.split(f.placeholder).length - 1;
    if (found !== f.count) throw configError(`Workflow ${file}: expected ${f.placeholder} ${f.count} time(s), found ${found}.`);
    text = text.split(f.placeholder).join(`\u0000${i}\u0000`);
  });
  const left = text.match(PLACEHOLDER);
  if (left) throw configError(`Workflow ${file}: unresolved placeholder ${left[0]}.`);
  text = text.replace(/\u0000(\d+)\u0000/g, (_, i: string) => {
    const f = fills[Number(i)];
    if (f.kind === 'raw') {
      if (typeof f.value !== 'number' || !Number.isFinite(f.value)) throw configError(`Workflow ${file}: ${f.placeholder} needs a number.`);
      return String(f.value);
    }
    return JSON.stringify(String(f.value)).slice(1, -1);
  });
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw configError(`Workflow ${file} is not valid JSON after filling its placeholders.`);
  }
  const graph = unwrap(parsed);
  if (!graph) throw configError(`Workflow ${file} does not contain an API-format graph.`);
  return graph;
}

function unwrap(parsed: unknown): ComfyGraph | null {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;
  const inner = obj.prompt && typeof obj.prompt === 'object' && !Array.isArray(obj.prompt) ? obj.prompt : obj;
  const graph = inner as ComfyGraph;
  const nodes = Object.values(graph);
  if (!nodes.length || !nodes.every((n) => n && typeof n === 'object' && typeof n.class_type === 'string')) return null;
  return graph;
}

/** Asserts the documented node exists with the documented class (catches a changed workflow). */
export function expectNode(graph: ComfyGraph, file: string, id: string, classType: string): ComfyNode {
  const node = graph[id];
  if (!node || node.class_type !== classType) throw configError(`Workflow ${file}: node ${id} is not ${classType}.`);
  return node;
}

// --- shared input checks -------------------------------------------------------------------

export const MAX_TEXT = 10_000;
const UNRESOLVED = /<[^<>]*>/;

export function checkText(name: string, value: unknown, { allowEmpty = false } = {}): string {
  if (typeof value !== 'string') throw configError(`${name} must be a string.`);
  if (!allowEmpty && !value.trim()) throw configError(`${name} must not be empty.`);
  if (value.length > MAX_TEXT) throw configError(`${name} is longer than ${MAX_TEXT} characters.`);
  if (UNRESOLVED.test(value)) throw configError(`${name} contains an unresolved <...> placeholder.`);
  return value;
}

export function checkSeed(seed: unknown): number {
  if (seed === undefined || seed === null) return randomInt(2 ** 31);
  if (typeof seed !== 'number' || !Number.isSafeInteger(seed) || seed < 0) throw configError('seed must be a non-negative integer.');
  return seed;
}

export function checkBool(name: string, value: unknown, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw configError(`${name} must be a boolean.`);
  return value;
}

const SAFE_PREFIX = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;

/** The SaveImage/SaveVideo filename_prefix: the workflow's own (with date and time) unless the app sets one. */
export function applyPrefix(node: { inputs: Record<string, unknown> }, prefix: unknown): void {
  if (prefix === undefined) return;
  if (typeof prefix !== 'string' || !SAFE_PREFIX.test(prefix)) throw configError('prefix may contain only letters, digits, _, - and /.');
  node.inputs.filename_prefix = prefix;
}

export function dateParts(now: Date | undefined): { date: string; time: string } {
  const d = now ?? new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}${pad(d.getMinutes())}` };
}

export function checkImageNames(images: unknown, count: number): string[] {
  if (!Array.isArray(images) || images.length !== count) throw configError(`This task needs exactly ${count} uploaded image name(s).`);
  return images.map((n, i) => {
    if (typeof n !== 'string' || !n.trim() || UNRESOLVED.test(n)) throw configError(`Image ${i + 1} needs an uploaded image name.`);
    return n;
  });
}

export function imageSelector(): OutputSelector {
  return { kind: 'image', nodes: [], classTypes: ['SaveImage'], extensions: ['.png', '.jpg', '.jpeg', '.webp'], type: 'output' };
}
