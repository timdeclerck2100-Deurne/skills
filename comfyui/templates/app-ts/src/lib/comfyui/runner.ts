// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
//
// runJob: the stateless job runner (design 7). Uploads, builds, queues, watches, recovers by a known
// prompt ID, downloads, validates and returns bytes. The app persists state through the hooks; the
// module never touches its database, routes or UI.
//
// Retries: only transient errors, only for one HTTP operation at a time (upload and queue before a
// prompt ID exists; history, queue and download reads after). A completed job is never re-rendered;
// a lost /prompt answer may queue a duplicate job (accepted under the single-user risk level).

import { randomUUID } from 'node:crypto';
import { applyBackgroundTreatment, ensureBackgroundSupport, removeGreenScreen, NoGreenScreenDetectedError, type BackgroundMode } from './background';
import { deleteQueued, downloadOutput, getHistory, getQueue, interrupt, queuePrompt, uploadImage, watchProgress, type HistoryEntry } from './client';
import type { ComfyConfig } from './config';
import { abortError, ComfyError, configError, isAbortError } from './errors';
import { selectOutputs, validateOutput } from './outputs';
import {
  TASK_BUILDERS,
  type BuiltWorkflow,
  type CombineThreeImagesInput,
  type CombineTwoImagesInput,
  type ComfyTask,
  type EditOneImageInput,
  type ImageToVideoInput,
  type MusicInput,
  type OutputKind,
  type TextToImageInput,
} from './workflows';

/** Builder input per task, without the uploaded image names (the runner fills them in). */
export interface JobBuildInputs {
  TEXT_TO_IMAGE: TextToImageInput;
  EDIT_ONE_IMAGE: Omit<EditOneImageInput, 'images'>;
  COMBINE_TWO_IMAGES: Omit<CombineTwoImagesInput, 'images'>;
  COMBINE_THREE_IMAGES: Omit<CombineThreeImagesInput, 'images'>;
  LTX23_IMAGE_TO_VIDEO: Omit<ImageToVideoInput, 'image'>;
  MUSIC_GENERATION: MusicInput;
}

export type ComfyJob = {
  [K in ComfyTask]: {
    task: K;
    build: JobBuildInputs[K];
    /** Source images in role order (image 1, 2, 3); not uploaded again when knownPromptId is set. */
    uploads?: { bytes: Uint8Array; name: string }[];
    /** A prompt ID the app saved earlier: resume watching it, never queue again. */
    knownPromptId?: string;
    /** The app's ComfyUI client ID (WebSocket progress is matched on it and the prompt ID). */
    clientId: string;
    /** Image tasks only; default 'none'. */
    background?: BackgroundMode;
  };
}[ComfyTask];

export interface RunHooks {
  onUploaded?: (names: string[]) => unknown;
  /** Persist the ID here: runJob waits for this hook before it starts waiting. */
  onPromptId?: (id: string) => unknown;
  onStatus?: (status: 'queued' | 'running') => unknown;
  onProgress?: (p: { value: number; max: number }) => unknown;
  /** n = 1 at the start, then before every automatic retry with the error that caused it. */
  onAttempt?: (n: number, error?: ComfyError) => unknown;
}

export interface RunOptions {
  retry?: { attempts?: number; backoffMs?: (n: number) => number };
  /** Default 900 000; video needs at least 600 000 (skill rule). */
  waitLimitMs?: number;
  /** Default 2 000. */
  pollMs?: number;
  abortSignal?: AbortSignal;
}

export interface ComfyFile {
  bytes: Uint8Array;
  filename: string;
  mime: string;
  kind: OutputKind;
}

export interface JobResult {
  promptId: string;
  files: ComfyFile[];
  /** 1 + automatic retries used in this run. */
  attempts: number;
  /** background 'greenscreen' only: the original and its ClearFrame result, per image. */
  background?: { original: ComfyFile; transparent: ComfyFile }[];
}

export const DEFAULT_WAIT_LIMIT_MS = 900_000;
export const MIN_VIDEO_WAIT_LIMIT_MS = 600_000;
export const DEFAULT_POLL_MS = 2_000;

const TRANSIENT_EXECUTION = /connection|timed? ?out|timeout|ECONN|EPIPE|socket hang up|\b(?:HTTP|status(?: code)?)[\s:/]*5\d\d\b|internal server error|service unavailable|bad gateway|gateway timeout/i;
const IMAGE_TASKS: readonly ComfyTask[] = ['TEXT_TO_IMAGE', 'EDIT_ONE_IMAGE', 'COMBINE_TWO_IMAGES', 'COMBINE_THREE_IMAGES'];

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Builds the job's graph with the uploaded names in role order (no I/O). */
export function buildJob(job: ComfyJob, uploadedNames: string[]): BuiltWorkflow {
  const entry = TASK_BUILDERS[job.task];
  if (!entry) throw configError('Unknown ComfyUI task.');
  const build = job.build as unknown as Record<string, unknown>;
  if (!build || typeof build !== 'object') throw configError('Missing build input.');
  if ('images' in build || 'image' in build) throw configError('Pass source images as uploads; the runner fills in their names.');
  if (uploadedNames.length !== entry.images) throw configError(`${job.task} needs exactly ${entry.images} upload(s).`);
  const background = job.background ?? 'none';
  if (background !== 'none' && !IMAGE_TASKS.includes(job.task)) throw configError('Background treatment applies to image tasks only.');
  const input: Record<string, unknown> = { ...build };
  if (background !== 'none') input.prompt = applyBackgroundTreatment(String(build.prompt ?? ''), background);
  if (job.task === 'LTX23_IMAGE_TO_VIDEO') input.image = uploadedNames[0];
  else if (entry.images > 0) input.images = uploadedNames;
  return (entry.build as (i: unknown) => BuiltWorkflow)(input);
}

function executionError(entry: HistoryEntry, promptId: string): ComfyError {
  const texts = (entry.status?.messages ?? []).flatMap((m) => {
    const data = Array.isArray(m) ? m[1] : undefined;
    const msg = data && typeof data === 'object' ? (data as Record<string, unknown>).exception_message : undefined;
    return typeof msg === 'string' ? [msg] : [];
  });
  // The server's text only decides transient or not; it never reaches the error message.
  const transient = texts.some((t) => TRANSIENT_EXECUTION.test(t));
  return new ComfyError('execution', { transient, retryable: transient, promptId });
}

export async function runJob(cfg: ComfyConfig, job: ComfyJob, hooks: RunHooks = {}, opts: RunOptions = {}): Promise<JobResult> {
  const signal = opts.abortSignal;
  const attemptsMax = opts.retry?.attempts ?? 3;
  const backoff = opts.retry?.backoffMs ?? ((n: number) => n * 1000);
  const pollMs = opts.pollMs ?? DEFAULT_POLL_MS;
  if (!Number.isInteger(attemptsMax) || attemptsMax < 1) throw configError('retry.attempts must be a whole number of at least 1.');
  if (!job || typeof job !== 'object') throw configError('Missing job.');
  if (typeof job.clientId !== 'string' || !job.clientId.trim()) throw configError('clientId is required.');
  const waitLimitMs = opts.waitLimitMs ?? DEFAULT_WAIT_LIMIT_MS;
  if (job.task === 'LTX23_IMAGE_TO_VIDEO' && waitLimitMs < MIN_VIDEO_WAIT_LIMIT_MS) {
    throw configError(`Video jobs need a waiting limit of at least ${MIN_VIDEO_WAIT_LIMIT_MS} ms.`);
  }
  if (job.knownPromptId !== undefined && (typeof job.knownPromptId !== 'string' || !job.knownPromptId)) throw configError('knownPromptId must be a non-empty string.');
  const entry = TASK_BUILDERS[job.task];
  if (!entry) throw configError('Unknown ComfyUI task.');

  let attempts = 1;
  let promptId: string | undefined = job.knownPromptId;
  await hooks.onAttempt?.(1);

  /** One HTTP operation with transient retries; the error keeps the prompt ID once there is one. */
  const retrying = async <T>(op: () => Promise<T>): Promise<T> => {
    for (let n = 1; ; n++) {
      try {
        return await op();
      } catch (e) {
        if (isAbortError(e) || signal?.aborted) throw abortError();
        if (!(e instanceof ComfyError)) throw e;
        if (promptId && !e.promptId) e.promptId = promptId;
        if (!e.transient || n >= attemptsMax) throw e;
        attempts++;
        await hooks.onAttempt?.(attempts, e);
        await sleep(backoff(n), signal);
      }
    }
  };

  // 1. Validate, upload in order, build, queue.
  let built: BuiltWorkflow;
  // A missing sharp must fail before the GPU renders anything, not after the download.
  if ((job.background ?? 'none') === 'greenscreen' && IMAGE_TASKS.includes(job.task)) await ensureBackgroundSupport();
  if (promptId) {
    // Resume: build with neutral names only to know which outputs to collect; nothing is uploaded or queued.
    built = buildJob(job, Array.from({ length: entry.images }, (_, i) => `resume-${i + 1}.png`));
  } else {
    const uploads = job.uploads ?? [];
    if (uploads.length !== entry.images) throw configError(`${job.task} needs exactly ${entry.images} upload(s).`);
    uploads.forEach((u, i) => {
      if (!u || !(u.bytes instanceof Uint8Array) || u.bytes.length === 0 || typeof u.name !== 'string' || !u.name.trim()) {
        throw configError(`Upload ${i + 1} needs bytes and a name.`);
      }
    });
    buildJob(job, uploads.map((_, i) => `check-${i + 1}.png`)); // input errors before any upload
    const names: string[] = [];
    for (const u of uploads) names.push(await retrying(() => uploadImage(cfg, u.bytes, u.name, { abortSignal: signal })));
    if (names.length) await hooks.onUploaded?.(names);
    built = buildJob(job, names);
    promptId = await retrying(() => queuePrompt(cfg, built.graph, job.clientId, { abortSignal: signal }));
    await hooks.onPromptId?.(promptId);
  }
  const id = promptId;

  // 2. Watch: optional WebSocket progress; queue and history polling are authoritative.
  let status: 'queued' | 'running' | undefined;
  let hookChain: Promise<unknown> = Promise.resolve();
  const setStatus = async (s: 'queued' | 'running') => {
    if (status === s || (status === 'running' && s === 'queued')) return;
    status = s;
    await hooks.onStatus?.(s);
  };
  const ws = watchProgress(cfg, job.clientId, id, {
    onRunning: () => {
      hookChain = hookChain.then(() => setStatus('running')).catch(() => {});
    },
    onProgress: (p) => {
      hookChain = hookChain.then(() => hooks.onProgress?.(p)).catch(() => {});
    },
  });

  try {
    const deadline = Date.now() + waitLimitMs;
    let misses = 0;
    let done: HistoryEntry | undefined;
    for (;;) {
      if (signal?.aborted) throw abortError();
      const h = await retrying(() => getHistory(cfg, id, { abortSignal: signal }));
      if (h) {
        if (h.status?.status_str === 'error') throw executionError(h, id);
        done = h;
        break;
      }
      const q = await retrying(() => getQueue(cfg, { abortSignal: signal }));
      if (q.running.includes(id)) {
        misses = 0;
        await hookChain;
        await setStatus('running');
      } else if (q.pending.includes(id)) {
        misses = 0;
        await setStatus('queued');
      } else if (++misses >= 2) {
        throw new ComfyError('missing-job', { promptId: id });
      }
      if (Date.now() >= deadline) throw new ComfyError('wait-limit', { promptId: id });
      await sleep(Math.min(pollMs, Math.max(0, deadline - Date.now())), signal);
    }
    await hookChain;

    // 4. Collect: download only, retried on its own; the job is never queued again.
    const refs = selectOutputs(done.outputs, built.outputSelector, built.graph);
    if (!refs.length) throw new ComfyError('no-output', { promptId: id });
    const files: ComfyFile[] = [];
    for (const ref of refs) {
      const bytes = await retrying(() => downloadOutput(cfg, ref, { abortSignal: signal }));
      // 5. Validate.
      const mime = validateOutput(built.expectedKind, bytes);
      if (!mime) throw new ComfyError('invalid-output', { promptId: id });
      files.push({ bytes, filename: ref.filename, mime, kind: built.expectedKind });
    }

    // 6. Background: ClearFrame on every downloaded image.
    let background: JobResult['background'];
    if ((job.background ?? 'none') === 'greenscreen') {
      background = [];
      for (const original of files) {
        let out: Uint8Array;
        try {
          out = new Uint8Array(await removeGreenScreen(original.bytes));
        } catch (e) {
          if (e instanceof NoGreenScreenDetectedError) throw new ComfyError('invalid-output', { promptId: id, problems: ['No green screen detected'] });
          if (e instanceof ComfyError) throw e;
          throw new ComfyError('invalid-output', { promptId: id, problems: ['The image could not be decoded for background removal'] });
        }
        const stem = original.filename.replace(/\.[^.]+$/, '');
        background.push({ original, transparent: { bytes: out, filename: `${stem}-transparent.png`, mime: 'image/png', kind: 'image' } });
      }
    }
    return { promptId: id, files, attempts, ...(background ? { background } : {}) };
  } finally {
    ws.close();
  }
}

/** Deletes a pending job or interrupts a running one. The app decides when to call it. */
export async function cancelJob(cfg: ComfyConfig, promptId: string, opts: { abortSignal?: AbortSignal } = {}): Promise<'deleted' | 'interrupted' | 'not-found'> {
  if (typeof promptId !== 'string' || !promptId) throw configError('promptId is required.');
  const q = await getQueue(cfg, opts);
  if (q.pending.includes(promptId)) {
    await deleteQueued(cfg, [promptId], opts);
    return 'deleted';
  }
  if (q.running.includes(promptId)) {
    await interrupt(cfg, promptId, opts);
    return 'interrupted';
  }
  return 'not-found';
}

/** A fresh client ID for apps that don't keep one per user. */
export function newClientId(): string {
  return randomUUID();
}
