// Shared local-LLM module. DO NOT EDIT in a project.
//
// Error messages and issues never contain generated content or the API key, so they are safe to
// log and to show. `lastOutput` does hold the model's last answer: for the UI, never for logs.

import type { ContentIssue } from './validation';

export type LlmErrorCode =
  | 'config'       // server URL / model / prompt template missing or incomplete
  | 'unavailable'  // server unreachable, model not loaded, HTTP error, API key refused
  | 'timeout'      // the central timeout passed
  | 'context'      // prompt does not fit the context budget (checked before the call)
  | 'truncated'    // the answer hit the output limit: no repair, Retry
  | 'empty'        // the model finished with an empty answer: no repair, Retry
  | 'invalid';     // a completed answer was still invalid after the one repair attempt

export class LlmError extends Error {
  constructor(
    public readonly code: LlmErrorCode,
    message: string,
    lastOutput?: unknown,
    public readonly issues: ContentIssue[] = [],
    rawOutput?: string,
  ) {
    super(message);
    this.name = 'LlmError';
    // Non-enumerable: model output is never included in JSON.stringify(error), so it can't travel
    // to the browser or into a log by accident. Read the properties explicitly, server-side.
    Object.defineProperty(this, 'lastOutput', { value: lastOutput, enumerable: false, writable: false });
    Object.defineProperty(this, 'rawOutput', { value: rawOutput, enumerable: false, writable: false });
  }

  /** The last answer (parsed or processed where possible), for the UI only. Never log it. */
  declare readonly lastOutput?: unknown;

  /**
   * The model's original, unmodified answer of the last rejected attempt (server-side only).
   * Absent for an empty answer, an answer that contained the API key, and non-output errors.
   */
  declare readonly rawOutput?: string;
}

/** Removes the API key and any URL credentials from a message, and keeps it short. */
export function redact(message: string, apiKey?: string): string {
  let m = message;
  if (apiKey) m = m.split(apiKey).join('***');
  m = m.replace(/(\w+:\/\/)[^/@\s]+@/g, '$1***@').replace(/Bearer\s+\S+/gi, 'Bearer ***');
  return m.length > 200 ? `${m.slice(0, 200)}…` : m;
}

/** System and undici connection codes that are safe to name; anything else is "connection failed". */
const KNOWN_CODES = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH',
  'ETIMEDOUT', 'EPIPE', 'UND_ERR_SOCKET', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT', 'UND_ERR_CLOSED', 'UND_ERR_ABORTED',
]);

/**
 * A fixed, content-free description of a transport or provider failure, for error messages and logs.
 * Never uses exception messages, backend error codes or error names verbatim: only HTTP status codes,
 * known system connection codes and fixed categories.
 */
export function describeFailure(e: unknown): string {
  const err = e as { statusCode?: unknown; name?: unknown; code?: unknown; cause?: { code?: unknown } } | null;
  if (typeof err?.statusCode === 'number' && Number.isInteger(err.statusCode) && err.statusCode >= 100 && err.statusCode < 600) {
    return `HTTP ${err.statusCode}`;
  }
  const code = [err?.cause?.code, err?.code].find((c) => typeof c === 'string' && KNOWN_CODES.has(c));
  if (code) return `connection error (${code})`;
  const name = typeof err?.name === 'string' ? err.name : '';
  if (/JSONParse|TypeValidation|InvalidResponse|EmptyResponse/.test(name)) return 'invalid response from the server';
  if (name === 'TypeError' || (typeof err?.cause?.code === 'string')) return 'connection failed';
  return 'request failed';
}
