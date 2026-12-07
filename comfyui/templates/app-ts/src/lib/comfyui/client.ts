// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
//
// The ComfyUI Server API: upload, queue, history, queue state, download, interrupt, delete, progress.
// Every failure is a content-free ComfyError (errors.ts); a cancel is an AbortError.

import { DEFAULT_REQUEST_TIMEOUT_MS, endpointOf, type ComfyConfig } from './config';
import { abortError, ComfyError, httpError, isAbortError } from './errors';
import type { ComfyGraph } from './workflows/template';

export interface CallOptions {
  abortSignal?: AbortSignal;
}

export interface OutputFile {
  filename: string;
  subfolder: string;
  type: string;
}

export interface HistoryEntry {
  status?: { status_str?: string; completed?: boolean; messages?: unknown[] };
  outputs?: Record<string, Record<string, unknown>>;
}

async function request(cfg: ComfyConfig, path: string, init: RequestInit, opts: CallOptions = {}): Promise<Response> {
  const base = endpointOf(cfg);
  if (opts.abortSignal?.aborted) throw abortError();
  const timeout = AbortSignal.timeout(cfg.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);
  const signal = opts.abortSignal ? AbortSignal.any([opts.abortSignal, timeout]) : timeout;
  const doFetch = cfg.fetch ?? globalThis.fetch;
  let res: Response;
  try {
    res = await doFetch(`${base}${path}`, { ...init, signal, redirect: 'error' });
  } catch (e) {
    if (opts.abortSignal?.aborted) throw abortError();
    if (e instanceof ComfyError) throw e;
    // connection refused or reset, DNS failure, request timeout: all transient
    throw new ComfyError('unavailable');
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw httpError(res.status);
  }
  return res;
}

async function readJson(res: Response, opts: CallOptions, code: 'rejected' | 'unavailable' = 'unavailable'): Promise<unknown> {
  try {
    return await res.json();
  } catch (e) {
    if (opts.abortSignal?.aborted || isAbortError(e)) throw abortError();
    // body cut off or not JSON: treat like a broken connection (transient) unless the caller says otherwise
    throw new ComfyError(code);
  }
}

/** POST /upload/image. Returns the name to put into a LoadImage node (`subfolder/name`). */
export async function uploadImage(
  cfg: ComfyConfig,
  bytes: Uint8Array,
  name: string,
  opts: CallOptions & { subfolder?: string } = {},
): Promise<string> {
  const form = new FormData();
  form.set('type', 'input');
  form.set('subfolder', opts.subfolder ?? 'comfyui-app');
  form.set('overwrite', 'true');
  form.set('image', new Blob([new Uint8Array(bytes)], { type: mimeOf(name) }), name);
  const res = await request(cfg, '/upload/image', { method: 'POST', body: form }, opts);
  const body = (await readJson(res, opts)) as { name?: unknown; subfolder?: unknown } | null;
  if (!body || typeof body.name !== 'string' || !body.name) throw new ComfyError('rejected');
  const sub = typeof body.subfolder === 'string' ? body.subfolder : '';
  return sub ? `${sub}/${body.name}` : body.name;
}

/** POST /prompt. A 400 or a body without prompt_id or with node_errors is 'rejected'. */
export async function queuePrompt(cfg: ComfyConfig, graph: ComfyGraph, clientId: string, opts: CallOptions = {}): Promise<string> {
  let res: Response;
  try {
    res = await request(
      cfg,
      '/prompt',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: graph, client_id: clientId }) },
      opts,
    );
  } catch (e) {
    if (e instanceof ComfyError && e.code === 'http' && e.status === 400) throw new ComfyError('rejected');
    throw e;
  }
  const body = (await readJson(res, opts, 'rejected')) as { prompt_id?: unknown; node_errors?: unknown } | null;
  const nodeErrors = body?.node_errors;
  if (nodeErrors && typeof nodeErrors === 'object' && Object.keys(nodeErrors).length) throw new ComfyError('rejected');
  if (!body || typeof body.prompt_id !== 'string' || !body.prompt_id) throw new ComfyError('rejected');
  return body.prompt_id;
}

/** GET /history/{id}: the entry once the job has finished (success or error), else null. */
export async function getHistory(cfg: ComfyConfig, promptId: string, opts: CallOptions = {}): Promise<HistoryEntry | null> {
  const res = await request(cfg, `/history/${encodeURIComponent(promptId)}`, { method: 'GET' }, opts);
  const body = (await readJson(res, opts)) as Record<string, unknown> | null;
  const entry = body && typeof body === 'object' ? body[promptId] : undefined;
  return entry && typeof entry === 'object' ? (entry as HistoryEntry) : null;
}

/** GET /queue: prompt IDs that are running and pending. */
export async function getQueue(cfg: ComfyConfig, opts: CallOptions = {}): Promise<{ running: string[]; pending: string[] }> {
  const res = await request(cfg, '/queue', { method: 'GET' }, opts);
  const body = (await readJson(res, opts)) as { queue_running?: unknown; queue_pending?: unknown } | null;
  const ids = (list: unknown) =>
    Array.isArray(list) ? list.map((item) => (Array.isArray(item) ? item[1] : undefined)).filter((id): id is string => typeof id === 'string') : [];
  return { running: ids(body?.queue_running), pending: ids(body?.queue_pending) };
}

/** GET /view: the bytes of one output file. */
export async function downloadOutput(cfg: ComfyConfig, file: OutputFile, opts: CallOptions = {}): Promise<Uint8Array> {
  const q = new URLSearchParams({ filename: file.filename, subfolder: file.subfolder ?? '', type: file.type ?? 'output' });
  const res = await request(cfg, `/view?${q}`, { method: 'GET' }, opts);
  try {
    return new Uint8Array(await res.arrayBuffer());
  } catch (e) {
    if (opts.abortSignal?.aborted || isAbortError(e)) throw abortError();
    throw new ComfyError('unavailable');
  }
}

/** POST /interrupt: stops the running job (only this prompt ID when the server supports it). */
export async function interrupt(cfg: ComfyConfig, promptId?: string, opts: CallOptions = {}): Promise<void> {
  const body = promptId ? JSON.stringify({ prompt_id: promptId }) : '{}';
  const res = await request(cfg, '/interrupt', { method: 'POST', headers: { 'content-type': 'application/json' }, body }, opts);
  await res.body?.cancel().catch(() => {});
}

/** POST /queue { delete }: removes pending jobs. */
export async function deleteQueued(cfg: ComfyConfig, promptIds: string[], opts: CallOptions = {}): Promise<void> {
  const res = await request(
    cfg,
    '/queue',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ delete: promptIds }) },
    opts,
  );
  await res.body?.cancel().catch(() => {});
}

/** GET /object_info: node classes and their input options (capability checks). */
export async function getObjectInfo(cfg: ComfyConfig, opts: CallOptions = {}): Promise<Record<string, unknown>> {
  const res = await request(cfg, '/object_info', { method: 'GET' }, opts);
  const body = await readJson(res, opts);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ComfyError('unavailable');
  return body as Record<string, unknown>;
}

export interface ProgressHandlers {
  onRunning?: () => void;
  onProgress?: (p: { value: number; max: number }) => void;
}

/**
 * Optional WebSocket progress for one prompt ID (Node 22+ global WebSocket). Never fails: when the
 * socket can't open or breaks, progress simply stops; polling stays authoritative.
 */
export function watchProgress(cfg: ComfyConfig, clientId: string, promptId: string, handlers: ProgressHandlers): { close(): void } {
  const WS = (globalThis as { WebSocket?: typeof WebSocket }).WebSocket;
  if (!WS) return { close() {} };
  let ws: WebSocket | undefined;
  try {
    const url = new URL(`${endpointOf(cfg)}/ws`);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('clientId', clientId);
    ws = new WS(url);
  } catch {
    return { close() {} };
  }
  const safe = (fn: () => void) => {
    try {
      fn();
    } catch {
      // a hook error never breaks the watcher
    }
  };
  ws.addEventListener('message', (ev) => {
    if (typeof ev.data !== 'string') return; // binary preview frames
    let msg: { type?: string; data?: Record<string, unknown> };
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    const data = msg.data ?? {};
    if (data.prompt_id !== promptId) return;
    if (msg.type === 'execution_start' || (msg.type === 'executing' && data.node)) safe(() => handlers.onRunning?.());
    if (msg.type === 'progress' && typeof data.value === 'number' && typeof data.max === 'number') {
      const p = { value: data.value, max: data.max };
      safe(() => handlers.onRunning?.());
      safe(() => handlers.onProgress?.(p));
    }
  });
  ws.addEventListener('error', () => {});
  return {
    close() {
      try {
        ws?.close();
      } catch {
        // already closed
      }
    },
  };
}

export function mimeOf(name: string): string {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  return (
    { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', mp3: 'audio/mpeg' } as Record<string, string>
  )[ext] ?? 'application/octet-stream';
}
