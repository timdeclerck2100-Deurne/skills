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
  capabilityProblems,
  checkCapabilities,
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
import { startComfyStubServer, type ComfyStub } from '@/lib/comfyui/testing';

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
