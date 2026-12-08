// Shared local-LLM module. DO NOT EDIT in a project.
// Same transport as OpenCode: AI SDK v7 + @ai-sdk/openai-compatible, chat completions, always streamed.

import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { extractReasoningMiddleware, wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import type { LlmConfig } from './config';
import { dropPartialReasoningTag } from './reasoning';

/** Key for providerOptions; its contents are added to the request body. */
export const PROVIDER_NAME = 'local';

/** Lifetime of the one HTTP request a model call makes (no retries, so exactly one). */
export interface Connection {
  /** fetch wrapper for the provider */
  fetch: typeof fetch;
  /** true once the request was handed to fetch */
  readonly started: boolean;
  /** resolves when the connection is over */
  readonly closed: Promise<void>;
  /** Ends the connection if it is still open (cancels the response body) and waits until it is over. */
  close(): Promise<void>;
}

/**
 * Tracks the model server connection and calls `onEnd` exactly once when it is really over:
 * - the response body was read to the end, failed (dropped connection) or was cancelled;
 * - the request failed before a response;
 * - the request signal aborted (timeout or user): the body is cancelled first, then `onEnd` runs;
 * - close() was called (the module ends a connection it no longer needs).
 * An SDK error event alone never ends it: the body may still be open.
 */
export function trackConnection(base: typeof fetch, onEnd: () => void): Connection {
  let started = false;
  let ended = false;
  let resolveClosed!: () => void;
  const closed = new Promise<void>((r) => (resolveClosed = r));
  let cancelBody: (() => Promise<void>) | undefined;
  const end = () => {
    if (ended) return;
    ended = true;
    try {
      onEnd();
    } finally {
      resolveClosed();
    }
  };

  const wrapped: typeof fetch = async (input, init) => {
    started = true;
    const signal = init?.signal ?? undefined;
    let res: Response;
    try {
      // Generation requests never follow redirects: admission was granted for this server only.
      res = await base(input, { ...init, redirect: 'error' });
    } catch (e) {
      end();
      throw e;
    }
    if (!res.body) {
      end();
      return res;
    }
    const reader = res.body.getReader();
    cancelBody = async () => {
      await reader.cancel().catch(() => {});
      end();
    };
    if (signal) {
      if (signal.aborted) void cancelBody();
      else signal.addEventListener('abort', () => void cancelBody?.(), { once: true });
    }
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const { done, value } = await reader.read();
          if (done) {
            end();
            controller.close();
          } else {
            controller.enqueue(value);
          }
        } catch (e) {
          end(); // the connection dropped or was aborted
          controller.error(e);
        }
      },
      async cancel() {
        await cancelBody?.();
      },
    });
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  };

  return {
    fetch: wrapped,
    get started() {
      return started;
    },
    closed,
    async close() {
      if (ended) return;
      if (!started) end();
      else if (cancelBody) await cancelBody();
      else await closed; // fetch in flight: its result or failure ends it
    },
  };
}

/** @param guard the per-call key guard and outcome capture (outermost, so it sees the final answer text) */
export function getModel(cfg: LlmConfig, connection?: Connection, guard?: LanguageModelMiddleware) {
  const base = debugFetch(cfg.debug, cfg.fetch ?? fetch);
  const provider = createOpenAICompatible({
    name: PROVIDER_NAME,
    baseURL: cfg.baseURL,
    apiKey: cfg.apiKey, // optional: sends Authorization: Bearer <key> only when set
    includeUsage: true,
    fetch: connection ? connection.fetch : base,
  });
  // <think>…</think> that still lands in the content is moved out of the answer text; a partial
  // opening tag left at the very end (e.g. "<thi") is dropped instead of reaching the answer.
  return wrapLanguageModel({
    model: provider.chatModel(cfg.model),
    middleware: [
      ...(guard ? [guard] : []),
      dropPartialReasoningTag(),
      extractReasoningMiddleware({ tagName: 'think' }),
    ],
  });
}

/** LLM_DEBUG=1: log the exact request body (never the headers, so never the API key). Compare it with Open WebUI when output looks wrong. */
export function debugFetch(enabled: boolean, base: typeof fetch): typeof fetch {
  if (!enabled) return base;
  return async (input, init) => {
    const body = typeof init?.body === 'string' ? init.body : '';
    console.log('[llm] →', String(input), body);
    const res = await base(input, init);
    console.log('[llm] ←', res.status, res.headers.get('content-type'));
    return res;
  };
}
