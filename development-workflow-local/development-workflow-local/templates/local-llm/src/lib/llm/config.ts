// Shared local-LLM module (development-workflow-local). DO NOT EDIT in a project:
// changes go to the skill template as a new LLM_MODULE_VERSION and are copied again.

import { LlmError } from './errors';

export const LLM_MODULE_VERSION = '2.8.0';

/**
 * Output limits, set here for every call (never per task or per call).
 * Values from OpenCode: OUTPUT_TOKEN_MAX = 32 000 (thinking + answer share it), and its default
 * "high" thinking budget of 16 000, capped at half the output limit minus one.
 */
export const OUTPUT_TOKEN_MAX = 32_000;
export const THINKING_BUDGET_MAX = 16_000;

export interface LlmConfig {
  /** OpenAI-compatible base URL incl. /v1, e.g. http://192.168.1.20:8080/v1 */
  baseURL: string;
  /** Model id as the server reports it on /v1/models */
  model: string;
  /**
   * Optional API key, only when the server requires one (llama-server --api-key, a proxy).
   * Sent as `Authorization: Bearer <key>`. Server-side only; never logged or sent to the browser.
   */
  apiKey?: string;
  /**
   * Optional: other server-side credentials of the app (e.g. a ComfyUI key) that must never appear in
   * model output either. Checked like the API key; never sent to the model. Set via configureLlm only.
   */
  protectedStrings?: readonly string[];
  /** Context available per request = llama-server --ctx-size / --parallel */
  contextPerRequest: number;
  /** Max output tokens (thinking + answer). Default OUTPUT_TOKEN_MAX. */
  maxOutputTokens: number;
  /** Max thinking tokens. Default THINKING_BUDGET_MAX. */
  thinkingBudget: number;
  /** Context cost counted per image or file attachment in the pre-check. Default 1 024. */
  attachmentTokens: number;
  /**
   * Timeout per request. Starts when the request is admitted (time spent waiting for the server
   * doesn't count). Default 20 minutes (32 000 tokens on a local model take a while).
   */
  timeoutMs: number;
  /**
   * What happens to a completed, non-empty but invalid answer: 'once' (default) = one repair attempt
   * with the problems sent back; 'never' = fail at once with Retry. Applies to every task and to prompt checks.
   */
  repair: 'once' | 'never';
  /**
   * Optional: the app's own admission (e.g. an app-wide lock shared with a worker process). When set,
   * it REPLACES the module's in-process queue. Resolve with a release function once the request may
   * run; call `waiting()` if it has to wait; reject (or honour `signal`) when cancelled. The module
   * releases exactly once, when the request or stream has really ended.
   */
  admission?: (server: AdmissionServer, signal: AbortSignal) => Promise<() => void>;
  /**
   * Optional server-side hook for every rejected attempt (invalid, cut off, empty), with the original
   * answer when available. Only for apps whose spec approves logging model output; never send it to the browser.
   */
  onRejected?: (rejection: RejectedAttempt) => void | Promise<void>;
  /** Requests at the same time per model server. Default 1 (risk level: one at a time). */
  maxParallelRequests: number;
  /** Log raw requests/responses (LLM_DEBUG=1) */
  debug: boolean;
  /** Folder with one prompt template per task. Default: <cwd>/prompts */
  promptsDir: string;
  /** Tests only: a stubbed fetch (see ./testing). */
  fetch?: typeof fetch;
}

export interface AdmissionServer {
  /** Normalised server origin: scheme://host:port (the queue key) */
  key: string;
  baseURL: string;
  /** Call when the request has to wait, so the UI can show "Waiting…" */
  waiting: () => void;
}

export interface RejectedAttempt {
  task: string;
  attempt: number;
  /** 'interrupted' only for chat streams: the stream failed, was cancelled or the connection dropped */
  code: 'invalid' | 'truncated' | 'empty' | 'interrupted';
  /** Why it was rejected: content-free (field paths, counts, issue kinds) */
  reason: string;
  /** The model's original, unmodified answer text; absent when empty or when it contained the API key */
  rawOutput?: string;
  /** true when a repair attempt follows */
  willRepair: boolean;
}

type ConfigSource = () => Partial<LlmConfig> & Pick<LlmConfig, 'baseURL' | 'model'> | Promise<Partial<LlmConfig> & Pick<LlmConfig, 'baseURL' | 'model'>>;

const num = (v: string | undefined, fallback: number) => (v && Number.isFinite(Number(v)) ? Number(v) : fallback);

export const DEFAULTS: Omit<LlmConfig, 'baseURL' | 'model'> = {
  contextPerRequest: 32_768,
  maxOutputTokens: OUTPUT_TOKEN_MAX,
  thinkingBudget: THINKING_BUDGET_MAX,
  attachmentTokens: 1024,
  timeoutMs: 20 * 60_000,
  repair: 'once',
  maxParallelRequests: 1,
  debug: false,
  promptsDir: 'prompts',
};

const fromEnv: ConfigSource = () => ({
  baseURL: process.env.LLM_BASE_URL ?? '',
  model: process.env.LLM_MODEL ?? '',
  apiKey: process.env.LLM_API_KEY || undefined,
  contextPerRequest: num(process.env.LLM_CONTEXT_PER_REQUEST, DEFAULTS.contextPerRequest),
  maxOutputTokens: num(process.env.LLM_MAX_OUTPUT_TOKENS, DEFAULTS.maxOutputTokens),
  thinkingBudget: num(process.env.LLM_THINKING_BUDGET, DEFAULTS.thinkingBudget),
  attachmentTokens: num(process.env.LLM_ATTACHMENT_TOKENS, DEFAULTS.attachmentTokens),
  timeoutMs: num(process.env.LLM_TIMEOUT_MS, DEFAULTS.timeoutMs),
  repair: process.env.LLM_REPAIR === 'never' ? 'never' : 'once',
  maxParallelRequests: num(process.env.LLM_MAX_PARALLEL, DEFAULTS.maxParallelRequests),
  debug: process.env.LLM_DEBUG === '1',
  promptsDir: process.env.LLM_PROMPTS_DIR ?? DEFAULTS.promptsDir,
});

let source: ConfigSource = fromEnv;

/** Apps that keep the model server in their settings call this once at startup; tests call it with a stub. */
export function configureLlm(getConfig: ConfigSource): void {
  source = getConfig;
}

/** Back to environment variables (tests: afterEach). */
export function resetLlmConfig(): void {
  source = fromEnv;
}

export async function getLlmConfig(): Promise<LlmConfig> {
  const cfg = { ...DEFAULTS, ...(await source()) } as LlmConfig;
  cfg.apiKey = cfg.apiKey?.trim() || undefined; // empty setting = no key
  if (!cfg.baseURL || !cfg.model) {
    throw new LlmError('config', 'Local AI is not configured: model server URL and model are required.');
  }
  if (/^\w+:\/\/[^/]*@/.test(cfg.baseURL.trim())) {
    throw new LlmError('config', 'The model server URL must not contain a user name or password: use the optional API key setting.');
  }
  return cfg;
}
