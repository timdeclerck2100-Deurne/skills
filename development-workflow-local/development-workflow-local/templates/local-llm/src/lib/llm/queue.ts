// Shared local-LLM module. DO NOT EDIT in a project.
// One request at a time per model server (risk level default); LLM_MAX_PARALLEL raises it.
// In-process by default. An app that runs model calls from several processes (e.g. a web server and
// a worker) plugs its own app-wide lock in through the central `admission` setting, which replaces
// this queue (never stacked on it).

import type { LlmConfig } from './config';

interface Queue {
  active: number;
  /** FIFO; a waiter is woken with the slot already handed over to it. */
  waiting: (() => void)[];
}

const queues = new Map<string, Queue>();

/**
 * One queue per server = per origin (scheme://host:port), whatever path or spelling its URL has.
 * A hostname and its IP address are still two servers: configure one URL per server.
 */
export function serverKey(baseURL: string): string {
  try {
    const u = new URL(baseURL.trim());
    const port = u.port || (u.protocol === 'https:' ? '443' : '80');
    return `${u.protocol}//${u.hostname.toLowerCase()}:${port}`;
  } catch {
    return baseURL.trim().replace(/\/+$/, '').toLowerCase();
  }
}

function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('Aborted', 'AbortError');
}

/**
 * Waits for a free slot on this server and returns a release function (safe to call more than once).
 * An aborted request is never submitted: it is rejected before queueing and removed while waiting.
 */
export async function acquireSlot(
  baseURL: string,
  max: number,
  signal?: AbortSignal,
  onWaiting?: () => void,
): Promise<() => void> {
  if (signal?.aborted) throw abortError(signal);
  const key = serverKey(baseURL);
  const q = queues.get(key) ?? { active: 0, waiting: [] };
  queues.set(key, q);

  if (q.active < Math.max(1, max) && q.waiting.length === 0) {
    q.active++;
  } else {
    await new Promise<void>((resolve, reject) => {
      const go = () => {
        signal?.removeEventListener('abort', onAbort);
        resolve(); // the slot was handed over by release(): active already counts it
      };
      const onAbort = () => {
        q.waiting = q.waiting.filter((w) => w !== go);
        reject(abortError(signal!));
      };
      // Queue and listen first, then notify: a cancel from inside onWaiting is never missed.
      signal?.addEventListener('abort', onAbort, { once: true });
      q.waiting.push(go);
      notify('onWaiting', onWaiting);
      if (signal?.aborted) onAbort();
    });
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = q.waiting.shift();
    if (next) next(); // hand the slot over directly, so no new request can slip in between
    else q.active--;
  };
}

/**
 * Admission for one request: the app's own `admission` hook when configured (replacing the queue),
 * otherwise the in-process queue. Returns a release function that runs at most once.
 * `signal` is the user's cancel signal only: waiting is never cut short by the request timeout.
 */
export async function admit(
  cfg: LlmConfig,
  signal: AbortSignal | undefined,
  events: { onWaiting?: () => void; onAdmitted?: () => void } = {},
): Promise<() => void> {
  if (signal?.aborted) throw abortError(signal);
  let release: () => void;
  if (cfg.admission) {
    const external = await cfg.admission(
      { key: serverKey(cfg.baseURL), baseURL: cfg.baseURL, waiting: () => notify('onWaiting', events.onWaiting) },
      signal ?? new AbortController().signal,
    );
    let done = false;
    release = () => {
      if (done) return;
      done = true;
      external();
    };
  } else {
    release = await acquireSlot(cfg.baseURL, cfg.maxParallelRequests, signal, events.onWaiting);
  }
  // Notification can't strand admission: callback errors are contained, and a cancel that happened
  // while admission was granted (or inside onAdmitted) gives it back before anything is sent.
  if (!signal?.aborted) notify('onAdmitted', events.onAdmitted);
  if (signal?.aborted) {
    release();
    throw abortError(signal);
  }
  return release;
}

/** Runs an app notification callback; its errors never affect admission (logged without details). */
function notify(name: string, cb?: () => void): void {
  if (!cb) return;
  try {
    cb();
  } catch (e) {
    console.warn(`[llm] ${name} callback failed (${e instanceof Error ? e.name : 'error'})`);
  }
}

/**
 * Migration only: lets code that still calls the model server itself share the module's queue,
 * so old and new callers never run at the same time. Remove its uses when the migration is done.
 */
export async function withModelServerSlot<T>(
  baseURL: string,
  fn: () => Promise<T>,
  opts: { signal?: AbortSignal; maxParallel?: number } = {},
): Promise<T> {
  const release = await acquireSlot(baseURL, opts.maxParallel ?? 1, opts.signal);
  try {
    return await fn();
  } finally {
    release();
  }
}
