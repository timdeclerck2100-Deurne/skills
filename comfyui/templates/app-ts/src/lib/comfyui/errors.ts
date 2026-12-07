// ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
//
// Every failure the module reports is a ComfyError with a fixed, content-free message: never a
// server response body, a prompt or a file name sent by the server.

export type ComfyErrorCode =
  | 'unavailable'
  | 'http'
  | 'rejected'
  | 'execution'
  | 'missing-job'
  | 'no-output'
  | 'invalid-output'
  | 'wait-limit'
  | 'capability'
  | 'config';

const MESSAGES: Record<ComfyErrorCode, string> = {
  unavailable: 'ComfyUI is not reachable (connection failed or timed out).',
  http: 'ComfyUI answered with an HTTP error.',
  rejected: 'ComfyUI rejected the workflow.',
  execution: 'ComfyUI failed while running the workflow.',
  'missing-job': 'ComfyUI no longer knows this job (not queued and not in its history).',
  'no-output': 'The job finished without the expected output.',
  'invalid-output': 'The downloaded output is not a valid file of the expected kind.',
  'wait-limit': 'The job did not finish within the waiting limit. It may still be running.',
  capability: 'ComfyUI is missing a node or model file this workflow needs.',
  config: 'Invalid ComfyUI job input.',
};

export interface ComfyErrorOptions {
  transient?: boolean;
  retryable?: boolean;
  /** HTTP status for code 'http' */
  status?: number;
  /** The prompt ID, when one exists: the app keeps it to resume or cancel the job. */
  promptId?: string;
  /** Plain problem lines (capability and config errors only; never server content). */
  problems?: string[];
  /** Overrides the fixed message; only for 'config' and 'capability' (developer input, never server content). */
  detail?: string;
}

const DEFAULT_FLAGS: Record<ComfyErrorCode, [transient: boolean, retryable: boolean]> = {
  unavailable: [true, true],
  http: [false, false],
  rejected: [false, false],
  execution: [false, false],
  'missing-job': [false, true],
  'no-output': [false, false],
  'invalid-output': [false, false],
  'wait-limit': [true, true],
  capability: [false, false],
  config: [false, false],
};

export class ComfyError extends Error {
  readonly code: ComfyErrorCode;
  /** A temporary condition: retrying the same step may succeed. */
  readonly transient: boolean;
  /** The user may retry (Retry button). Automatic retries happen only for transient errors. */
  readonly retryable: boolean;
  readonly status?: number;
  promptId?: string;
  readonly problems?: string[];

  constructor(code: ComfyErrorCode, opts: ComfyErrorOptions = {}) {
    const detail = code === 'config' || code === 'capability' ? opts.detail : undefined;
    super(detail ? `${MESSAGES[code]} ${detail}` : MESSAGES[code]);
    this.name = 'ComfyError';
    this.code = code;
    const [transient, retryable] = DEFAULT_FLAGS[code];
    this.transient = opts.transient ?? transient;
    this.retryable = opts.retryable ?? retryable;
    if (opts.status !== undefined) this.status = opts.status;
    if (opts.promptId !== undefined) this.promptId = opts.promptId;
    if (opts.problems) this.problems = opts.problems;
  }
}

/** HTTP status → error: 408, 429 and 5xx are transient; every other status is final. */
export function httpError(status: number, promptId?: string): ComfyError {
  const transient = status === 408 || status === 429 || status >= 500;
  return new ComfyError('http', { status, transient, retryable: transient, promptId });
}

export function configError(detail: string): ComfyError {
  return new ComfyError('config', { detail });
}

export function isAbortError(e: unknown): boolean {
  return e instanceof Error && e.name === 'AbortError';
}

export function abortError(): Error {
  return new DOMException('The operation was aborted.', 'AbortError');
}
