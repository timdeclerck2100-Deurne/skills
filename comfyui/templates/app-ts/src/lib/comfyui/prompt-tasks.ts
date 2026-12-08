// ComfyUI app module (comfyui skill v6.0). DO NOT EDIT in a project.
//
// Prompt-writing tasks for the app's own local LLM (design section 8). Needs the shared LLM module >= 2.8.0.
// Each function formats the app's labelled facts into the task's placeholder values, runs the task with
// the deterministic checks (checks.ts) as rules, and returns review-ready fields.
//   - hard checks fail -> the module's single repair; still invalid -> LlmError('invalid') (apps show failed + Retry);
//   - warnings -> status 'warn' (the result is usable).
// `avoidTerms` is never rendered into a prompt; it only feeds the checks. `background` is never named in a prompt:
// with 'greenscreen', image and edit prompts get no setting, no scene and the framing line SUBJECT_ALONE (owner
// decisions 2026-12-08, design 15.2 items 1 and 3), because the code adds the backdrop clause and a described environment would override it.
// Wrong shapes from app code throw a TypeError before any model call.

import { z } from 'zod/v4';
import { defineStructuredTask, runTask, type ContentIssue, type LlmResult, type LlmTask, type RunOptions } from '@/lib/llm';
import { checkPromptFields, type CheckContext, type CheckTargets, type EditRole, type PromptKind } from './checks';
import { LTX_MAX_SECONDS } from './workflows';

// ---- inputs (design 8.2) ----

export interface PromptSubject {
  /** Short name the model uses for this person or thing */
  label: string;
  /** The app's chosen description: appearance, identity, personality */
  facts: string;
  /** Passed exactly as authored */
  age?: string | number;
}

export interface PromptReference {
  /** 'image 1' .. 'image n', in order */
  role: EditRole;
  /** What this image contributes to the result */
  contributes: string;
  subjectLabel?: string;
  /** Text about what the source shows (its accepted prompt or description); null = details unknown */
  known: string | null;
}

interface CommonInput {
  /** One line naming the job, e.g. "a full-body portrait of a visual-novel character" */
  purpose: string;
  setting?: string;
  scene?: string;
  /** The user's own request, unchanged */
  direction?: string;
  /** Names and words that must not appear. Never sent to the model: warning check only. */
  avoidTerms?: string[];
}

export interface ImagePromptInput extends CommonInput {
  /** Default 'flux' */
  model?: 'flux' | 'krea2';
  subjects?: PromptSubject[];
  framing?: string;
  /** Never named to the model. 'greenscreen': no setting, no scene, framing line SUBJECT_ALONE, greenscreen wording not flagged. Default 'none'. */
  background?: 'none' | 'greenscreen';
}

export interface EditPromptInput extends CommonInput {
  /** Ordered, 1 to 3 */
  references: PromptReference[];
  subjects?: PromptSubject[];
  framing?: string;
  background?: 'none' | 'greenscreen';
}

export interface VideoPromptInput extends CommonInput {
  firstFrame: { known: string | null; subjectLabels: string[] };
  subjects?: PromptSubject[];
  /** 0 < d <= 15 */
  durationSeconds: number;
}

export interface MusicPromptInput extends CommonInput {
  /** true: a song with sung lyrics; false: instrumental */
  vocals: boolean;
  /** Default 120 */
  durationSeconds?: number;
}

// ---- results ----

export interface PromptResult<F> {
  fields: F;
  /** 'warn' = usable, with deviations (see issues) */
  status: 'ok' | 'warn';
  issues: ContentIssue[];
  /** true when the first answer was invalid and the repair attempt succeeded */
  repaired: boolean;
  usage: LlmResult<F>['usage'];
  ms: number;
}

export type PromptField = { prompt: string };
export type InstrumentalFields = { style: string; arrangement: string };
export type SongFields = { style: string; lyrics: string };

// ---- tasks ----

const promptSchema = (words: number) =>
  z.object({ prompt: z.string().describe(`About ${words} words, one paragraph`) });
const trimFields = <T extends Record<string, string>>(d: T): T =>
  Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])) as T;

const fieldsOf = <F>(r: PromptResult<F>): LlmResult<F> => ({ ...r, data: r.fields });

export const imageFluxTask: LlmTask<PromptField> = defineStructuredTask({
  name: '_comfy-image-flux',
  schema: promptSchema(100),
  postProcess: trimFields,
  runExample: (ex) => writeImagePrompt({ ...(ex as unknown as ImagePromptInput), model: 'flux' }).then(fieldsOf),
});

export const imageKrea2Task: LlmTask<PromptField> = defineStructuredTask({
  name: '_comfy-image-krea2',
  schema: promptSchema(100),
  postProcess: trimFields,
  runExample: (ex) => writeImagePrompt({ ...(ex as unknown as ImagePromptInput), model: 'krea2' }).then(fieldsOf),
});

export const editFluxTask: LlmTask<PromptField> = defineStructuredTask({
  name: '_comfy-edit-flux',
  schema: promptSchema(120),
  postProcess: trimFields,
  runExample: (ex) => writeEditPrompt(ex as unknown as EditPromptInput).then(fieldsOf),
});

export const videoLtx23Task: LlmTask<PromptField> = defineStructuredTask({
  name: '_comfy-video-ltx23',
  schema: promptSchema(120),
  postProcess: trimFields,
  runExample: (ex) => writeVideoPrompt(ex as unknown as VideoPromptInput).then(fieldsOf),
});

export const musicInstrumentalTask: LlmTask<InstrumentalFields> = defineStructuredTask({
  name: '_comfy-music-instrumental',
  schema: z.object({
    style: z.string().describe('About 50 words, one paragraph'),
    arrangement: z.string().describe('One section tag per line, for example [Intro - sparse piano], with a blank line between tags'),
  }),
  // Tag lines keep their own line breaks; only the ends are trimmed.
  postProcess: trimFields,
  runExample: (ex) => writeMusicPrompt({ ...(ex as unknown as MusicPromptInput), vocals: false }).then(fieldsOf),
});

export const musicSongTask: LlmTask<SongFields> = defineStructuredTask({
  name: '_comfy-music-song',
  schema: z.object({
    style: z.string().describe('About 50 words, one paragraph'),
    lyrics: z.string().describe('Section tags such as [Verse] and [Chorus] on their own lines, each followed by the sung lines'),
  }),
  postProcess: trimFields,
  runExample: (ex) => writeMusicPrompt({ ...(ex as unknown as MusicPromptInput), vocals: true }).then(fieldsOf),
});

/**
 * All six tasks, for the app's TASKS list (e.g. `...COMFY_PROMPT_TASK_LIST`): the LLM module's prompt check
 * runs each example through the complete function.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const COMFY_PROMPT_TASKS: Record<'imageFlux' | 'imageKrea2' | 'edit' | 'video' | 'musicInstrumental' | 'musicSong', LlmTask<any>> = {
  imageFlux: imageFluxTask,
  imageKrea2: imageKrea2Task,
  edit: editFluxTask,
  video: videoLtx23Task,
  musicInstrumental: musicInstrumentalTask,
  musicSong: musicSongTask,
};

/** The same six tasks as an array. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const COMFY_PROMPT_TASK_LIST: LlmTask<any>[] = Object.values(COMFY_PROMPT_TASKS);

export type ComfyPromptTaskName =
  | '_comfy-image-flux'
  | '_comfy-image-krea2'
  | '_comfy-edit-flux'
  | '_comfy-video-ltx23'
  | '_comfy-music-instrumental'
  | '_comfy-music-song';

// ---- input checks and formatting ----

const NONE = '(none)';

function assertInput(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TypeError(`[comfyui prompts] ${message}`);
}
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const orNone = (s: string | undefined | null) => (s ?? '').trim() || NONE;

function assertOptionalText(input: Record<string, unknown>, fn: string, names: string[]): void {
  for (const n of names) assertInput(input[n] === undefined || typeof input[n] === 'string', `${fn}: ${n} must be a string`);
}

function assertCommon(input: unknown, fn: string): asserts input is Record<string, unknown> & CommonInput {
  assertInput(isRecord(input), `${fn}: input must be an object`);
  assertInput(isText(input.purpose), `${fn}: purpose must be a non-empty string`);
  assertOptionalText(input, fn, ['setting', 'scene', 'direction']);
  const terms = input.avoidTerms;
  assertInput(terms === undefined || (Array.isArray(terms) && terms.every((t) => typeof t === 'string')), `${fn}: avoidTerms must be an array of strings`);
}

function assertSubjects(input: Record<string, unknown>, fn: string): PromptSubject[] {
  const subjects = input.subjects ?? [];
  assertInput(Array.isArray(subjects), `${fn}: subjects must be an array`);
  for (const s of subjects) {
    assertInput(isRecord(s) && isText(s.label) && isText(s.facts), `${fn}: every subject needs a label and facts`);
    assertInput(s.age === undefined || typeof s.age === 'string' || (typeof s.age === 'number' && Number.isFinite(s.age)), `${fn}: subject age must be a string or number`);
  }
  return subjects as PromptSubject[];
}

function assertBackground(input: Record<string, unknown>, fn: string): 'none' | 'greenscreen' {
  const b = input.background;
  assertInput(b === undefined || b === 'none' || b === 'greenscreen', `${fn}: background must be 'none' or 'greenscreen'`);
  return b ?? 'none';
}

function subjectLine(s: PromptSubject): string {
  const age = s.age === undefined || s.age === '' ? '' : ` (age ${s.age})`;
  return `${oneLine(s.label)}${age}: ${oneLine(s.facts)}`;
}
const subjectsText = (subjects: PromptSubject[]) => (subjects.length ? subjects.map(subjectLine) : NONE);

function referenceLine(r: PromptReference): string {
  const subject = r.subjectLabel?.trim() ? `; subject: ${oneLine(r.subjectLabel)}` : '';
  const shows = r.known === null ? 'details not known' : oneLine(r.known) || 'details not known';
  return `${r.role}: ${oneLine(r.contributes)}${subject}; shows: ${shows}`;
}

function seconds(n: number): string {
  return `${Number.isInteger(n) ? n : Math.round(n * 10) / 10} seconds`;
}

/** What the checks and the placeholders need for one call. */
interface Prepared {
  kind: PromptKind;
  vars: Record<string, string | string[]>;
  ctx: CheckContext;
}

/** Framing line for background 'greenscreen' (image and edit): a positive instruction that never names the backdrop. */
export const SUBJECT_ALONE = 'the subject alone; describe no surroundings';

/** Greenscreen (owner decisions 15.2 item 1 and 3): no setting, no scene, and the subject-alone framing line. */
function isolated(
  background: 'none' | 'greenscreen',
  setting: unknown,
  scene: unknown,
  framing: unknown,
): { setting: string; scene: string; framing: string } {
  if (background !== 'greenscreen') {
    return { setting: orNone(setting as string | undefined), scene: orNone(scene as string | undefined), framing: orNone(framing as string | undefined) };
  }
  const own = typeof framing === 'string' ? framing.trim() : '';
  return { setting: orNone(undefined), scene: orNone(undefined), framing: own ? `${own}; ${SUBJECT_ALONE}` : SUBJECT_ALONE };
}

function prepareImage(input: unknown, fn: string): Prepared {
  assertCommon(input, fn);
  assertOptionalText(input, fn, ['framing']);
  const subjects = assertSubjects(input, fn);
  const background = assertBackground(input, fn);
  return {
    kind: 'image',
    vars: {
      purpose: oneLine(input.purpose),
      subjects: subjectsText(subjects),
      ...isolated(background, input.setting, input.scene, (input as ImagePromptInput).framing),
      direction: orNone(input.direction),
    },
    ctx: { background, avoidTerms: input.avoidTerms ?? [], targets: { prompt: 100 } },
  };
}

function prepareEdit(input: unknown, fn: string): Prepared {
  assertCommon(input, fn);
  assertOptionalText(input, fn, ['framing']);
  const subjects = assertSubjects(input, fn);
  const background = assertBackground(input, fn);
  const refs = input.references;
  assertInput(Array.isArray(refs) && refs.length >= 1 && refs.length <= 3, `${fn}: references must hold 1 to 3 images`);
  refs.forEach((r, i) => {
    assertInput(isRecord(r), `${fn}: every reference must be an object`);
    assertInput(r.role === `image ${i + 1}`, `${fn}: reference roles must be 'image 1' to 'image ${refs.length}' in order`);
    assertInput(isText(r.contributes), `${fn}: every reference needs contributes`);
    assertInput(r.known === null || typeof r.known === 'string', `${fn}: reference known must be a string or null`);
    assertInput(r.subjectLabel === undefined || typeof r.subjectLabel === 'string', `${fn}: reference subjectLabel must be a string`);
  });
  const references = refs as PromptReference[];
  return {
    kind: 'edit',
    vars: {
      purpose: oneLine(input.purpose),
      references: references.map(referenceLine),
      subjects: subjectsText(subjects),
      ...isolated(background, input.setting, input.scene, (input as unknown as EditPromptInput).framing),
      direction: orNone(input.direction),
    },
    ctx: { roles: references.map((r) => r.role), background, avoidTerms: input.avoidTerms ?? [], targets: { prompt: 120 } },
  };
}

/**
 * The clip length with its action budget, from the LTX guide's own table (model-prompt-ltx23-video.md), so the
 * model sizes the action to the clip even when the request asks for more (design 15.2, phase 8 live finding).
 */
export function videoLength(d: number): string {
  const budget =
    d <= 4 ? 'room for one action' : d <= 8 ? 'room for one action with one or two connected beats' : d <= 12 ? 'room for three or four beats' : 'room for a small scene of four or five connected beats';
  return `${seconds(d)}: ${budget}`;
}

function prepareVideo(input: unknown, fn: string): Prepared {
  assertCommon(input, fn);
  const subjects = assertSubjects(input, fn);
  const ff = input.firstFrame;
  assertInput(isRecord(ff) && (ff.known === null || typeof ff.known === 'string'), `${fn}: firstFrame.known must be a string or null`);
  assertInput(Array.isArray(ff.subjectLabels) && ff.subjectLabels.every((l) => typeof l === 'string'), `${fn}: firstFrame.subjectLabels must be an array of strings`);
  const d = input.durationSeconds;
  assertInput(typeof d === 'number' && Number.isFinite(d) && d > 0 && d <= LTX_MAX_SECONDS, `${fn}: durationSeconds must be greater than 0 and at most ${LTX_MAX_SECONDS}`);
  const labels = (ff.subjectLabels as string[]).map(oneLine).filter(Boolean);
  const known = ff.known === null ? '' : oneLine(ff.known);
  const frame = `${known || 'details not known'}${labels.length ? `\nIn the frame: ${labels.join(', ')}` : ''}`;
  return {
    kind: 'video',
    vars: {
      purpose: oneLine(input.purpose),
      firstFrame: frame,
      subjects: subjectsText(subjects),
      setting: orNone(input.setting),
      scene: orNone(input.scene),
      direction: orNone(input.direction),
      length: videoLength(d),
    },
    ctx: { avoidTerms: input.avoidTerms ?? [], targets: { prompt: 120 } },
  };
}

/**
 * The piece length with the size the checks expect (sung lines for a song, sections for an instrumental), so the
 * model sizes the piece to the same target the checks count (phase 8 live finding: songs overshot the line count).
 */
export function musicLength(d: number, vocals: boolean): string {
  return vocals
    ? `about ${seconds(d)}: about ${lyricLineTarget(d)} sung lines`
    : `about ${seconds(d)}: ${sectionTarget(d)} sections`;
}

function lyricLineTarget(d: number): number {
  return Math.max(4, Math.round(d / 6));
}

function sectionTarget(d: number): number {
  return d <= 45 ? 3 : d <= 90 ? 4 : 5;
}

function prepareMusic(input: unknown, fn: string, vocals: boolean): Prepared {
  assertCommon(input, fn);
  const d = input.durationSeconds ?? 120;
  assertInput(typeof d === 'number' && Number.isFinite(d) && d > 0, `${fn}: durationSeconds must be greater than 0`);
  const targets: CheckTargets = vocals
    ? { style: 50, lyricLines: lyricLineTarget(d) }
    : { style: 50, sections: sectionTarget(d) };
  return {
    kind: vocals ? 'song' : 'instrumental',
    vars: {
      purpose: oneLine(input.purpose),
      setting: orNone(input.setting),
      scene: orNone(input.scene),
      direction: orNone(input.direction),
      length: musicLength(d, vocals),
    },
    ctx: { avoidTerms: input.avoidTerms ?? [], targets },
  };
}

function prepare(task: string, input: unknown): Prepared {
  switch (task) {
    case '_comfy-image-flux':
    case '_comfy-image-krea2':
      return prepareImage(input, 'writeImagePrompt');
    case '_comfy-edit-flux':
      return prepareEdit(input, 'writeEditPrompt');
    case '_comfy-video-ltx23':
      return prepareVideo(input, 'writeVideoPrompt');
    case '_comfy-music-instrumental':
      return prepareMusic(input, 'writeMusicPrompt', false);
    case '_comfy-music-song':
      return prepareMusic(input, 'writeMusicPrompt', true);
    default:
      throw new TypeError(`[comfyui prompts] unknown task ${String(task)}`);
  }
}

/**
 * The exact placeholder values a function sends for this task and input (after the same input checks).
 * Render the prompt for review (llm.md rule 11) with `renderPrompt(taskName, comfyPromptVars(task, input), 'prompts')`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function comfyPromptVars(task: ComfyPromptTaskName | LlmTask<any>, input: unknown): Record<string, string | string[]> {
  const name = typeof task === 'string' ? task : task.name;
  return prepare(name, input).vars;
}

// ---- running ----

async function run<F extends Record<string, string>>(base: LlmTask<F>, p: Prepared, opts: RunOptions): Promise<PromptResult<F>> {
  const task = {
    ...base,
    rules: [
      (d: F) =>
        checkPromptFields(p.kind, d, p.ctx).map(({ path, severity, message }): ContentIssue => ({ path, severity, message })),
    ],
  } as LlmTask<F>;
  const r = await runTask(task, p.vars, opts);
  return { fields: r.data, status: r.status, issues: r.issues, repaired: r.repaired, usage: r.usage, ms: r.ms };
}

/** Flux 2 Klein (default) or Krea 2 text-to-image prompt: `{ prompt }`. */
export async function writeImagePrompt(input: ImagePromptInput, opts: RunOptions = {}): Promise<PromptResult<PromptField>> {
  const model = isRecord(input) ? input.model : undefined;
  assertInput(model === undefined || model === 'flux' || model === 'krea2', "writeImagePrompt: model must be 'flux' or 'krea2'");
  const base = model === 'krea2' ? imageKrea2Task : imageFluxTask;
  return run(base, prepare(base.name, input), opts);
}

/** Flux 2 Klein edit prompt for 1 to 3 reference images: `{ prompt }`. */
export async function writeEditPrompt(input: EditPromptInput, opts: RunOptions = {}): Promise<PromptResult<PromptField>> {
  return run(editFluxTask, prepare(editFluxTask.name, input), opts);
}

/** LTX-2.3 image-to-video prompt: `{ prompt }`. */
export async function writeVideoPrompt(input: VideoPromptInput, opts: RunOptions = {}): Promise<PromptResult<PromptField>> {
  return run(videoLtx23Task, prepare(videoLtx23Task.name, input), opts);
}

/** YuE2 music: instrumental `{ style, arrangement }` or, with `vocals: true`, a song `{ style, lyrics }`. */
export async function writeMusicPrompt(input: MusicPromptInput & { vocals: false }, opts?: RunOptions): Promise<PromptResult<InstrumentalFields>>;
export async function writeMusicPrompt(input: MusicPromptInput & { vocals: true }, opts?: RunOptions): Promise<PromptResult<SongFields>>;
export async function writeMusicPrompt(input: MusicPromptInput, opts?: RunOptions): Promise<PromptResult<InstrumentalFields> | PromptResult<SongFields>>;
export async function writeMusicPrompt(input: MusicPromptInput, opts: RunOptions = {}): Promise<PromptResult<InstrumentalFields> | PromptResult<SongFields>> {
  assertInput(isRecord(input) && typeof input.vocals === 'boolean', 'writeMusicPrompt: vocals must be true or false');
  return input.vocals
    ? run(musicSongTask, prepare(musicSongTask.name, input), opts)
    : run(musicInstrumentalTask, prepare(musicInstrumentalTask.name, input), opts);
}
