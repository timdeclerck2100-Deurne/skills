// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
// MUSIC_GENERATION with YuE2: style + lyrics (or an instrumental section script). No LoRA field.

import { configError } from '../errors';
import { checkBool, checkSeed, checkText, expectNode, materialize, type BuiltWorkflow } from './template';

export interface MusicInput {
  style: string;
  /** Section tags with sung lines, or tags only for instrumental music. */
  lyrics: string;
  /** ABC planning; default true. */
  abcPlanning?: boolean;
  /** Used only when abcPlanning is on; default 'full'. */
  planningMode?: 'full' | 'melody';
  /** Default 120. */
  maxDurationSeconds?: number;
  seed?: number;
}

const FILE = 'audio_yue2_text2music.json';

export function buildMusic(input: MusicInput): BuiltWorkflow {
  if (!input || typeof input !== 'object') throw configError('Missing music input.');
  if ('useLora' in input) throw configError('MUSIC_GENERATION has no LoRA option.');
  const style = checkText('style', input.style);
  const lyrics = checkText('lyrics', input.lyrics, { allowEmpty: true });
  const planning = checkBool('abcPlanning', input.abcPlanning, true);
  const mode = input.planningMode ?? 'full';
  if (mode !== 'full' && mode !== 'melody') throw configError("planningMode must be 'full' or 'melody'.");
  const max = input.maxDurationSeconds ?? 120;
  if (typeof max !== 'number' || !Number.isFinite(max) || max <= 0) throw configError('maxDurationSeconds must be a positive number.');
  const seed = checkSeed(input.seed);
  const graph = materialize(FILE, []);
  expectNode(graph, FILE, '33:36', 'PrimitiveStringMultiline').inputs.value = style;
  expectNode(graph, FILE, '33:37', 'PrimitiveStringMultiline').inputs.value = lyrics;
  expectNode(graph, FILE, '33:34', 'SeedNode').inputs.seed = seed;
  expectNode(graph, FILE, '33:31', 'PrimitiveBoolean').inputs.value = planning;
  const abc = expectNode(graph, FILE, '33:24', 'YuE2GenerateABC');
  const gen = expectNode(graph, FILE, '33:25', 'YuE2GenerateMusic');
  if (planning) {
    abc.inputs.mode = mode;
    gen.inputs.mode = mode;
  }
  gen.inputs.max_duration = max;
  expectNode(graph, FILE, '10', 'SaveAudioAdvanced');
  return {
    graph,
    outputSelector: { kind: 'audio', nodes: ['10'], classTypes: [], extensions: ['.mp3'], type: 'output' },
    expectedKind: 'audio',
    workflow: FILE,
  };
}
