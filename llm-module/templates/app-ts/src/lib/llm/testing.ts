// Shared local-LLM module. DO NOT EDIT in a project. Tests and stub servers only; never import from app code.
//
// Unit tests: stub the HTTP boundary, never the `ai` package or this module:
//
//   const stub = createLlmStub(['{"title":"A","ideas":[]}']);
//   configureLlm(() => ({ ...stubConfig, fetch: stub.fetch }));
//   afterEach(resetLlmConfig);
//
// Browser and smoke checks without a live model: startLlmStubServer() and point the app's
// model server setting at its URL (skill → Test the real app).

import http from 'node:http';
import { DEFAULTS, type LlmConfig } from './config';

/** A reply: the answer text, or an object to simulate a cut-off answer or an HTTP error. */
export type ReplyValue = string | { text?: string; finishReason?: 'stop' | 'length' | 'content_filter'; status?: number };
type Reply = ReplyValue | ((request: StubRequest, index: number) => ReplyValue);

export interface StubRequest {
  url: string;
  body: Record<string, unknown>;
  /** Request headers, lower-case names (e.g. authorization). */
  headers: Record<string, string>;
}

export const STUB_MODEL = 'stub-model';

/** Config for tests; add `fetch: stub.fetch`. Uses the project's real prompts/ folder. */
export const stubConfig: LlmConfig = {
  ...DEFAULTS,
  baseURL: 'http://llm-stub.invalid/v1',
  model: STUB_MODEL,
};

/**
 * Replies are used in order (the last one repeats). A reply is the assistant's answer text;
 * for structured tasks, the JSON text.
 */
export function createLlmStub(replies: Reply[] | Reply, opts: { requireApiKey?: string } = {}) {
  const list = Array.isArray(replies) ? replies : [replies];
  const requests: StubRequest[] = [];

  const respond = (url: string, bodyText: string, headers: Record<string, string> = {}): { status: number; type: string; body: string } => {
    if (opts.requireApiKey && headers.authorization !== `Bearer ${opts.requireApiKey}`) {
      return { status: 401, type: 'application/json', body: JSON.stringify({ error: { message: 'Invalid API Key' } }) };
    }
    if (url.endsWith('/models')) {
      return { status: 200, type: 'application/json', body: JSON.stringify({ data: [{ id: STUB_MODEL }] }) };
    }
    const body = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
    const req = { url, body, headers };
    requests.push(req);
    const i = requests.length - 1;
    const reply = list[Math.min(i, list.length - 1)];
    const value = typeof reply === 'function' ? reply(req, i) : reply;
    const r = typeof value === 'string' ? { text: value } : value;
    if (r.status && r.status >= 400) {
      return { status: r.status, type: 'application/json', body: JSON.stringify({ error: { message: r.text ?? `HTTP ${r.status}` } }) };
    }
    const text = r.text ?? '';
    const finish = r.finishReason ?? 'stop';
    return body.stream
      ? { status: 200, type: 'text/event-stream', body: sse(text, finish) }
      : { status: 200, type: 'application/json', body: JSON.stringify(completion(text, finish)) };
  };

  const stubFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => (headers[key] = value));
    const r = respond(url, typeof init?.body === 'string' ? init.body : '', headers);
    return new Response(r.body, { status: r.status, headers: { 'content-type': r.type } });
  };

  return { fetch: stubFetch, requests, respond };
}

/** OpenAI-compatible stub server on 0.0.0.0 (LAN-reachable). Returns its base URL incl. /v1. */
export async function startLlmStubServer(replies: Reply[] | Reply, port = 0, opts: { requireApiKey?: string } = {}) {
  const stub = createLlmStub(replies, opts);
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers[k] = v;
      const r = stub.respond(req.url ?? '', body, headers);
      res.writeHead(r.status, { 'content-type': r.type });
      res.end(r.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '0.0.0.0', resolve));
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  return {
    url: `http://127.0.0.1:${actualPort}/v1`,
    port: actualPort,
    requests: stub.requests,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

function sse(text: string, finish: string): string {
  const base = { id: 'chatcmpl-stub', object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: STUB_MODEL };
  const chunks = [
    { ...base, choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] },
    { ...base, choices: [{ index: 0, delta: {}, finish_reason: finish }], usage: usage(text) },
  ];
  return chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
}

function completion(text: string, finish: string) {
  return {
    id: 'chatcmpl-stub',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: STUB_MODEL,
    choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: finish }],
    usage: usage(text),
  };
}

function usage(text: string) {
  const completion_tokens = Math.ceil(text.length / 4);
  return { prompt_tokens: 50, completion_tokens, total_tokens: 50 + completion_tokens };
}
