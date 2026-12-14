// Verifies the shared LLM module in this project with a stubbed HTTP boundary. Copied from the skill; do not edit.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkLlmHealth, configureLlm, defineStructuredTask, listModels, messagesSize, renderPrompt, resetLlmConfig, runTask, serverKey, streamChatTask, withModelServerSlot, LlmError, type RejectedAttempt } from '@/lib/llm';
import { describeFailure } from '@/lib/llm/errors';
import type { ModelMessage } from 'ai';
import { z } from 'zod/v4';
import { createLlmStub, stubConfig } from '@/lib/llm/testing';
import { stripPartialReasoning } from '@/lib/llm/reasoning';
import { selfcheckProse, selfcheckStructured } from '@/ai/tasks';

const use = (stub: { fetch: typeof fetch }, extra: Partial<typeof stubConfig> = {}) =>
  configureLlm(() => ({ ...stubConfig, ...extra, fetch: stub.fetch }));
afterEach(resetLlmConfig);

const ideas = (n: number, pitchWords = 15) =>
  JSON.stringify({
    title: 'Garden apps',
    ideas: Array.from({ length: n }, (_, i) => ({ name: `Idea ${i}`, pitch: Array(pitchWords).fill('word').join(' ') })),
  });

describe('shared LLM module', () => {
  it('sends only the central output limit and thinking budget', async () => {
    const stub = createLlmStub(ideas(3));
    use(stub);
    const r = await runTask(selfcheckStructured, { audience: 'gardeners' });
    expect(r.status).toBe('ok');
    const body = stub.requests[0].body;
    expect(body.max_tokens).toBe(32000); // OpenCode OUTPUT_TOKEN_MAX
    expect(body.reasoning_budget_tokens).toBe(15999); // min(16 000, floor(32 000 / 2 - 1))
    // sampling and thinking on/off are llama.cpp's domain: never sent
    for (const key of ['temperature', 'top_p', 'top_k', 'min_p', 'chat_template_kwargs']) expect(body[key]).toBeUndefined();
    expect(body.stream).toBe(true);
    expect(body.response_format).toBeUndefined(); // no grammar: JSON is described in the prompt
    expect(JSON.stringify(body.messages)).toContain('JSON Schema');
  });

  it('takes the JSON from the first { to the last }, like Open WebUI', async () => {
    use(createLlmStub('Sure! Here it is:\n```json\n' + ideas(3) + '\n```\nHope this helps.'));
    const r = await runTask(selfcheckStructured, { audience: 'gardeners' });
    expect(r.data.ideas).toHaveLength(3);
    expect(r.repaired).toBe(false);
  });

  it('repairs once when there is no usable JSON', async () => {
    const stub = createLlmStub(['I cannot answer in JSON.', ideas(3)]);
    use(stub);
    const r = await runTask(selfcheckStructured, { audience: 'gardeners' });
    expect(r.repaired).toBe(true);
    expect(JSON.stringify(stub.requests[1].body.messages)).toContain('no JSON object');
  });

  it('accepts minor deviations with a warning instead of failing', async () => {
    use(createLlmStub(ideas(5))); // target 3: accepted 2–4, warning 1–5
    const r = await runTask(selfcheckStructured, { audience: 'gardeners' });
    expect(r.status).toBe('warn');
  });

  it('fails with LlmError("invalid") after one repair', async () => {
    use(createLlmStub(ideas(12)));
    await expect(runTask(selfcheckStructured, { audience: 'gardeners' })).rejects.toMatchObject({ code: 'invalid' });
  });

  it('runs one request at a time per model server', async () => {
    const stub = createLlmStub(ideas(3));
    let active = 0;
    let peak = 0;
    const slowFetch: typeof fetch = async (input, init) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 20));
      try {
        return await stub.fetch(input, init);
      } finally {
        active--;
      }
    };
    use({ fetch: slowFetch });
    await Promise.all([1, 2, 3].map(() => runTask(selfcheckStructured, { audience: 'gardeners' })));
    expect(peak).toBe(1);
  });

  it('lowers the output limit and thinking budget to what the context holds', async () => {
    const stub = createLlmStub('The harbour wakes slowly. Boats creak at their moorings.');
    use(stub, { contextPerRequest: 6000 });
    await runTask(selfcheckProse, { place: 'harbour' });
    const body = stub.requests[0].body;
    expect(body.max_tokens as number).toBeLessThan(6000);
    expect(body.reasoning_budget_tokens).toBe(Math.floor((body.max_tokens as number) / 2 - 1));
  });

  it('refuses a prompt that leaves too little room for thinking and an answer', async () => {
    use(createLlmStub('x'), { contextPerRequest: 2200 });
    await expect(runTask(selfcheckProse, { place: 'harbour' })).rejects.toMatchObject({ code: 'context' });
  });

  it('strips leftover <think> blocks from prose', async () => {
    use(createLlmStub('<think>planning…</think>The harbour wakes slowly. Boats creak at their moorings.'));
    const r = await runTask(selfcheckProse, { place: 'harbour' });
    expect(r.data).not.toContain('<think>');
  });

  it('reports a missing prompt value as a config error', async () => {
    use(createLlmStub('x'));
    await expect(runTask(selfcheckProse, {})).rejects.toBeInstanceOf(LlmError);
  });

  it('sends no Authorization header when no API key is set', async () => {
    const stub = createLlmStub('The harbour wakes slowly. Boats creak at their moorings.');
    use(stub);
    await runTask(selfcheckProse, { place: 'harbour' });
    expect(stub.requests[0].headers.authorization).toBeUndefined();
  });

  it('sends the optional API key as a Bearer token on calls and the health check', async () => {
    const stub = createLlmStub('The harbour wakes slowly. Boats creak at their moorings.', { requireApiKey: 'secret' });
    use(stub, { apiKey: 'secret' });
    await runTask(selfcheckProse, { place: 'harbour' });
    expect(stub.requests[0].headers.authorization).toBe('Bearer secret');
    expect((await checkLlmHealth()).ok).toBe(true);
  });

  it('reports a missing or wrong API key clearly', async () => {
    use(createLlmStub('x', { requireApiKey: 'secret' }));
    expect((await checkLlmHealth()).error).toBe('The server requires an API key');
    use(createLlmStub('x', { requireApiKey: 'secret' }), { apiKey: 'wrong' });
    expect((await checkLlmHealth()).error).toBe('The server rejected the API key');
    await expect(runTask(selfcheckProse, { place: 'harbour' })).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('shares one queue for different forms of the same server URL', async () => {
    expect(serverKey('http://LLM-host:80/v1/')).toBe(serverKey('http://llm-host/v1'));
    let active = 0;
    let peak = 0;
    const job = async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 20));
      active--;
    };
    await Promise.all(['http://llm-host/v1', 'http://LLM-HOST:80/v1/', 'http://llm-host/v1//'].map((u) => withModelServerSlot(u, job)));
    expect(peak).toBe(1);
  });

  it('never runs a request that was cancelled before or while queued', async () => {
    const ran: string[] = [];
    const job = (name: string) => async () => {
      ran.push(name);
      await new Promise((r) => setTimeout(r, 20));
    };
    const before = new AbortController();
    before.abort();
    await expect(withModelServerSlot('http://q/v1', job('before'), { signal: before.signal })).rejects.toBeDefined();
    const first = withModelServerSlot('http://q/v1', job('first'));
    const queued = new AbortController();
    const second = withModelServerSlot('http://q/v1', job('queued'), { signal: queued.signal });
    const third = withModelServerSlot('http://q/v1', job('third'));
    queued.abort();
    await expect(second).rejects.toBeDefined();
    await Promise.all([first, third]);
    expect(ran).toEqual(['first', 'third']);
  });

  it('a cancelled runTask is never sent', async () => {
    const stub = createLlmStub(ideas(3));
    use(stub);
    const c = new AbortController();
    c.abort();
    await expect(runTask(selfcheckStructured, { audience: 'g' }, { abortSignal: c.signal })).rejects.toBeDefined();
    expect(stub.requests).toHaveLength(0);
  });

  it('lists models with only the address and optional key, before a model is selected', async () => {
    const stub = createLlmStub('x', { requireApiKey: 'secret' });
    const r = await listModels({ baseURL: 'http://llm-stub.invalid/v1', apiKey: 'secret', fetch: stub.fetch });
    expect(r).toMatchObject({ ok: true, models: ['stub-model'] });
  });

  it('makes no automatic transport retries', async () => {
    const stub = createLlmStub([{ status: 500, text: 'boom' }, ideas(3)]);
    use(stub);
    await expect(runTask(selfcheckStructured, { audience: 'g' })).rejects.toMatchObject({ code: 'unavailable' });
    expect(stub.requests).toHaveLength(1);
  });

  it('does not repair a cut-off or empty answer', async () => {
    const cut = createLlmStub([{ text: '{"title": "G", "ideas": [', finishReason: 'length' }, ideas(3)]);
    use(cut);
    await expect(runTask(selfcheckStructured, { audience: 'g' })).rejects.toMatchObject({ code: 'truncated' });
    expect(cut.requests).toHaveLength(1);
    const empty = createLlmStub(['', ideas(3)]);
    use(empty);
    await expect(runTask(selfcheckStructured, { audience: 'g' })).rejects.toMatchObject({ code: 'empty' });
    expect(empty.requests).toHaveLength(1);
  });

  it('keeps generated content and the API key out of errors and issues', async () => {
    use(createLlmStub('{"title": "PRIVATE-TEXT", "ideas": [oops PRIVATE-TEXT]}'), { apiKey: 'secret' });
    const e = (await runTask(selfcheckStructured, { audience: 'g' }).catch((x) => x)) as LlmError;
    expect(e.code).toBe('invalid');
    expect(JSON.stringify(e.issues) + e.message).not.toContain('PRIVATE-TEXT');
    use(createLlmStub({ status: 500, text: 'echo secret' }), { apiKey: 'secret' });
    const u = (await runTask(selfcheckProse, { place: 'x' }).catch((x) => x)) as LlmError;
    expect(u.message).not.toContain('secret');
  });

  it('refuses credentials inside the server URL', async () => {
    use(createLlmStub('x'), { baseURL: 'http://user:pass@llm-stub.invalid/v1' });
    await expect(runTask(selfcheckProse, { place: 'x' })).rejects.toMatchObject({ code: 'config' });
  });

  it('rejects an answer containing the API key before any repair, log or return', async () => {
    const bad = createLlmStub(['{"title": "secret", oops', ideas(3)]);
    use(bad, { apiKey: 'secret' });
    const e = (await runTask(selfcheckStructured, { audience: 'g' }).catch((x) => x)) as LlmError;
    expect(e.code).toBe('invalid');
    expect(bad.requests).toHaveLength(1); // no repair request
    expect(e.lastOutput).toBeUndefined();
    expect(JSON.stringify(e.issues) + e.message).not.toContain('secret');
    const valid = createLlmStub('The harbour key is secret. Boats creak at their moorings.');
    use(valid, { apiKey: 'secret' });
    await expect(runTask(selfcheckProse, { place: 'harbour' })).rejects.toMatchObject({ code: 'invalid' });
  });

  it('includes supplied instructions verbatim, and never through a value', async () => {
    const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const path = await import('node:path');
    const dir = await mkdtemp(path.join(tmpdir(), 'llm-supplied-'));
    await mkdir(path.join(dir, 'supplied', 'lib'), { recursive: true });
    await writeFile(path.join(dir, 'supplied', 'lib', 'guide.md'), 'Keep {{this}} and <that> as is.');
    await writeFile(path.join(dir, 'task.md'), 'Intro.\n{{> supplied/lib/guide.md}}\n<!-- user -->\nIdea: {{idea}}');
    await writeFile(path.join(dir, 'escape.md'), '{{> ../task.md}}\n<!-- user -->\nx');
    const r = await renderPrompt('task', { idea: '{{> supplied/lib/guide.md}}' }, dir);
    expect(r.system).toBe('Intro.\nKeep {{this}} and <that> as is.');
    expect(r.user).toBe('Idea: {{> supplied/lib/guide.md}}');
    await expect(renderPrompt('escape', {}, dir)).rejects.toMatchObject({ code: 'config' });
    // Several references, next to NUL characters in the prompt file and in a value
    await writeFile(path.join(dir, 'supplied', 'lib', 'two.md'), 'Two $& $1.');
    await writeFile(path.join(dir, 'many.md'), 'A\u0000 {{> supplied/lib/two.md}}{{> supplied/lib/guide.md}} {{idea}} {{> supplied/lib/two.md}}\n<!-- user -->\nx');
    const many = await renderPrompt('many', { idea: 'b\u00000\u0000c' }, dir);
    expect(many.system).toBe('A Two $& $1.Keep {{this}} and <that> as is. b0c Two $& $1.');
  });

  it('can switch the repair attempt off centrally', async () => {
    const stub = createLlmStub(['not json', ideas(3)]);
    use(stub, { repair: 'never' });
    await expect(runTask(selfcheckStructured, { audience: 'g' })).rejects.toMatchObject({ code: 'invalid' });
    expect(stub.requests).toHaveLength(1);
  });

  it('queues per server origin, whatever the path', () => {
    expect(serverKey('http://Host/v1')).toBe(serverKey('http://host:80/other/'));
  });

  it('starts the timeout only after admission', async () => {
    const stub = createLlmStub(ideas(3));
    const slowFetch: typeof fetch = async (input, init) => {
      await new Promise((r) => setTimeout(r, 80));
      return stub.fetch(input, init);
    };
    use({ fetch: slowFetch }, { timeoutMs: 150 }); // two calls take ~160 ms in a row; each runs ~80 ms
    const events: string[] = [];
    let admittedFirst!: () => void;
    const firstAdmitted = new Promise<void>((resolve) => { admittedFirst = resolve; });
    const run = (i: number) =>
      runTask(selfcheckStructured, { audience: 'g' }, {
        onWaiting: () => events.push(`waiting ${i}`),
        onAdmitted: () => { events.push(`admitted ${i}`); if (i === 1) admittedFirst(); },
      });
    // Deterministic order (Fablefolk SL8-004 found the race): run 2 starts only once run 1 is admitted,
    // so it must wait, and still finish within its own timeout although both together take longer.
    const one = run(1);
    await firstAdmitted;
    await Promise.all([one, run(2)]);
    expect(events).toEqual(['admitted 1', 'waiting 2', 'admitted 2']);
  });

  it('uses the app\'s own admission instead of the internal queue, releasing once', async () => {
    let granted = 0;
    let released = 0;
    const stub = createLlmStub(ideas(3));
    configureLlm(() => ({
      ...stubConfig,
      fetch: stub.fetch,
      admission: async (server) => {
        expect(server.key).toBe('http://llm-stub.invalid:80');
        granted++;
        return () => released++;
      },
    }));
    await Promise.all([1, 2, 3].map(() => runTask(selfcheckStructured, { audience: 'g' })));
    expect([granted, released]).toEqual([3, 3]);
  });

  it('reports every rejected attempt with the original answer, server-side only', async () => {
    const rejected: unknown[] = [];
    const stub = createLlmStub(['not json', 'still not json']);
    configureLlm(() => ({ ...stubConfig, fetch: stub.fetch, onRejected: (r) => void rejected.push(r) }));
    const e = (await runTask(selfcheckStructured, { audience: 'g' }).catch((x) => x)) as LlmError;
    expect(rejected).toMatchObject([
      { attempt: 1, code: 'invalid', rawOutput: 'not json', willRepair: true },
      { attempt: 2, code: 'invalid', rawOutput: 'still not json', willRepair: false },
    ]);
    expect(e.rawOutput).toBe('still not json');
    expect(JSON.stringify(e)).not.toContain('not json'); // never serialised by accident
  });

  it('frees the server when a streaming connection drops, so the next request is sent', async () => {
    const stub = createLlmStub('Hello again.');
    let calls = 0;
    const dropFirst: typeof fetch = async (input, init) => {
      calls++;
      if (calls > 1) return stub.fetch(input, init);
      const enc = new TextEncoder();
      const chunk = { id: 'x', object: 'chat.completion.chunk', created: 0, model: 'stub-model', choices: [{ index: 0, delta: { role: 'assistant', content: 'Partial' }, finish_reason: null }] };
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode(`data: ${JSON.stringify(chunk)}\n\n`));
          setTimeout(() => c.error(new TypeError('terminated: other side closed')), 5);
        },
      });
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    use({ fetch: dropFirst });
    const first = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
    let partial = '';
    try {
      for await (const t of first.textStream) partial += t;
    } catch {
      /* the app saves the partial reply and marks it failed */
    }
    const second = await Promise.race([
      streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'again' }]).then((r) => r.text),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('second request never sent: slot leaked')), 2000)),
    ]);
    expect(partial).toContain('Partial');
    expect(second).toBe('Hello again.');
    expect(stub.requests).toHaveLength(1);
  });

  // ---- v2.5.2: admission follows the real connection; content-free errors; safe callbacks; partial tags

  const enc = new TextEncoder();
  const sseChunk = (o: unknown) => enc.encode(`data: ${JSON.stringify(o)}\n\n`);
  const delta = (content: string, finish: string | null = null) =>
    sseChunk({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'stub-model', choices: [{ index: 0, delta: { content }, finish_reason: finish }] });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const sseResponse = (start: (c: ReadableStreamDefaultController<Uint8Array>) => void | Promise<void>, status = 200) =>
    new Response(new ReadableStream<Uint8Array>({ start }), { status, headers: { 'content-type': 'text/event-stream' } });

  for (const external of [false, true]) {
    it(`keeps admission while an error event arrives and the body stays open (${external ? 'app' : 'default'} admission)`, async () => {
      const starts: number[] = [];
      let firstBodyEnd = 0;
      const bodies = [
        () => sseResponse(async (c) => {
          c.enqueue(delta('Part'));
          c.enqueue(sseChunk({ error: { message: 'server hiccup' } }));
          await sleep(100);
          firstBodyEnd = Date.now();
          c.enqueue(delta(' end.', 'stop'));
          c.enqueue(enc.encode('data: [DONE]\n\n'));
          c.close();
        }),
        () => sseResponse((c) => { c.enqueue(delta('Two short ones. Fine.', 'stop')); c.enqueue(enc.encode('data: [DONE]\n\n')); c.close(); }),
      ];
      const f: typeof fetch = async () => { starts.push(Date.now()); return bodies.shift()!(); };
      let locked = false;
      const admission = async () => { while (locked) await sleep(2); locked = true; return () => { locked = false; }; };
      configureLlm(() => ({ ...stubConfig, fetch: f, ...(external ? { admission } : {}) }));
      const first = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
      const second = runTask(selfcheckProse, { place: 'x' }).catch(() => undefined);
      await Promise.resolve(first.consumeStream()).catch(() => undefined);
      await second;
      expect(starts).toHaveLength(2);
      expect(starts[1]).toBeGreaterThanOrEqual(firstBodyEnd);
    });
  }

  it('never puts provider or response content into errors or logs, and still frees the server', async () => {
    const marker = 'PRIVATE-MARKER-7731';
    const lines: string[] = [];
    for (const k of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, k).mockImplementation((...a) => void lines.push(a.map(String).join(' ')));
    const cases: (() => Response)[] = [
      () => new Response(JSON.stringify({ error: { message: marker } }), { status: 500, headers: { 'content-type': 'application/json' } }),
      () => sseResponse((c) => { c.enqueue(enc.encode(`data: {not json ${marker}\n\n`)); c.close(); }),
      () => sseResponse((c) => { c.enqueue(sseChunk({ choices: [{ index: 'x', delta: { content: 5, marker } }] })); c.close(); }),
    ];
    const messages: string[] = [];
    for (const make of cases) {
      configureLlm(() => ({ ...stubConfig, fetch: async () => make() }));
      const e = await runTask(selfcheckProse, { place: 'x' }).then(() => undefined, (x: Error) => x);
      if (e) messages.push(e.message);
    }
    const models = await listModels({ baseURL: 'http://s/v1', fetch: async () => new Response(`oops ${marker}`) });
    expect([...messages, models.error ?? '', ...lines].join('\n')).not.toContain(marker);
    const ok = createLlmStub('Back again. All good.');
    use(ok);
    await expect(runTask(selfcheckProse, { place: 'x' })).resolves.toBeDefined(); // nothing left locked
    vi.restoreAllMocks();
  });

  it('handles cancellation inside onWaiting and errors thrown by the callbacks', async () => {
    const starts: number[] = [];
    const stub = createLlmStub('Two short ones. Fine.');
    // Deterministic contention (Fablefolk SL8-003): the first request is held inside the server until
    // the cancellation has been checked, so the second one must wait for admission.
    let entered!: () => void;
    const firstStarted = new Promise<void>((resolve) => { entered = resolve; });
    let releaseFirst!: () => void;
    const firstBlocked = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const slowFirst: typeof fetch = async (input, init) => {
      starts.push(Date.now());
      if (starts.length === 1) { entered(); await firstBlocked; }
      return stub.fetch(input, init);
    };
    use({ fetch: slowFirst });
    const first = runTask(selfcheckProse, { place: 'x' });
    await firstStarted;
    const c = new AbortController();
    const cancelled = runTask(selfcheckProse, { place: 'x' }, { abortSignal: c.signal, onWaiting: () => c.abort() });
    try {
      await expect(cancelled).rejects.toBeDefined();
    } finally {
      releaseFirst();
      await first;
    }
    await expect(runTask(selfcheckProse, { place: 'x' }, { onAdmitted: () => { throw new Error('ui broke'); } })).resolves.toBeDefined();
    await expect(runTask(selfcheckProse, { place: 'x' }, { onWaiting: () => { throw new Error('ui broke'); } })).resolves.toBeDefined();
    expect(starts).toHaveLength(3); // the cancelled request was never sent
  });

  it('drops incomplete reasoning tags without losing visible text', async () => {
    expect(stripPartialReasoning('<thi')).toBe('');
    expect(stripPartialReasoning('Hello <thi')).toBe('Hello ');
    expect(stripPartialReasoning('a < b')).toBe('a < b');
    expect(stripPartialReasoning('Hello <')).toBe('Hello <');
    expect(stripPartialReasoning('Answer. <think>unfinished reasoning')).toBe('Answer. ');
    expect(stripPartialReasoning('x <table> y')).toBe('x <table> y');
    use(createLlmStub('The harbour wakes. Boats creak. <thi'));
    const r = await runTask(selfcheckProse, { place: 'harbour' });
    expect(r.data).toBe('The harbour wakes. Boats creak.');
  });

  // ---- v2.6.0 (TokenRaccoon review)

  const chatText = async (messages: ModelMessage[] = [{ role: 'user', content: 'hi' }]) => {
    const s = await streamChatTask(selfcheckProse, { place: 'x' }, messages);
    let t = '';
    try {
      for await (const x of s.textStream) t += x;
    } catch {
      /* failed stream */
    }
    await sleep(10);
    return t;
  };
  const withRejections = (stub: { fetch: typeof fetch }, extra: Partial<typeof stubConfig> = {}) => {
    const rejected: RejectedAttempt[] = [];
    configureLlm(() => ({ ...stubConfig, ...extra, fetch: stub.fetch, onRejected: (r) => void rejected.push(r) }));
    return rejected;
  };

  it('counts attachments at a fixed cost, never their bytes', async () => {
    const image = 'A'.repeat(1_000_000);
    const messages: ModelMessage[] = [{ role: 'user', content: [{ type: 'text', text: 'look' }, { type: 'file', data: image, mediaType: 'image/png' }] }];
    expect(messagesSize(messages)).toEqual({ text: 'look', attachments: 1 });
    use(createLlmStub('A harbour. Boats.'));
    await expect(chatText(messages)).resolves.toBe('A harbour. Boats.'); // no context error in 32k
  });

  // ---- v2.8.0 (integration review): chat streams fail like tasks, content-free

  it('chat done: resolves with the text of a normal answer', async () => {
    use(createLlmStub('A harbour. Boats.'));
    const s = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
    await expect(s.done).resolves.toEqual({ text: 'A harbour. Boats.' }); // settles without reading the stream
  });

  it('chat done: rejects cut-off, empty and failed answers with LlmError codes', async () => {
    for (const [reply, code] of [
      [{ text: 'Half a', finishReason: 'length' }, 'truncated'],
      [{ text: '' }, 'empty'],
      [{ status: 500 }, 'unavailable'],
      [{ status: 401 }, 'unavailable'],
    ] as const) {
      use(createLlmStub(reply));
      const s = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
      await expect(s.done).rejects.toMatchObject({ name: 'LlmError', code });
    }
  });

  it('chat errors never carry the prompt or the server response', async () => {
    use(createLlmStub({ status: 500, text: 'SERVER-SECRET-BODY' }));
    const s = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'USER-SECRET-TEXT' }]);
    const errors: unknown[] = [];
    for await (const p of s.fullStream) if (p.type === 'error') errors.push(p.error);
    errors.push(await s.done.catch((e: unknown) => e));
    errors.push(await Promise.resolve(s.text).catch((e: unknown) => e));
    expect(errors.length).toBe(3);
    expect(errors[0]).toBeInstanceOf(LlmError);
    for (const e of errors) {
      const seen = JSON.stringify(e) + String(e) + String((e as { cause?: unknown }).cause ?? '') + JSON.stringify((e as { cause?: unknown }).cause ?? '');
      expect(seen).not.toContain('USER-SECRET-TEXT');
      expect(seen).not.toContain('SERVER-SECRET-BODY');
    }
  });

  it('chat done: a cancel is an AbortError, the central timeout is LlmError("timeout")', async () => {
    const hanging: typeof fetch = async () => new Response(new ReadableStream({ start() {} }), { headers: { 'content-type': 'text/event-stream' } });
    configureLlm(() => ({ ...stubConfig, fetch: hanging }));
    const ctrl = new AbortController();
    const s = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }], { abortSignal: ctrl.signal });
    void s.consumeStream();
    setTimeout(() => ctrl.abort(), 50);
    await expect(s.done).rejects.toMatchObject({ name: 'AbortError' });

    configureLlm(() => ({ ...stubConfig, fetch: hanging, timeoutMs: 100 }));
    const t = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
    void t.consumeStream();
    await expect(t.done).rejects.toMatchObject({ code: 'timeout' });
  });

  it('task errors stay content-free too', async () => {
    use(createLlmStub({ status: 500, text: 'SERVER-SECRET-BODY' }));
    const e = await runTask(selfcheckProse, { place: 'harbour' }).catch((x: unknown) => x);
    expect(e).toMatchObject({ code: 'unavailable' });
    expect(JSON.stringify(e) + String(e)).not.toContain('SERVER-SECRET-BODY');
  });

  it('reports rejected chat answers to onRejected', async () => {
    for (const [reply, code] of [
      [{ text: 'Half a', finishReason: 'length' }, 'truncated'],
      [{ text: '' }, 'empty'],
      [{ text: 'Something', finishReason: 'content_filter' }, 'invalid'],
    ] as const) {
      const rejected = withRejections(createLlmStub(reply));
      await chatText();
      expect(rejected.map((r) => r.code)).toEqual([code]);
    }
    const ok = withRejections(createLlmStub('All good. Done.'));
    await chatText();
    expect(ok).toEqual([]);
    const dropping: typeof fetch = async () =>
      sseResponse(async (c) => {
        c.enqueue(delta('Partial answer'));
        await sleep(5);
        c.error(new TypeError('terminated'));
      });
    const interrupted = withRejections({ fetch: dropping });
    await chatText();
    expect(interrupted).toMatchObject([{ code: 'interrupted', rawOutput: 'Partial answer' }]);
  });

  it('never lets the API key out of a stream, even split across chunks', async () => {
    const split: typeof fetch = async () =>
      sseResponse((c) => {
        c.enqueue(delta('hello sk-SE'));
        c.enqueue(delta('CRET more'));
        c.enqueue(delta('', 'stop'));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      });
    const rejected = withRejections({ fetch: split }, { apiKey: 'sk-SECRET' });
    const shown = await chatText();
    expect(shown).not.toMatch(/sk-|SE|CRET/);
    expect(rejected).toMatchObject([{ code: 'invalid' }]);
    expect(rejected[0].rawOutput).toBeUndefined();
    const seen: string[] = [];
    use({ fetch: split }, { apiKey: 'sk-SECRET' });
    await expect(runTask(selfcheckProse, { place: 'x' }, { onDelta: (t) => seen.push(t) })).rejects.toMatchObject({ code: 'invalid' });
    expect(seen.join('')).not.toMatch(/sk-|SE|CRET/);
  });

  it('catches a JSON-escaped API key in structured output, without a repair', async () => {
    const escaped = ideas(3).replace('"Garden apps"', '"\\u0073k-SECRET"');
    const stub = createLlmStub([escaped, ideas(3)]);
    use(stub, { apiKey: 'sk-SECRET' });
    const e = (await runTask(selfcheckStructured, { audience: 'g' }).catch((x) => x)) as LlmError;
    expect(e.code).toBe('invalid');
    expect(e.rawOutput).toBeUndefined();
    expect(stub.requests).toHaveLength(1);
  });

  it('rejects schema-valid output when the answer did not finish normally', async () => {
    const stub = createLlmStub({ text: ideas(3), finishReason: 'content_filter' });
    use(stub);
    await expect(runTask(selfcheckStructured, { audience: 'g' })).rejects.toMatchObject({ code: 'invalid' });
    expect(stub.requests).toHaveLength(1);
  });

  it('validates the normalised value and rejects prose that normalises to nothing', async () => {
    const enumTask = defineStructuredTask({
      name: '_selfcheck-structured',
      schema: z.object({ title: z.enum(['A', 'B']), ideas: z.array(z.object({ name: z.string(), pitch: z.string() })) }),
    });
    use(createLlmStub('{"title": "  \\"A\\" ", "ideas": []}'));
    await expect(runTask(enumTask, { audience: 'g' })).resolves.toMatchObject({ data: { title: 'A' } });
    use(createLlmStub('""'));
    await expect(runTask(selfcheckProse, { place: 'x' })).rejects.toMatchObject({ code: 'empty' });
  });

  it('names only known connection codes, never backend codes', () => {
    expect(describeFailure({ code: 'PRIVATE_MARKER' })).toBe('request failed');
    expect(describeFailure({ cause: { code: 'PRIVATE_MARKER' } })).toBe('connection failed');
    expect(describeFailure({ cause: { code: 'ECONNREFUSED' } })).toBe('connection error (ECONNREFUSED)');
    expect(describeFailure({ statusCode: 502, code: 'PRIVATE_MARKER' })).toBe('HTTP 502');
  });

  it('never follows redirects on generation requests', async () => {
    const stub = createLlmStub('Two short ones. Fine.');
    let redirect: RequestRedirect | undefined;
    use({ fetch: async (input, init) => { redirect = init?.redirect; return stub.fetch(input, init); } });
    await runTask(selfcheckProse, { place: 'x' });
    expect(redirect).toBe('error');
  });

  it('validates the model list envelope', async () => {
    const list = (body: string) => listModels({ baseURL: 'http://s/v1', fetch: async () => new Response(body) });
    expect((await list('{}')).ok).toBe(false);
    expect(await list('{"data":[]}')).toEqual({ ok: true, models: [] });
    expect(await list('{"data":[{"id":7},{"id":"q"}]}')).toEqual({ ok: true, models: ['7', 'q'] });
    expect((await list('{"data":[{"name":"x"}]}')).ok).toBe(false);
  });

  it('rejects text or valid JSON that comes with a tool call (no tools are ever offered)', async () => {
    const toolCall = sseChunk({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'stub-model', choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: 't1', type: 'function', function: { name: 'do_it', arguments: '{}' } }] }, finish_reason: null }] });
    const withTool = (content: string, finish = 'stop'): typeof fetch => async () =>
      sseResponse((c) => {
        c.enqueue(delta(content));
        c.enqueue(toolCall);
        c.enqueue(delta('', finish));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      });
    let calls = 0;
    const counted = (f: typeof fetch): typeof fetch => async (i, init) => { calls++; return f(i, init); };
    use({ fetch: counted(withTool(ideas(3))) });
    await expect(runTask(selfcheckStructured, { audience: 'g' })).rejects.toMatchObject({ code: 'invalid' });
    expect(calls).toBe(1); // no repair
    use({ fetch: withTool('Two short ones. Fine.') });
    await expect(runTask(selfcheckProse, { place: 'x' })).rejects.toMatchObject({ code: 'invalid' });
    const rejected = withRejections({ fetch: withTool('Hello there.') });
    await chatText();
    expect(rejected).toMatchObject([{ code: 'invalid', reason: 'the answer contained a tool call' }]);
  });

  it('rejects other protected credentials too, in any form, before any repair (Fablefolk SL8-002)', async () => {
    const extra = 'comfy/key+secret';
    const answers = [
      `{"wrong":"${extra}"}`, // schema-invalid, literal
      `{"wrong":"comfy%2Fkey%2Bsecret", broken`, // malformed, percent-encoded
      `{"wrong":"comfy\\/key+\\u0073ecret"`, // unclosed, JSON-escaped
      ideas(3).replace('"Garden apps"', '"\\u0073k-SECRET"'), // valid JSON, escaped API key
    ];
    for (const answer of answers) {
      const stub = createLlmStub([answer, ideas(3)]);
      const rejected = withRejections(stub, { apiKey: 'sk-SECRET', protectedStrings: [extra] });
      const e = (await runTask(selfcheckStructured, { audience: 'g' }).catch((x) => x)) as LlmError;
      expect(e.code).toBe('invalid');
      expect(stub.requests).toHaveLength(1); // never repaired, so never put into a prompt
      expect(e.rawOutput).toBeUndefined();
      expect(e.lastOutput).toBeUndefined();
      expect(rejected).toMatchObject([{ reason: 'the answer contained a protected credential', willRepair: false }]);
      expect(rejected[0].rawOutput).toBeUndefined();
    }
  });

  it('keeps a protected credential split across chunks out of a chat stream', async () => {
    const split: typeof fetch = async () =>
      sseResponse((c) => {
        c.enqueue(delta('see comfy/k'));
        c.enqueue(delta('ey+secret now'));
        c.enqueue(delta('', 'stop'));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      });
    const rejected = withRejections({ fetch: split }, { protectedStrings: ['comfy/key+secret'] });
    const shown = await chatText();
    expect(shown).not.toMatch(/comfy|key\+|secret/);
    expect(rejected).toMatchObject([{ code: 'invalid', reason: 'the answer contained a protected credential' }]);
  });

  // ---- v2.9.1: the final credential check comes before `done` settles

  it('chat done: rejects a JSON-escaped credential, with and without onRejected', async () => {
    const reply = (parts: string[], finish = 'stop'): typeof fetch => async () =>
      sseResponse((c) => {
        for (const p of parts) c.enqueue(delta(p));
        c.enqueue(delta('', finish));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      });
    const secret = { protectedStrings: ['sk-DEMO-ONLY'] };
    for (const [parts, finish] of [
      [['Observation: \\u0073k-DEMO-ONLY'], 'stop'],
      [['Observation: \\u00', '73k-DEMO-ONLY, and more.'], 'stop'], // split inside the escape
      [['Observation: \\u0073k-DE', 'MO-ONLY'], 'length'], // a credential outranks the cut-off, as in runTask
    ] as const) {
      for (const hook of [true, false]) {
        let calls = 0;
        const counted: typeof fetch = async (i, init) => { calls++; return reply([...parts], finish)(i, init); };
        const rejected = hook ? withRejections({ fetch: counted }, secret) : [];
        if (!hook) use({ fetch: counted }, secret);
        const s = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
        let saved = false;
        const e = (await s.done.then(() => { saved = true; }, (x: unknown) => x)) as LlmError;
        await sleep(10);
        expect(saved).toBe(false); // the app's save-as-completed branch
        expect(e).toMatchObject({ name: 'LlmError', code: 'invalid' });
        expect(e.rawOutput).toBeUndefined();
        expect(e.lastOutput).toBeUndefined();
        expect(String(e) + JSON.stringify(e)).not.toContain('DEMO-ONLY');
        expect(calls).toBe(1); // no repair
        if (!hook) continue;
        expect(rejected).toMatchObject([{ code: 'invalid', reason: 'the answer contained a protected credential', willRepair: false }]);
        expect(rejected[0].rawOutput).toBeUndefined();
      }
    }
  });

  it('chat done: escapes that do not spell a credential are still a normal answer', async () => {
    use(createLlmStub('Write \\u0073 for s, as in \\u0073k-OTHER.'), { protectedStrings: ['sk-DEMO-ONLY'] });
    const s = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
    await expect(s.done).resolves.toEqual({ text: 'Write \\u0073 for s, as in \\u0073k-OTHER.' });
  });

  // ---- v2.9.2: a credential with any of its characters percent-encoded

  const percentAll = (s: string) => [...new TextEncoder().encode(s)].map((b) => `%${b.toString(16).padStart(2, '0')}`).join('');
  const chunked = (parts: readonly string[]): typeof fetch => async () =>
    sseResponse((c) => {
      for (const p of parts) c.enqueue(delta(p));
      c.enqueue(delta('', 'stop'));
      c.enqueue(enc.encode('data: [DONE]\n\n'));
      c.close();
    });

  it('rejects a percent-encoded credential in any mix, before any repair', async () => {
    const cases: [secret: string, shown: string][] = [
      ['sk-DEMO-ONLY', percentAll('sk-DEMO-ONLY')], // every character, lower-case hex
      ['sk-DEMO-ONLY', percentAll('sk-DEMO-ONLY').toUpperCase()],
      ['sk-DEMO-ONLY', 'sk-D%45MO-ONLY'], // one character
      ['sk-DEMO-ONLY', percentAll('sk-DEMO-ONLY').replaceAll('%', '\\u0025')], // and JSON-escaped
      ['comfy/key+secret', 'comfy%2fkey%2bsecret'], // reserved characters, lower-case hex
      ['50%25-é', '50%2525-%c3%A9'], // a credential with a % and a non-ASCII character
      ['50%25-é', '50%25-é'],
    ];
    for (const [secret, shown] of cases) {
      for (const answer of [shown, `{"wrong":"${shown}", broken`, ideas(3).replace('Garden apps', shown)]) {
        const stub = createLlmStub([answer, ideas(3)]);
        const rejected = withRejections(stub, { protectedStrings: [secret] });
        const e = (await runTask(selfcheckStructured, { audience: 'g' }).catch((x) => x)) as LlmError;
        expect(e.code).toBe('invalid');
        expect(stub.requests).toHaveLength(1); // never repaired, so never put into a prompt
        expect(e.rawOutput).toBeUndefined();
        expect(e.lastOutput).toBeUndefined();
        expect(rejected).toMatchObject([{ reason: 'the answer contained a protected credential', willRepair: false }]);
        expect(rejected[0].rawOutput).toBeUndefined();
      }
    }
  });

  it('keeps a percent-encoded credential out of streams, however it is split', async () => {
    const text = `See ${percentAll('sk-DEMO-ONLY')} now.`;
    for (const size of [1, 2, 4, 7, text.length]) {
      const parts = text.match(new RegExp(`.{1,${size}}`, 'g')) ?? [];
      const rejected = withRejections({ fetch: chunked(parts) }, { protectedStrings: ['sk-DEMO-ONLY'] });
      const s = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
      let shown = '';
      for await (const d of s.textStream) shown += d;
      expect('See ').toContain(shown); // nothing from the credential on
      await expect(s.done).rejects.toMatchObject({ code: 'invalid' });
      expect(rejected).toMatchObject([{ reason: 'the answer contained a protected credential' }]);
      const seen: string[] = [];
      await expect(runTask(selfcheckProse, { place: 'x' }, { onDelta: (t) => seen.push(t) })).rejects.toMatchObject({ code: 'invalid' });
      expect('See ').toContain(seen.join(''));
    }
  });

  it('passes on text that only resembles a credential, and holds back no other text', async () => {
    const parts = ['I am 100% sure: ', '%73%6b-DEMO', '-OTHER, %zz, %7', ' and 5%'];
    use({ fetch: chunked(parts) }, { protectedStrings: ['sk-DEMO-ONLY'] });
    const s = await streamChatTask(selfcheckProse, { place: 'x' }, [{ role: 'user', content: 'hi' }]);
    const shown: string[] = [];
    for await (const d of s.textStream) shown.push(d);
    expect(shown[0]).toBe(parts[0]); // not delayed, although the credential is longer
    expect(shown.join('')).toBe(parts.join(''));
    await expect(s.done).resolves.toEqual({ text: parts.join('') });
  });

  // ---- v2.7.0 (TokenRaccoon: strict schemas failed on small JSON slips with repair off)
  const clarification = defineStructuredTask({
    name: '_selfcheck-structured',
    schema: z.object({
      needsAnswer: z.boolean(),
      question: z.string().nullable(),
      answerKind: z.enum(['text', 'choice']).nullable(),
    }).strict(),
  });

  it('fills a missing nullable field with null, as a warning', async () => {
    const stub = createLlmStub('{"needsAnswer": false}');
    use(stub, { repair: 'never' });
    const r = await runTask(clarification, { audience: 'g' });
    expect(r.data).toEqual({ needsAnswer: false, question: null, answerKind: null });
    expect(r.status).toBe('warn');
    expect(r.issues.map((i) => `${i.path}: ${i.message}`)).toEqual(['question: missing field set to null', 'answerKind: missing field set to null']);
    expect(stub.requests).toHaveLength(1);
  });

  it('turns blank text in a nullable field into null and removes unknown keys of a strict object', async () => {
    use(createLlmStub('{"needsAnswer": false, "question": "", "answerKind": null, "reason": "secret-ish model text"}'), { repair: 'never' });
    const r = await runTask(clarification, { audience: 'g' });
    expect(r.data).toEqual({ needsAnswer: false, question: null, answerKind: null });
    expect(r.issues.map((i) => i.message)).toEqual(['blank text set to null', '1 unknown field removed']);
    expect(JSON.stringify(r.issues)).not.toContain('reason'); // content-free: no key names
  });

  it('still fails on wrong types, enum mismatches and missing required values', async () => {
    for (const answer of ['{"needsAnswer": "no", "question": null, "answerKind": null}', '{"needsAnswer": true, "question": "Which?", "answerKind": "maybe"}', '{"question": null, "answerKind": null}']) {
      use(createLlmStub(answer), { repair: 'never' });
      await expect(runTask(clarification, { audience: 'g' })).rejects.toMatchObject({ code: 'invalid' });
    }
  });

  it('keeps blank text in a field that does not accept null', async () => {
    const task = defineStructuredTask({ name: '_selfcheck-structured', schema: z.object({ note: z.string() }).strict() });
    use(createLlmStub('{"note": ""}'), { repair: 'never' });
    const r = await runTask(task, { audience: 'g' });
    expect(r.data).toEqual({ note: '' });
    expect(r.status).toBe('ok');
  });

  it('applies the fixes inside arrays and picks the matching option of a discriminated union', async () => {
    const task = defineStructuredTask({
      name: '_selfcheck-structured',
      schema: z.discriminatedUnion('intent', [
        z.object({ intent: z.literal('none') }).strict(),
        z.object({ intent: z.literal('generate'), items: z.array(z.object({ prompt: z.string(), model: z.string().nullable() }).strict()) }).strict(),
      ]),
    });
    use(createLlmStub('{"intent": "generate", "why": "x", "items": [{"prompt": "a fox"}, {"prompt": "a cat", "model": "", "n": 2}]}'), { repair: 'never' });
    const r = await runTask(task, { audience: 'g' });
    expect(r.data).toEqual({ intent: 'generate', items: [{ prompt: 'a fox', model: null }, { prompt: 'a cat', model: null }] });
    expect(r.issues.map((i) => i.path)).toEqual(['items.0.model', 'items.1.model', 'items.1', '']);
  });
});
