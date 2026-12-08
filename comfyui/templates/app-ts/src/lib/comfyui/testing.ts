// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
//
// Test helpers: import from '@/lib/comfyui/testing' (tests and local smoke checks only).
// startComfyStubServer is a small ComfyUI stand-in (HTTP + WebSocket) for unit tests and for
// pointing the app's ComfyUI endpoint setting at during browser checks without a GPU.

import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { crc32, deflateSync } from 'node:zlib';
import type { ComfyGraph } from './workflows/template';

export type StubRoute = 'upload' | 'prompt' | 'history' | 'queue' | 'view' | 'object_info' | 'interrupt' | 'delete';
/** An HTTP status to answer with, 'reset' to drop the connection, or 'bad-json' for a 200 with a broken body. */
export type StubFailure = number | 'reset' | 'bad-json';

export interface StubJobPlan {
  /** History polls until the job is done; default 2 (first poll: running). */
  polls?: number;
  /** 'success' (default), 'error', 'error-transient' (connection-like message) or 'vanish' (forgotten by the server). */
  outcome?: 'success' | 'error' | 'error-transient' | 'vanish';
  /** History outputs; default derived from the graph's Save nodes. */
  outputs?: Record<string, Record<string, unknown>>;
}

export interface StubOptions {
  /** Called per queued graph; may reject it or plan its run. */
  onPrompt?: (graph: ComfyGraph, index: number) => StubJobPlan | { reject: 'node_errors' | 'no-id' | 400 } | void;
  /** /view bytes by filename; default a valid PNG / MP4 / MP3 by extension. */
  files?: Record<string, Uint8Array>;
  /** /object_info answer; default {}. */
  objectInfo?: Record<string, unknown>;
  /** WebSocket: true (default) or 'refuse'. */
  ws?: true | 'refuse';
}

export interface StubJob {
  id: string;
  graph: ComfyGraph;
  clientId: string;
  state: 'pending' | 'running' | 'done' | 'gone' | 'deleted' | 'interrupted';
  polls: number;
  plan: StubJobPlan;
}

export interface StubRequestLog {
  method: string;
  path: string;
  route: StubRoute | 'ws' | 'other';
}

export interface ComfyStub {
  url: string;
  requests: StubRequestLog[];
  jobs: StubJob[];
  uploads: { name: string; subfolder: string; size: number }[];
  /** The next `count` requests to `route` fail with `failure`. */
  failNext(route: StubRoute, count: number, failure: StubFailure): void;
  count(route: StubRoute | 'ws'): number;
  close(): Promise<void>;
}

/** A valid RGBA PNG; `pixel(x, y)` gives [r, g, b, a]. */
export function makePng(width: number, height: number, pixel: (x: number, y: number) => [number, number, number, number] = () => [200, 120, 80, 255]): Uint8Array {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = pixel(x, y);
      raw.set([r, g, b, a], y * (width * 4 + 1) + 1 + x * 4);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return new Uint8Array(
    Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]),
  );
}

export const STUB_MP4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0, 0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x31]);
export const STUB_MP3 = new Uint8Array([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0]);

function defaultOutputs(graph: ComfyGraph, id: string): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [nodeId, node] of Object.entries(graph)) {
    if (node.class_type === 'SaveImage') {
      out[nodeId] = {
        images: [
          { filename: `img_${id}_${nodeId}.png`, subfolder: 'out', type: 'output' },
          { filename: `preview_${id}.png`, subfolder: '', type: 'temp' },
        ],
      };
    } else if (node.class_type === 'SaveVideo') {
      out[nodeId] = { images: [{ filename: `vid_${id}.mp4`, subfolder: 'LTX-I2V', type: 'output' }], animated: [true] };
    } else if (node.class_type === 'SaveAudioAdvanced') {
      out[nodeId] = { audio: [{ filename: `song_${id}.mp3`, subfolder: 'audio', type: 'output' }] };
    }
  }
  return out;
}

function defaultFile(name: string): Uint8Array | undefined {
  if (name.endsWith('.png')) return makePng(4, 4);
  if (name.endsWith('.mp4')) return STUB_MP4;
  if (name.endsWith('.mp3')) return STUB_MP3;
  return undefined;
}

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function wsFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : (() => {
    const b = Buffer.alloc(10);
    b[0] = 0x81;
    b[1] = 127;
    b.writeBigUInt64BE(BigInt(n), 2);
    return b;
  })();
  return Buffer.concat([head, payload]);
}

export async function startComfyStubServer(opts: StubOptions = {}): Promise<ComfyStub> {
  const jobs: StubJob[] = [];
  const requests: StubRequestLog[] = [];
  const uploads: ComfyStub['uploads'] = [];
  const failures: { route: StubRoute; left: number; failure: StubFailure }[] = [];
  const sockets = new Map<Socket, string>();
  const all = new Set<Socket>();

  const broadcast = (clientId: string, msg: unknown) => {
    for (const [s, id] of sockets) if (id === clientId && !s.destroyed) s.write(wsFrame(JSON.stringify(msg)));
  };

  const routeOf = (method: string, p: string): StubRoute | 'other' => {
    if (method === 'POST' && p === '/upload/image') return 'upload';
    if (method === 'POST' && p === '/prompt') return 'prompt';
    if (method === 'GET' && p.startsWith('/history/')) return 'history';
    if (method === 'GET' && p === '/queue') return 'queue';
    if (method === 'POST' && p === '/queue') return 'delete';
    if (method === 'GET' && p === '/view') return 'view';
    if (method === 'GET' && p === '/object_info') return 'object_info';
    if (method === 'POST' && p === '/interrupt') return 'interrupt';
    return 'other';
  };

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  const readBody = (req: IncomingMessage) =>
    new Promise<Buffer>((resolve) => {
      const parts: Buffer[] = [];
      req.on('data', (c: Buffer) => parts.push(c));
      req.on('end', () => resolve(Buffer.concat(parts)));
    });

  const advance = (job: StubJob) => {
    if (job.state === 'pending' || job.state === 'running') {
      job.polls++;
      const total = job.plan.polls ?? 2;
      if (job.plan.outcome === 'vanish') {
        job.state = 'gone';
        return;
      }
      if (job.polls >= total) {
        job.state = 'done';
        broadcast(job.clientId, { type: 'progress', data: { value: 2, max: 2, prompt_id: job.id } });
        broadcast(job.clientId, { type: 'executing', data: { node: null, prompt_id: job.id } });
      } else if (job.state === 'pending') {
        job.state = 'running';
        broadcast(job.clientId, { type: 'execution_start', data: { prompt_id: job.id } });
        broadcast(job.clientId, { type: 'progress', data: { value: 1, max: 2, prompt_id: job.id } });
      }
    }
  };

  const historyEntry = (job: StubJob) => {
    if (job.plan.outcome === 'error' || job.plan.outcome === 'error-transient') {
      const message = job.plan.outcome === 'error' ? 'CUDA out of memory. Tried to allocate 512.00 MiB: secret prompt text' : 'Connection reset by peer (ECONNRESET)';
      return {
        status: { status_str: 'error', completed: false, messages: [['execution_error', { prompt_id: job.id, exception_message: message }]] },
        outputs: {},
      };
    }
    return { status: { status_str: 'success', completed: true, messages: [] }, outputs: job.plan.outputs ?? defaultOutputs(job.graph, job.id) };
  };

  const server = createServer(async (req, res) => {
    const u = new URL(req.url ?? '/', 'http://stub');
    const route = routeOf(req.method ?? 'GET', u.pathname);
    requests.push({ method: req.method ?? 'GET', path: u.pathname + u.search, route });
    const body = await readBody(req);
    if (route !== 'other') {
      const f = failures.find((x) => x.route === route && x.left > 0);
      if (f) {
        f.left--;
        if (f.failure === 'reset') return void req.socket.destroy();
        if (f.failure === 'bad-json') {
          res.writeHead(200, { 'content-type': 'application/json' });
          return void res.end('{"broken');
        }
        return json(res, f.failure, { error: 'stub failure with server details' });
      }
    }
    switch (route) {
      case 'upload': {
        const form = await new Response(new Uint8Array(body), { headers: { 'content-type': req.headers['content-type'] ?? '' } }).formData();
        const file = form.get('image');
        const subfolder = String(form.get('subfolder') ?? '');
        const name = file && typeof file === 'object' ? (file as File).name : 'upload.png';
        uploads.push({ name, subfolder, size: file && typeof file === 'object' ? (file as File).size : 0 });
        return json(res, 200, { name, subfolder, type: 'input' });
      }
      case 'prompt': {
        const payload = JSON.parse(body.toString('utf8')) as { prompt: ComfyGraph; client_id: string };
        const plan = opts.onPrompt?.(payload.prompt, jobs.length) ?? {};
        if ('reject' in plan) {
          if (plan.reject === 400) return json(res, 400, { error: { message: 'invalid prompt' }, node_errors: { '1': {} } });
          if (plan.reject === 'no-id') return json(res, 200, { number: 1 });
          return json(res, 200, { prompt_id: 'x', number: 1, node_errors: { '95': { errors: ['bad'] } } });
        }
        const id = `p-${jobs.length + 1}`;
        jobs.push({ id, graph: payload.prompt, clientId: payload.client_id, state: 'pending', polls: 0, plan });
        return json(res, 200, { prompt_id: id, number: jobs.length, node_errors: {} });
      }
      case 'history': {
        const id = decodeURIComponent(u.pathname.slice('/history/'.length));
        const job = jobs.find((j) => j.id === id);
        if (!job) return json(res, 200, {});
        advance(job);
        if (job.state === 'done') return json(res, 200, { [id]: historyEntry(job) });
        return json(res, 200, {});
      }
      case 'queue': {
        const row = (j: StubJob, i: number) => [i, j.id, {}, { client_id: j.clientId }, []];
        return json(res, 200, {
          queue_running: jobs.filter((j) => j.state === 'running').map(row),
          queue_pending: jobs.filter((j) => j.state === 'pending').map(row),
        });
      }
      case 'delete': {
        const ids = (JSON.parse(body.toString('utf8') || '{}') as { delete?: string[] }).delete ?? [];
        for (const j of jobs) if (ids.includes(j.id) && j.state === 'pending') j.state = 'deleted';
        return json(res, 200, {});
      }
      case 'interrupt': {
        const id = (JSON.parse(body.toString('utf8') || '{}') as { prompt_id?: string }).prompt_id;
        for (const j of jobs) if (j.state === 'running' && (!id || j.id === id)) j.state = 'interrupted';
        return json(res, 200, {});
      }
      case 'view': {
        const name = u.searchParams.get('filename') ?? '';
        const bytes = opts.files?.[name] ?? defaultFile(name);
        if (!bytes) return json(res, 404, {});
        res.writeHead(200, { 'content-type': 'application/octet-stream' });
        return void res.end(Buffer.from(bytes));
      }
      case 'object_info':
        return json(res, 200, opts.objectInfo ?? {});
      default:
        return json(res, 404, {});
    }
  });

  server.on('connection', (s) => {
    all.add(s);
    s.on('close', () => all.delete(s));
  });
  server.on('upgrade', (req, socket: Socket) => {
    const u = new URL(req.url ?? '/', 'http://stub');
    requests.push({ method: 'GET', path: u.pathname + u.search, route: 'ws' });
    const key = req.headers['sec-websocket-key'];
    if (opts.ws === 'refuse' || u.pathname !== '/ws' || typeof key !== 'string') {
      socket.destroy();
      return;
    }
    const accept = createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sockets.set(socket, u.searchParams.get('clientId') ?? '');
    socket.on('data', (d: Buffer) => {
      if ((d[0] & 0x0f) === 0x8) socket.end(Buffer.from([0x88, 0]));
    });
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    socket.write(wsFrame(JSON.stringify({ type: 'status', data: { status: { exec_info: { queue_remaining: 0 } }, sid: 'stub' } })));
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    jobs,
    uploads,
    failNext(route, count, failure) {
      failures.push({ route, left: count, failure });
    },
    count(route) {
      return requests.filter((r) => r.route === route).length;
    },
    close() {
      for (const s of all) s.destroy();
      for (const s of sockets.keys()) s.destroy();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
