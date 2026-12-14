// Shared local-LLM module. DO NOT EDIT in a project.
//
// Two jobs inside the model stream, independent of the SDK's callbacks:
// 1. Credential guard: answer text that would contain the request's API key or another protected
//    credential never leaves the module, literal or with any of its characters percent-encoded (%73 or
//    %2F, either hex case). The guard holds back the end of each text stream for as long as it could be
//    the start of a credential, so one that is split across chunks is caught before any of it is passed
//    on. On a hit it stops all further text and ends the stream with an error.
//    JSON-escaped forms are caught by the final checks (containsSecret), before repair or return and
//    before a chat's `done` settles; a chat stream or onDelta may already have passed that text on.
// 2. Outcome capture: the final answer text (after reasoning extraction), the finish reason and how
//    the stream ended, for the terminal check of chat streams (onRejected) and of tasks.
// 3. Tool calls: the module never offers tools, so any tool-call part is abnormal. It is recorded
//    (the answer is rejected) and never passed on to the caller.
// 4. Errors (v2.8.0): every error that leaves the model stream (a failed request, an error part, a
//    dropped connection) is replaced with the caller's content-free version (`sanitize`), so the SDK's
//    own errors, which carry the request body (the prompt) and the response body, never reach app code.

import type { LanguageModelMiddleware } from 'ai';
import { LlmError } from './errors';

type Part = { type: string; id?: string; delta?: string; finishReason?: unknown; error?: unknown };

export interface StreamOutcome {
  /** Answer text that was passed on (never contains the key literally or percent-encoded) */
  text: string;
  /** The model's finish reason, when a finish part arrived */
  finishReason?: string;
  /** How the stream ended: 'end' normally, 'error' (error part or failure), 'cancel' by the reader */
  ending?: 'end' | 'error' | 'cancel';
  /** A protected credential appeared in the answer: text stopped before it, or the final check found it JSON-escaped */
  keyHit: boolean;
  /** The answer contained a tool call (never offered by the module) */
  toolCall: boolean;
  /** The first error of the stream, already sanitised (content-free) */
  error?: unknown;
}

export function newOutcome(): StreamOutcome {
  return { text: '', keyHit: false, toolCall: false };
}

/** The credentials to protect: the API key and any configured protected strings, non-empty only. */
export function secretsOf(cfg: { apiKey?: string; protectedStrings?: readonly string[] }): string[] {
  return [cfg.apiKey, ...(cfg.protectedStrings ?? [])].filter((s): s is string => typeof s === 'string' && s.length > 0);
}

/** One character of a credential: as itself, and as the %HH of its UTF-8 bytes (lower-case hex). */
type SecretChar = { literal: string; encoded: string };

function secretChars(secret: string): SecretChar[] {
  const bytes = (ch: string) => [...new TextEncoder().encode(ch)];
  return [...secret].map((ch) => ({ literal: ch, encoded: bytes(ch).map((b) => `%${b.toString(16).padStart(2, '0')}`).join('') }));
}

/**
 * Does the credential start at text[start]? Every character may be literal or percent-encoded, in any mix.
 * 'partial': the text ends before that is decided. Comparing per character, instead of decoding the text,
 * also works for malformed escapes and for a credential that contains a % itself.
 */
function matchAt(text: string, start: number, secret: readonly SecretChar[]): 'hit' | 'partial' | 'none' {
  let positions = [start]; // more than one only after a literal % that could also begin an escape
  let partial = false;
  for (const { literal, encoded } of secret) {
    const next: number[] = [];
    for (const at of positions) {
      for (const [form, found] of [
        [literal, text.slice(at, at + literal.length)],
        [encoded, text.slice(at, at + encoded.length).toLowerCase()],
      ] as const) {
        if (found === form) next.push(at + form.length);
        else if (at + form.length > text.length && form.startsWith(found)) partial = true;
      }
    }
    if (!next.length) return partial ? 'partial' : 'none';
    positions = next;
  }
  return 'hit';
}

/** Looks for the credentials: found, or else where the end of the text could be the start of one. */
function scan(text: string, secrets: readonly (readonly SecretChar[])[]): { hit: boolean; holdFrom: number } {
  let holdFrom = text.length;
  for (let i = 0; i < text.length; i++) {
    for (const secret of secrets) {
      const m = matchAt(text, i, secret);
      if (m === 'hit') return { hit: true, holdFrom: i };
      if (m === 'partial') holdFrom = Math.min(holdFrom, i);
    }
  }
  return { hit: false, holdFrom };
}

/**
 * Final check of a complete answer, also when it is malformed JSON: literal and percent-encoded characters,
 * in the raw text and in a copy with individual JSON escapes decoded (\u0073, \", \/ …). The decoded copy
 * is used for this check only; it is never parsed, returned or sent anywhere.
 */
export function containsSecret(raw: string, secrets: readonly string[]): boolean {
  if (!secrets.length) return false;
  const decoded = raw.replace(/\\(?:u[\da-fA-F]{4}|["\\/bfnrt])/g, (esc) => JSON.parse(`"${esc}"`) as string);
  const chars = secrets.map(secretChars);
  return scan(raw, chars).hit || (decoded !== raw && scan(decoded, chars).hit);
}

export function guardAndCapture(
  outcome: StreamOutcome,
  secrets: readonly string[],
  onSettled?: (o: StreamOutcome) => void,
  /** Turns any error into a content-free one (e.g. LlmError); default: unchanged */
  sanitize: (e: unknown) => unknown = (e) => e,
): LanguageModelMiddleware {
  const protectedChars = secrets.map(secretChars);
  let settled = false;
  const settle = (ending: StreamOutcome['ending'], error?: unknown) => {
    if (error !== undefined && outcome.error === undefined) outcome.error = error;
    if (settled) return;
    settled = true;
    outcome.ending = ending;
    onSettled?.(outcome);
  };

  return {
    wrapStream: async ({ doStream }) => {
      let started: Awaited<ReturnType<typeof doStream>>;
      try {
        started = await doStream();
      } catch (e) {
        // The request failed before any answer (HTTP error, refused connection, abort).
        const clean = sanitize(e);
        settle('error', clean);
        throw clean;
      }
      const { stream, ...rest } = started;
      const reader = (stream as ReadableStream<Part>).getReader();
      const held = new Map<string, string>();
      let stopped = false;

      const emitText = (controller: ReadableStreamDefaultController<Part>, part: Part, text: string) => {
        if (!text) return;
        outcome.text += text;
        controller.enqueue({ ...part, delta: text });
      };
      const flushHeld = (controller: ReadableStreamDefaultController<Part>, id: string) => {
        const h = held.get(id) ?? '';
        held.delete(id);
        if (h && !stopped) emitText(controller, { type: 'text-delta', id }, h);
      };

      const out = new ReadableStream<Part>({
        // Keep reading until something was delivered (or the stream ended): a pull that delivers
        // nothing would leave the reader waiting forever.
        async pull(controller) {
          for (;;) {
            let r: ReadableStreamReadResult<Part>;
            try {
              r = await reader.read();
            } catch (e) {
              const clean = sanitize(e);
              settle('error', clean);
              controller.error(clean);
              return;
            }
            if (r.done) {
              for (const id of [...held.keys()]) flushHeld(controller, id);
              settle(stopped || outcome.finishReason !== undefined ? 'end' : 'error');
              controller.close();
              return;
            }
            const before = outcome.text.length;
            const part = r.value;
            if (part.type === 'text-delta' && typeof part.delta === 'string') {
              if (stopped) continue;
              const id = part.id ?? '';
              const combined = (held.get(id) ?? '') + part.delta;
              const { hit, holdFrom } = scan(combined, protectedChars);
              if (hit) {
                stopped = true;
                outcome.keyHit = true;
                held.delete(id);
                // Stop all text here and end with an error: none of the key ever leaves the module.
                controller.enqueue({ type: 'error', error: new LlmError('invalid', 'The AI answer was rejected.') });
                return;
              }
              held.set(id, combined.slice(holdFrom));
              emitText(controller, part, combined.slice(0, holdFrom));
              if (outcome.text.length > before) return;
              continue;
            }
            if (part.type === 'text-end') {
              flushHeld(controller, part.id ?? '');
              if (stopped) continue;
              controller.enqueue(part);
              return;
            }
            if (TOOL_PARTS.has(part.type)) {
              outcome.toolCall = true; // recorded and dropped: tool parts never reach the caller
              continue;
            }
            if (part.type === 'finish') {
              for (const id of [...held.keys()]) flushHeld(controller, id);
              outcome.finishReason = normaliseFinish(part.finishReason);
            }
            if (part.type === 'error') {
              const clean = sanitize(part.error);
              if (!stopped) settle('error', clean);
              controller.enqueue({ ...part, error: clean });
              return;
            }
            controller.enqueue(part);
            return;
          }
        },
        async cancel(reason) {
          settle('cancel');
          await reader.cancel(reason).catch(() => {});
        },
      });
      return { stream: out as unknown as typeof stream, ...rest };
    },
  };
}

/** Stream part types that belong to tool calls (AI SDK v5–v7 names). */
const TOOL_PARTS = new Set(['tool-call', 'tool-input-start', 'tool-input-delta', 'tool-input-end', 'tool-call-delta', 'tool-call-streaming-start', 'tool-result']);

/** The SDK reports finish reasons as a string or as { unified, raw }; keep only a known token. */
export function normaliseFinish(v: unknown): string {
  const raw = typeof v === 'string' ? v : typeof (v as { unified?: unknown })?.unified === 'string' ? (v as { unified: string }).unified : 'unknown';
  return ['stop', 'length', 'content-filter', 'tool-calls', 'error', 'other', 'unknown'].includes(raw) ? raw : 'unknown';
}

/** Deep check of a decoded value: catches a key hidden with JSON escapes (\u0073k-…) in structured output. */
export function containsKeyDeep(value: unknown, apiKey: string): boolean {
  const key = [secretChars(apiKey)];
  const check = (v: unknown): boolean => {
    if (typeof v === 'string') return scan(v, key).hit;
    if (Array.isArray(v)) return v.some(check);
    if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => scan(k, key).hit || check(x));
    return false;
  };
  return check(value);
}
