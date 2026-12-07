// ComfyUI app module tests (comfyui skill). Copied unchanged; never edited in a project.
// Builders, client, capabilities and the runner, against startComfyStubServer. No live ComfyUI.

import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ComfyError,
  TASK_BUILDERS,
  buildEditOneImage,
  buildImageToVideo,
  buildTextToImage,
  GREENSCREEN_CLAUSE,
  cancelJob,
  capabilityProblems,
  checkCapabilities,
  runJob,
  validateOutput,
  type ComfyJob,
  deleteQueued,
  downloadOutput,
  getHistory,
  getQueue,
  interrupt,
  queuePrompt,
  setOptionalLora,
  sizeFor,
  uploadImage,
  type ComfyConfig,
  type ComfyGraph,
  type ComfyTask,
} from '@/lib/comfyui';
import { makePng, startComfyStubServer, STUB_MP3, STUB_MP4, type ComfyStub } from '@/lib/comfyui/testing';

const FIXTURES = path.resolve('test/fixtures/comfyui');
const fixture = <T>(name: string): T => JSON.parse(readFileSync(path.join(FIXTURES, name), 'utf8')) as T;

interface BuilderCase {
  name: string;
  task: ComfyTask;
  input: Record<string, unknown>;
  expect?: Record<string, Record<string, unknown>>;
}

function withNow(input: Record<string, unknown>) {
  return typeof input.now === 'string' ? { ...input, now: new Date(input.now) } : input;
}

function build(task: ComfyTask, input: Record<string, unknown>) {
  return (TASK_BUILDERS[task].build as (i: unknown) => ReturnType<typeof buildTextToImage>)(withNow(input));
}

async function expectComfyError(p: Promise<unknown> | (() => unknown), code: string) {
  let err: unknown;
  try {
    await (typeof p === 'function' ? p() : p);
  } catch (e) {
    err = e;
  }
  expect(err, `expected ComfyError(${code})`).toBeInstanceOf(ComfyError);
  expect((err as ComfyError).code).toBe(code);
  return err as ComfyError;
}

describe('module copy', () => {
  it('every skill-owned file matches MANIFEST.json (copied unchanged)', () => {
    const manifest = JSON.parse(readFileSync('src/lib/comfyui/MANIFEST.json', 'utf8')) as { files: Record<string, string> };
    expect(Object.keys(manifest.files).length).toBeGreaterThan(10);
    for (const [file, sha] of Object.entries(manifest.files)) {
      const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
      expect(actual, file).toBe(sha);
    }
  });
});

describe('builders (shared fixtures, design 6.2)', () => {
  const { cases, errors } = fixture<{ cases: BuilderCase[]; errors: BuilderCase[] }>('builders.json');

  for (const c of cases) {
    it(c.name, () => {
      const built = build(c.task, c.input);
      for (const [node, inputs] of Object.entries(c.expect ?? {})) {
        expect(built.graph[node], `node ${node}`).toBeDefined();
        for (const [k, v] of Object.entries(inputs)) expect(built.graph[node].inputs[k], `${node}.${k}`).toEqual(v);
      }
      expect(JSON.stringify(built.graph)).not.toMatch(/<[^<>"]*>/);
    });
  }

  for (const c of errors) {
    it(`rejects: ${c.name}`, async () => {
      await expectComfyError(() => build(c.task, c.input), 'config');
    });
  }

  it('returns the output selector and kind per task', () => {
    const img = buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1', seed: 1 });
    expect(img.expectedKind).toBe('image');
    expect(img.outputSelector).toMatchObject({ kind: 'image', classTypes: ['SaveImage'], type: 'output' });
    const vid = buildImageToVideo({ prompt: 'x', durationSeconds: 2, seed: 1, image: 'a.png' });
    expect(vid.outputSelector).toMatchObject({ kind: 'video', nodes: ['75'], extensions: ['.mp4'] });
    expect(build('MUSIC_GENERATION', { style: 'x', lyrics: '', seed: 1 }).outputSelector).toMatchObject({ kind: 'audio', nodes: ['10'], extensions: ['.mp3'] });
  });

  it('picks a random seed when none is given', () => {
    const a = buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1' });
    expect(Number.isInteger(a.graph['106'].inputs.seed)).toBe(true);
  });

  it('never changes the workflow file on disk', () => {
    const before = readFileSync('src/lib/comfyui/workflows/flux-image-edit.json', 'utf8');
    buildEditOneImage({ prompt: 'image 1', aspectRatio: '1:1', seed: 1, images: ['a.png'], useLora: false });
    expect(readFileSync('src/lib/comfyui/workflows/flux-image-edit.json', 'utf8')).toBe(before);
  });

  it('sizes come from the approved table only', () => {
    expect(sizeFor('9:16')).toEqual({ width: 752, height: 1328 });
    expect(() => sizeFor('toString')).toThrow(ComfyError);
  });
});

describe('workflow placeholders', () => {
  let dir: string;
  const original = process.env.COMFY_WORKFLOWS_DIR;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'comfy-wf-'));
    process.env.COMFY_WORKFLOWS_DIR = dir;
  });
  afterEach(() => {
    if (original === undefined) delete process.env.COMFY_WORKFLOWS_DIR;
    else process.env.COMFY_WORKFLOWS_DIR = original;
  });
  const flux = () => readFileSync('src/lib/comfyui/workflows/flux.json', 'utf8');

  it('an unknown <...> left in the template is fatal', async () => {
    writeFileSync(path.join(dir, 'flux.json'), flux().replace('"euler"', '"<sampler>"'));
    const e = await expectComfyError(() => buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1', seed: 1 }), 'config');
    expect(e.message).toContain('unresolved placeholder');
  });

  it('a missing or repeated placeholder is fatal', async () => {
    writeFileSync(path.join(dir, 'flux.json'), flux().replace('<Enter text prompt>', 'fixed'));
    await expectComfyError(() => buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1', seed: 1 }), 'config');
  });

  it('a node that changed class is fatal', async () => {
    writeFileSync(path.join(dir, 'flux.json'), flux().replace('"KSampler"', '"KSamplerAdvanced"'));
    await expectComfyError(() => buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1', seed: 1 }), 'config');
  });
});

describe('LoRA bypass', () => {
  it('rewires every consumer to the upstream model and keeps the node', () => {
    const g: ComfyGraph = {
      '1': { class_type: 'UNETLoader', inputs: {} },
      '2': { class_type: 'LoraLoaderModelOnly', inputs: { model: ['1', 0] } },
      '3': { class_type: 'KSampler', inputs: { model: ['2', 0] } },
      '4': { class_type: 'CFGGuider', inputs: { model: ['2', 0] } },
    };
    setOptionalLora(g, '2', false);
    expect(g['3'].inputs.model).toEqual(['1', 0]);
    expect(g['4'].inputs.model).toEqual(['1', 0]);
    expect(g['2']).toBeDefined();
  });

  it('enabled leaves the graph untouched; wrong node or no consumer is a config error', async () => {
    const g: ComfyGraph = { '2': { class_type: 'LoraLoaderModelOnly', inputs: { model: ['1', 0] } }, '3': { class_type: 'X', inputs: {} } };
    const copy = structuredClone(g);
    setOptionalLora(g, '2', true);
    expect(g).toEqual(copy);
    await expectComfyError(() => setOptionalLora(g, '3', false), 'config');
    await expectComfyError(() => setOptionalLora(g, '2', false), 'config');
  });

  it('LTX: useLora false bypasses only node 184; node 132 stays in the path', () => {
    const { graph } = buildImageToVideo({ prompt: 'x', durationSeconds: 1, seed: 1, image: 'a.png', useLora: false });
    const consumers = Object.values(graph).flatMap((n) => Object.values(n.inputs)).filter((v) => Array.isArray(v) && v[0] === '132');
    expect(consumers.length).toBeGreaterThanOrEqual(2);
    expect(Object.values(graph).some((n) => Object.values(n.inputs).some((v) => Array.isArray(v) && v[0] === '184'))).toBe(false);
  });
});

describe('client', () => {
  let stub: ComfyStub;
  let cfg: ComfyConfig;
  beforeEach(async () => {
    stub = await startComfyStubServer();
    cfg = { endpoint: stub.url, requestTimeoutMs: 2000 };
  });
  afterEach(() => stub.close());

  it('uploads, queues, reads queue and history, downloads', async () => {
    const name = await uploadImage(cfg, new Uint8Array([1, 2, 3]), 'face.png');
    expect(name).toBe('comfyui-app/face.png');
    const built = buildEditOneImage({ prompt: 'image 1', aspectRatio: '1:1', seed: 1, images: [name] });
    const id = await queuePrompt(cfg, built.graph, 'client-1');
    expect(stub.jobs[0].graph['4'].inputs.image).toBe('comfyui-app/face.png');
    expect(await getQueue(cfg)).toEqual({ running: [], pending: [id] });
    expect(await getHistory(cfg, id)).toBeNull();
    expect((await getQueue(cfg)).running).toEqual([id]);
    const entry = await getHistory(cfg, id);
    expect(entry?.status?.status_str).toBe('success');
    const bytes = await downloadOutput(cfg, { filename: `img_${id}_11.png`, subfolder: 'out', type: 'output' });
    expect(bytes[1]).toBe(0x50);
  });

  it('classifies HTTP failures: 5xx, 408, 429 transient; other 4xx final; never the body', async () => {
    for (const [status, transient] of [[500, true], [503, true], [408, true], [429, true], [404, false], [403, false]] as const) {
      stub.failNext('queue', 1, status);
      const e = await expectComfyError(getQueue(cfg), 'http');
      expect(e.status).toBe(status);
      expect(e.transient).toBe(transient);
      expect(e.retryable).toBe(transient);
      expect(e.message).not.toContain('stub failure');
    }
  });

  it('a dropped connection or refused port is unavailable (transient)', async () => {
    stub.failNext('history', 1, 'reset');
    const e = await expectComfyError(getHistory(cfg, 'p-1'), 'unavailable');
    expect(e.transient).toBe(true);
    await expectComfyError(getQueue({ endpoint: 'http://127.0.0.1:1' }), 'unavailable');
  });

  it('a request timeout is unavailable', async () => {
    const slow: ComfyConfig = { endpoint: stub.url, requestTimeoutMs: 5, fetch: (u, init) => new Promise((_, rej) => init?.signal?.addEventListener('abort', () => rej(init.signal?.reason))) };
    await expectComfyError(getQueue(slow), 'unavailable');
  });

  it('/prompt: 400, node_errors and a missing prompt_id are rejected (final)', async () => {
    let n = 0;
    await stub.close();
    stub = await startComfyStubServer({ onPrompt: () => ({ reject: ([400, 'node_errors', 'no-id'] as const)[n++] }) });
    cfg = { endpoint: stub.url };
    const g = buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1', seed: 1 }).graph;
    for (let i = 0; i < 3; i++) {
      const e = await expectComfyError(queuePrompt(cfg, g, 'c'), 'rejected');
      expect(e.transient).toBe(false);
    }
  });

  it('a cancel is an AbortError, not a ComfyError', async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(getQueue(cfg, { abortSignal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('interrupts a running job and deletes a pending one', async () => {
    const g = buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1', seed: 1 }).graph;
    const a = await queuePrompt(cfg, g, 'c');
    const b = await queuePrompt(cfg, g, 'c');
    await getHistory(cfg, a); // a → running
    await interrupt(cfg, a);
    await deleteQueued(cfg, [b]);
    expect(stub.jobs.map((j) => j.state)).toEqual(['interrupted', 'deleted']);
  });

  it('refuses endpoints with credentials or other schemes', async () => {
    await expectComfyError(getQueue({ endpoint: 'http://user:pw@host:8188' }), 'config');
    await expectComfyError(getQueue({ endpoint: 'ftp://host' }), 'config');
  });
});

describe('capabilities', () => {
  const info = (extra: Record<string, unknown> = {}) => {
    const base: Record<string, unknown> = {};
    const { graph } = buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1', seed: 1 });
    for (const n of Object.values(graph)) base[n.class_type] = { input: { required: {} } };
    base.UNETLoader = { input: { required: { unet_name: [['flux-2-klein-9b.safetensors']] } } };
    base.CLIPLoader = { input: { required: { clip_name: ['COMBO', { options: ['qwen_3_8b_fp8mixed.safetensors'] }] } } };
    base.VAELoader = { input: { required: { vae_name: [['flux2-vae.safetensors']] } } };
    base.LoraLoaderModelOnly = { input: { required: { lora_name: [[]] } } };
    return { ...base, ...extra };
  };

  it('lists missing node classes and model files from the workflow itself', async () => {
    const stub = await startComfyStubServer({ objectInfo: info() });
    try {
      const problems = await checkCapabilities({ endpoint: stub.url }, 'TEXT_TO_IMAGE', { model: 'flux' });
      expect(problems).toEqual(['Missing model file klein_snofs_v1_4.safetensors (LoraLoaderModelOnly.lora_name).']);
      expect(await checkCapabilities({ endpoint: stub.url }, 'TEXT_TO_IMAGE', { model: 'flux', useLora: false })).toEqual([]);
      const ltx = await checkCapabilities({ endpoint: stub.url }, 'LTX23_IMAGE_TO_VIDEO');
      expect(ltx).toContain('Missing node class UnetLoaderGGUF.');
      expect(ltx.every((p) => !p.includes('probe'))).toBe(true);
    } finally {
      await stub.close();
    }
  });

  it('the LTX model filename is checked against the GGUF loader options', () => {
    const { graph } = buildImageToVideo({ prompt: 'x', durationSeconds: 1, seed: 1, image: 'a.png', model: 'ltx-2.3-22b-dev-Q4_K_M.gguf' });
    const all: Record<string, unknown> = {};
    for (const n of Object.values(graph)) all[n.class_type] = { input: { required: {} } };
    all.UnetLoaderGGUF = { input: { required: { unet_name: [['10Eros_v1-Q4_K_M.gguf']] } } };
    expect(capabilityProblems(graph, ['75'], all)).toEqual(['Missing model file ltx-2.3-22b-dev-Q4_K_M.gguf (UnetLoaderGGUF.unet_name).']);
  });

  it('an unreachable server is an error, not an empty problem list', async () => {
    await expectComfyError(checkCapabilities({ endpoint: 'http://127.0.0.1:1' }, 'MUSIC_GENERATION'), 'unavailable');
  });
});

describe('runner', () => {
  let stub: ComfyStub;
  let cfg: ComfyConfig;
  const fast = { pollMs: 5, retry: { attempts: 3, backoffMs: () => 1 } };
  const t2i = (extra: Partial<ComfyJob> = {}): ComfyJob =>
    ({ task: 'TEXT_TO_IMAGE', build: { model: 'flux', prompt: 'A fox in snow.', aspectRatio: '1:1', seed: 1 }, clientId: 'c1', ...extra }) as ComfyJob;
  const start = async (opts: Parameters<typeof startComfyStubServer>[0] = {}) => {
    stub = await startComfyStubServer(opts);
    cfg = { endpoint: stub.url, requestTimeoutMs: 2000 };
  };
  afterEach(() => stub?.close());

  it('runs a text-to-image job end to end and returns validated bytes', async () => {
    await start();
    const events: string[] = [];
    const r = await runJob(cfg, t2i(), {
      onPromptId: (id) => void events.push(`id:${id}`),
      onStatus: (s) => void events.push(`status:${s}`),
      onAttempt: (n) => void events.push(`attempt:${n}`),
    }, fast);
    expect(r.promptId).toBe('p-1');
    expect(r.files).toHaveLength(1); // the temp preview is not an output
    expect(r.files[0]).toMatchObject({ mime: 'image/png', kind: 'image', filename: 'img_p-1_105.png' });
    expect(r.attempts).toBe(1);
    expect(events.slice(0, 2)).toEqual(['attempt:1', 'id:p-1']);
    expect(events).toContain('status:running');
  });

  it('persists the prompt ID before waiting: the hook runs before any history or queue read', async () => {
    await start();
    let readsAtHook = -1;
    await runJob(cfg, t2i(), {
      onPromptId: async () => {
        await new Promise((r) => setTimeout(r, 20));
        readsAtHook = stub.count('history') + stub.count('queue');
      },
    }, fast);
    expect(readsAtHook).toBe(0);
  });

  it('a failing onPromptId hook stops the run before waiting (the app could not persist)', async () => {
    await start();
    await expect(runJob(cfg, t2i(), { onPromptId: () => { throw new Error('db down'); } }, fast)).rejects.toThrow('db down');
    expect(stub.count('history')).toBe(0);
  });

  it('uploads edit images in role order and builds with the returned names', async () => {
    await start();
    const names: string[][] = [];
    const job = {
      task: 'COMBINE_THREE_IMAGES',
      build: { prompt: 'image 1 image 2 image 3', aspectRatio: '1:1', seed: 1 },
      uploads: [
        { bytes: makePng(2, 2), name: 'a.png' },
        { bytes: makePng(2, 2), name: 'b.png' },
        { bytes: makePng(2, 2), name: 'c.png' },
      ],
      clientId: 'c1',
    } as ComfyJob;
    await runJob(cfg, job, { onUploaded: (n) => void names.push(n) }, fast);
    expect(names).toEqual([['comfyui-app/a.png', 'comfyui-app/b.png', 'comfyui-app/c.png']]);
    const g = stub.jobs[0].graph;
    expect([g['76'].inputs.image, g['81'].inputs.image, g['136'].inputs.image]).toEqual(names[0]);
  });

  it('rejects wrong upload counts and image names inside build before any request', async () => {
    await start();
    await expectComfyError(runJob(cfg, { ...t2i(), uploads: [{ bytes: makePng(1, 1), name: 'x.png' }] } as ComfyJob, {}, fast), 'config');
    await expectComfyError(runJob(cfg, { task: 'EDIT_ONE_IMAGE', build: { prompt: 'image 1', aspectRatio: '1:1' }, clientId: 'c' } as ComfyJob, {}, fast), 'config');
    await expectComfyError(runJob(cfg, { task: 'EDIT_ONE_IMAGE', build: { prompt: 'image 1', aspectRatio: '1:1', images: ['x'] }, uploads: [{ bytes: makePng(1, 1), name: 'x.png' }], clientId: 'c' } as unknown as ComfyJob, {}, fast), 'config');
    await expectComfyError(runJob(cfg, { ...t2i(), clientId: '' }, {}, fast), 'config');
    expect(stub.requests).toHaveLength(0);
  });

  it('resumes from a known prompt ID without uploading or queueing again', async () => {
    await start();
    const first = await runJob(cfg, t2i(), {}, fast);
    const before = { prompt: stub.count('prompt'), upload: stub.count('upload') };
    const again = await runJob(cfg, t2i({ knownPromptId: first.promptId }), { onPromptId: () => { throw new Error('not called'); } }, fast);
    expect(again.promptId).toBe(first.promptId);
    expect(again.files[0].filename).toBe(first.files[0].filename);
    expect({ prompt: stub.count('prompt'), upload: stub.count('upload') }).toEqual(before);
  });

  it('a known ID in neither queue nor history, checked twice, is missing-job (manual retry only)', async () => {
    await start();
    const e = await expectComfyError(runJob(cfg, t2i({ knownPromptId: 'p-unknown' }), {}, fast), 'missing-job');
    expect(e.promptId).toBe('p-unknown');
    expect(e.transient).toBe(false);
    expect(e.retryable).toBe(true);
    expect(stub.count('queue')).toBe(2);
    expect(stub.count('prompt')).toBe(0);
  });

  it('a job the server forgets while running is missing-job, never re-queued', async () => {
    await start({ onPrompt: () => ({ outcome: 'vanish' }) });
    await expectComfyError(runJob(cfg, t2i(), {}, fast), 'missing-job');
    expect(stub.count('prompt')).toBe(1);
  });

  it('retries a failed download only; the job is not rendered again', async () => {
    await start();
    stub.failNext('view', 2, 503);
    const attempts: number[] = [];
    const r = await runJob(cfg, t2i(), { onAttempt: (n, e) => void (e && attempts.push(n)) }, fast);
    expect(r.files).toHaveLength(1);
    expect(r.attempts).toBe(3);
    expect(attempts).toEqual([2, 3]);
    expect(stub.count('prompt')).toBe(1);
    expect(stub.count('view')).toBe(3);
  });

  it('transient retries stop at the limit and keep the prompt ID', async () => {
    await start();
    stub.failNext('history', 5, 'reset');
    const e = await expectComfyError(runJob(cfg, t2i(), {}, { ...fast, retry: { attempts: 2, backoffMs: () => 1 } }), 'unavailable');
    expect(e.promptId).toBe('p-1');
    expect(stub.count('history')).toBe(2);
  });

  it('attempts: 1 means no retry; transient queueing failures are retried before an ID exists', async () => {
    await start();
    stub.failNext('prompt', 1, 502);
    await expectComfyError(runJob(cfg, t2i(), {}, { ...fast, retry: { attempts: 1 } }), 'http');
    stub.failNext('prompt', 1, 502);
    const r = await runJob(cfg, t2i(), {}, fast);
    expect(r.attempts).toBe(2);
  });

  it('final errors fail at once: rejected, execution, no-output, invalid-output', async () => {
    await start({ onPrompt: () => ({ reject: 'node_errors' }) });
    await expectComfyError(runJob(cfg, t2i(), {}, fast), 'rejected');
    expect(stub.count('prompt')).toBe(1);
    await stub.close();

    await start({ onPrompt: () => ({ outcome: 'error' }) });
    const ex = await expectComfyError(runJob(cfg, t2i(), {}, fast), 'execution');
    expect(ex.transient).toBe(false);
    expect(ex.message).not.toContain('secret');
    await stub.close();

    await start({ onPrompt: () => ({ outcome: 'error-transient' }) });
    const ext = await expectComfyError(runJob(cfg, t2i(), {}, fast), 'execution');
    expect(ext.transient).toBe(true);
    expect(stub.count('prompt')).toBe(1); // never re-queued automatically
    await stub.close();

    await start({ onPrompt: () => ({ outputs: { '105': { images: [{ filename: 'x.mp3', subfolder: '', type: 'output' }] } } }) });
    await expectComfyError(runJob(cfg, t2i(), {}, fast), 'no-output');
    await stub.close();

    await start({ files: { 'img_p-1_105.png': new Uint8Array([1, 2, 3]) } });
    await expectComfyError(runJob(cfg, t2i(), {}, fast), 'invalid-output');
    expect(stub.count('view')).toBe(1);
  });

  it('wait-limit keeps the prompt ID for a later resume', async () => {
    await start({ onPrompt: () => ({ polls: 1000 }) });
    const e = await expectComfyError(runJob(cfg, t2i(), {}, { ...fast, waitLimitMs: 30 }), 'wait-limit');
    expect(e.promptId).toBe('p-1');
    expect(e.transient).toBe(true);
  });

  it('video and music: selects the mp4 of node 75 and the mp3 of node 10; video needs a 600 s limit', async () => {
    await start();
    const video = { task: 'LTX23_IMAGE_TO_VIDEO', build: { prompt: 'She turns.', durationSeconds: 3, seed: 1 }, uploads: [{ bytes: makePng(4, 4), name: 's.png' }], clientId: 'c' } as ComfyJob;
    await expectComfyError(runJob(cfg, video, {}, { ...fast, waitLimitMs: 1000 }), 'config');
    const v = await runJob(cfg, video, {}, fast);
    expect(v.files[0]).toMatchObject({ mime: 'video/mp4', kind: 'video' });
    expect(stub.jobs[0].graph['191'].inputs.image).toBe('comfyui-app/s.png');
    const m = await runJob(cfg, { task: 'MUSIC_GENERATION', build: { style: 'Instrumental, no vocals', lyrics: '[Intro]', seed: 1 }, clientId: 'c' } as ComfyJob, {}, fast);
    expect(m.files[0]).toMatchObject({ mime: 'audio/mpeg', kind: 'audio' });
  });

  it('WebSocket progress reaches the hooks; a refused WebSocket never fails the job', async () => {
    await start();
    const progress: number[] = [];
    await runJob(cfg, t2i(), { onProgress: (p) => void progress.push(p.value) }, { ...fast, pollMs: 40 });
    expect(stub.count('ws')).toBe(1);
    expect(progress.length).toBeGreaterThan(0);
    await stub.close();

    await start({ ws: 'refuse' });
    const statuses: string[] = [];
    const r = await runJob(cfg, t2i(), { onStatus: (s) => void statuses.push(s), onProgress: () => { throw new Error('never'); } }, fast);
    expect(r.files).toHaveLength(1);
    expect(statuses).toContain('running');
  });

  it('abort stops waiting with an AbortError and leaves the job alone', async () => {
    await start({ onPrompt: () => ({ polls: 1000 }) });
    const ac = new AbortController();
    const p = runJob(cfg, t2i(), { onPromptId: () => void setTimeout(() => ac.abort(), 20) }, { ...fast, abortSignal: ac.signal });
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
    expect(stub.jobs[0].state).not.toBe('interrupted');
  });

  it('cancelJob deletes a pending job, interrupts a running one, reports unknown IDs', async () => {
    await start({ onPrompt: () => ({ polls: 1000 }) });
    const g = buildTextToImage({ model: 'flux', prompt: 'x', aspectRatio: '1:1', seed: 1 }).graph;
    const a = await queuePrompt(cfg, g, 'c');
    const b = await queuePrompt(cfg, g, 'c');
    await getHistory(cfg, a);
    expect(await cancelJob(cfg, a)).toBe('interrupted');
    expect(await cancelJob(cfg, b)).toBe('deleted');
    expect(await cancelJob(cfg, 'nope')).toBe('not-found');
  });

  it('greenscreen: the fixed clause is added in code before queueing and ClearFrame runs on the download', async () => {
    const green = makePng(32, 32, (x, y) => (x > 10 && x < 22 && y > 10 && y < 22 ? [200, 60, 60, 255] : [0, 100, 0, 255]));
    await start({ files: { 'img_p-1_105.png': green } });
    const r = await runJob(cfg, t2i({ background: 'greenscreen' }), {}, fast);
    expect(stub.jobs[0].graph['95'].inputs.text).toBe(`A fox in snow. ${GREENSCREEN_CLAUSE}`);
    expect(r.background).toHaveLength(1);
    const t = r.background![0].transparent;
    expect(t).toMatchObject({ filename: 'img_p-1_105-transparent.png', mime: 'image/png' });
    expect(validateOutput('image', t.bytes)).toBe('image/png');
    expect(r.background![0].original.bytes).toEqual(green);
  });

  it('greenscreen without a green backdrop fails with a plain problem; video and music refuse it', async () => {
    await start();
    const e = await expectComfyError(runJob(cfg, t2i({ background: 'greenscreen' }), {}, fast), 'invalid-output');
    expect(e.problems).toEqual(['No green screen detected']);
    await expectComfyError(
      runJob(cfg, { task: 'MUSIC_GENERATION', build: { style: 'x', lyrics: '' }, clientId: 'c', background: 'greenscreen' } as unknown as ComfyJob, {}, fast),
      'config',
    );
  });
});

describe('output validation', () => {
  it('accepts real signatures and refuses empty or foreign bytes', () => {
    expect(validateOutput('image', makePng(3, 2))).toBe('image/png');
    expect(validateOutput('image', makePng(3, 2).slice(0, 10))).toBeNull();
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 4, 0, 6, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
    expect(validateOutput('image', jpeg)).toBe('image/jpeg');
    const webp = new Uint8Array(30);
    webp.set(new TextEncoder().encode('RIFF'), 0);
    webp.set(new TextEncoder().encode('WEBPVP8X'), 8);
    webp[24] = 9;
    webp[27] = 4;
    expect(validateOutput('image', webp)).toBe('image/webp');
    expect(validateOutput('video', STUB_MP4)).toBe('video/mp4');
    expect(validateOutput('audio', STUB_MP3)).toBe('audio/mpeg');
    expect(validateOutput('audio', new Uint8Array([0xff, 0xfb, 0x90]))).toBe('audio/mpeg');
    expect(validateOutput('video', STUB_MP3)).toBeNull();
    expect(validateOutput('audio', new Uint8Array())).toBeNull();
  });
});
