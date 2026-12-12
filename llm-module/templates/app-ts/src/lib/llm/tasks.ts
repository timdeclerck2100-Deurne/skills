// Shared local-LLM module. DO NOT EDIT in a project.
//
// Every model call is a task: a prompt template + content rules (+ a schema for structured output).
// Output limits (max output tokens, thinking budget, timeout), the repair policy, admission and the
// rejection hook are central (config.ts), never per task.
// Sampling and thinking on/off are llama.cpp's domain: the app never sends them. Thinking is always on.
// Projects define their tasks in src/ai/tasks.ts and call runTask() / streamChatTask().

import { streamText, type LanguageModelUsage, type ModelMessage } from 'ai';
import type { z } from 'zod/v4';
import { getLlmConfig, type LlmConfig, type RejectedAttempt } from './config';
import { messagesSize, outputLimits, requestSettings } from './context';
import { describeFailure, LlmError } from './errors';
import { jsonInstruction, parseStructured } from './json';
import { normalizeText } from './normalize';
import { containsKeyDeep, containsSecret, guardAndCapture, newOutcome, normaliseFinish, secretsOf, type StreamOutcome } from './stream-guard';
import { renderPrompt, type PromptVars } from './prompts';
import { debugFetch, getModel, trackConnection } from './provider';
import { admit } from './queue';
import { evaluate, type ContentIssue, type ContentRule } from './validation';

interface TaskSettings<T> {
  /** = prompts/<name>.md and test/prompt-examples/<name>/ */
  name: string;
  /** Code-side work before the rules (llm.md rule 1): drop, dedupe, filter, map labels back. Never truncate text. */
  postProcess?: (data: T) => T;
  rules?: readonly ContentRule<T>[];
  /**
   * Prompt check only (scripts/llm-prompt-check.ts): run one example file through the complete tool,
   * including its code-side work. Set by the module's shared tools; project tasks leave it out.
   */
  runExample?: (example: Record<string, unknown>) => Promise<LlmResult<unknown>>;
}

export type LlmTask<T> =
  | (TaskSettings<T> & { kind: 'prose' })
  | (TaskSettings<T> & { kind: 'structured'; schema: z.ZodType<T> });

/** Free text: summaries, descriptions, stories. */
export function defineProseTask(settings: TaskSettings<string>): LlmTask<string> {
  return { ...settings, kind: 'prose' };
}

/** Structured data: a zod object schema, described to the model as JSON Schema; keep it small and flat. */
export function defineStructuredTask<T>(settings: TaskSettings<T> & { schema: z.ZodType<T> }): LlmTask<T> {
  return { ...settings, kind: 'structured' };
}

export interface RunOptions {
  /** The user's cancel signal. Cancelling while waiting means the request is never sent. */
  abortSignal?: AbortSignal;
  /** Prose tasks: streamed text of the current attempt (a repair attempt starts over). */
  onDelta?: (text: string) => void;
  /** The request has to wait for the model server (show "Waiting…"). */
  onWaiting?: () => void;
  /** The request was admitted and is about to be sent; the timeout starts now. */
  onAdmitted?: () => void;
}

export interface LlmResult<T> {
  data: T;
  /** 'warn' = accepted with deviations inside the warning band; issues are logged. */
  status: 'ok' | 'warn';
  issues: ContentIssue[];
  /** true when the first answer was invalid and the repair attempt succeeded. */
  repaired: boolean;
  usage: LanguageModelUsage;
  ms: number;
}

/**
 * Runs a task (llm.md rule 8):
 * - no automatic transport retries;
 * - a completed, non-empty but invalid answer gets one repair attempt that sends the problems back,
 *   unless the central setting `repair` is 'never';
 * - a cut-off or empty answer, an answer containing a protected credential (API key or protectedStrings), a still-invalid answer and every
 *   transport error end in LlmError; the UI shows the step as failed with Retry.
 * Every rejected attempt goes to the central `onRejected` hook when the app configured one.
 */
export async function runTask<T>(task: LlmTask<T>, vars: PromptVars, opts: RunOptions = {}): Promise<LlmResult<T>> {
  const started = Date.now();
  const cfg = await getLlmConfig();
  const rendered = await renderPrompt(task.name, vars, cfg.promptsDir);
  if (!rendered.user) throw new LlmError('config', `Prompt ${task.name}: no user message (text below <!-- user -->)`);
  const instructions =
    task.kind === 'structured' ? `${rendered.system}\n\n${jsonInstruction(task.schema as z.ZodType<unknown>)}` : rendered.system;
  const maxAttempts = cfg.repair === 'never' ? 1 : 2;

  const first: ModelMessage = { role: 'user', content: rendered.user };
  let messages: ModelMessage[] = [first];
  let last: { output: unknown; issues: ContentIssue[]; raw?: string } = { output: undefined, issues: [] };

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const a = await callModel(cfg, task, instructions, messages, opts);
    const willRepair = attempt < maxAttempts;
    const reject = (r: Omit<RejectedAttempt, 'task' | 'attempt'>) => notifyRejected(cfg, { task: task.name, attempt, ...r });
    let problems: string[];

    // Preventive: an answer that contains a protected credential (API key or protectedStrings), literal, percent-encoded or JSON-escaped in the
    // value, is never repaired (which would put it into a prompt), logged, kept in the error, passed to
    // onRejected, streamed on or returned. The stream guard stops the text before the key; stop here too.
    if (a.type === 'key') {
      log(task.name, attempt, 'rejected: answer contained a protected credential', a.usage, []);
      await reject({ code: 'invalid', reason: 'the answer contained a protected credential', willRepair: false });
      throw new LlmError('invalid', `The AI answer for "${task.name}" was rejected. Try again.`);
    }

    if (a.type === 'truncated') {
      log(task.name, attempt, 'cut off at the output limit', a.usage, []);
      await reject({ code: 'truncated', reason: 'cut off at the output limit', rawOutput: a.raw, willRepair: false });
      throw new LlmError('truncated', `The AI answer for "${task.name}" was cut off. Try again.`, a.raw, [], a.raw);
    }
    if (a.type === 'tool-call') {
      log(task.name, attempt, 'rejected: answer contained a tool call', a.usage, []);
      await reject({ code: 'invalid', reason: 'the answer contained a tool call', rawOutput: a.raw.trim() ? a.raw : undefined, willRepair: false });
      throw new LlmError('invalid', `The AI answer for "${task.name}" was not usable. Try again.`, a.raw, [], a.raw.trim() ? a.raw : undefined);
    }
    if (a.type === 'unfinished') {
      log(task.name, attempt, `finished: ${a.finishReason}`, a.usage, []);
      await reject({ code: 'invalid', reason: `the answer did not finish normally (${a.finishReason})`, rawOutput: a.raw, willRepair: false });
      throw new LlmError('invalid', `The AI answer for "${task.name}" did not finish normally. Try again.`, a.raw, [], a.raw);
    }
    if (a.type === 'empty') {
      log(task.name, attempt, 'empty answer', a.usage, []);
      await reject({ code: 'empty', reason: 'empty answer', rawOutput: a.raw.trim() ? a.raw : undefined, willRepair: false });
      throw new LlmError('empty', `The AI gave an empty answer for "${task.name}". Try again.`, undefined, [], a.raw.trim() ? a.raw : undefined);
    }
    if (a.type === 'bad-json') {
      problems = [a.problem];
      last = { output: a.raw, issues: [{ path: '', severity: 'fail', message: a.problem }], raw: a.raw };
      log(task.name, attempt, 'fail', a.usage, last.issues);
    } else {
      const data = task.postProcess ? task.postProcess(a.data) : a.data;
      // Structure fixes (json.ts tolerance) are warnings next to the content rules' issues.
      const evaluated = evaluate(data, task.rules);
      const issues = [...(a.fixes ?? []), ...evaluated.issues];
      const status = evaluated.status === 'fail' ? 'fail' : issues.length ? 'warn' : 'ok';
      log(task.name, attempt, status, a.usage, issues);
      if (status !== 'fail') {
        return { data, status, issues, repaired: attempt > 1, usage: a.usage, ms: Date.now() - started };
      }
      problems = issues.filter((i) => i.severity === 'fail').map((i) => `${i.path ? `${i.path}: ` : ''}${i.message}`);
      last = { output: data, issues, raw: a.raw };
    }

    await reject({ code: 'invalid', reason: problems.join('; '), rawOutput: a.raw, willRepair });
    if (!willRepair) break;
    messages = [
      first,
      { role: 'assistant', content: a.raw },
      { role: 'user', content: `Your answer has these problems:\n${problems.map((p) => `- ${p}`).join('\n')}\nReturn the complete corrected answer.` },
    ];
  }

  throw new LlmError('invalid', `The AI answer for "${task.name}" was not usable. Try again.`, last.output, last.issues, last.raw);
}

/** The accepted end of a chat stream (streamChatTask().done). */
export interface ChatOutcome {
  /** The complete answer text, as streamed (never contains a protected credential, in any checked form) */
  text: string;
}

/**
 * Chat UIs: the template's system part + the conversation. Returns the AI SDK stream result plus
 * `done`, the one place to learn how the answer ended:
 *   - resolves with { text } when the answer finished normally and is not empty: save it;
 *   - rejects with LlmError ('truncated' | 'empty' | 'invalid' | 'unavailable' | 'timeout') otherwise:
 *     show the reply as failed with Retry and don't save it as a normal answer;
 *   - rejects with an AbortError when the request was cancelled (request.signal / the app's controller).
 * `done` settles once the stream has been read to its end (e.g. by toUIMessageStreamResponse() or
 * result.consumeStream()). Every error from the stream, `done`, `text` or onError is content-free: the
 * SDK's own errors (which carry the prompt and the server's response) never reach app code.
 */
export async function streamChatTask(
  task: LlmTask<string>,
  vars: PromptVars,
  messages: ModelMessage[],
  opts: Omit<RunOptions, 'onDelta'> = {},
) {
  const cfg = await getLlmConfig();
  const { system } = await renderPrompt(task.name, vars, cfg.promptsDir);
  const size = messagesSize(messages);
  const limits = outputLimits(cfg, system + size.text, size.attachments);
  const release = await admit(cfg, opts.abortSignal, opts);
  // Admission is held until the model server connection is really over: body read to the end,
  // dropped, cancelled, aborted (timeout or the caller's signal; the body is cancelled first) or
  // failed. An SDK error event alone never releases it, because the body may still be open.
  // Pass the route's request.signal as abortSignal, so a closed browser connection aborts the request.
  const connection = trackConnection(debugFetch(cfg.debug, cfg.fetch ?? fetch), release);
  const settleIfNoConnection = () => {
    if (!connection.started) void connection.close(); // failed before any request was sent
  };
  // Terminal check of the streamed answer, inside the stream (not via SDK callbacks): a cut-off,
  // empty, interrupted or otherwise unfinished answer, or one with a protected credential, goes to onRejected.
  const outcome = newOutcome();
  let resolveDone!: (o: ChatOutcome) => void;
  let rejectDone!: (e: unknown) => void;
  let doneSettled = false;
  const done = new Promise<ChatOutcome>((res, rej) => {
    resolveDone = res;
    rejectDone = rej;
  });
  void done.catch(() => {}); // an app that ignores `done` never gets an unhandled rejection
  const settleDone = (o: StreamOutcome | null, error?: unknown) => {
    if (doneSettled) return;
    doneSettled = true;
    if (o) {
      const failure = chatFailure(o, task.name, cancelled);
      if (failure) rejectDone(failure);
      else resolveDone({ text: o.text });
    } else rejectDone(error);
  };
  const sanitize = (e: unknown) => toLlmError(e, task.name);
  const signal = requestSignal(cfg, opts.abortSignal); // the timeout starts now, after admission
  // A cancel is the user's (AbortError) unless the central timeout fired (LlmError('timeout')).
  const cancelled = () =>
    (signal.reason as { name?: string } | undefined)?.name === 'TimeoutError'
      ? new LlmError('timeout', `The AI took too long for "${task.name}". Try again.`)
      : abortError();
  const guard = guardAndCapture(
    outcome,
    secretsOf(cfg),
    (o) => {
      // A credential the stream guard can't see (JSON-escaped) is caught here, before anything reads the
      // outcome: `done` can't be taken back once it has resolved.
      if (containsSecret(o.text, secretsOf(cfg))) o.keyHit = true;
      settleDone(o);
      void reportChatOutcome(cfg, task.name, o);
    },
    sanitize,
  );
  try {
    const result = streamText({
      model: getModel(cfg, connection, guard),
      instructions: system,
      messages,
      ...requestSettings(limits),
      maxRetries: 0,
      abortSignal: signal,
      onError: ({ error }: { error: unknown }) => {
        settleIfNoConnection();
        settleDone(null, sanitize(error)); // only when the model stream never started
      },
      onAbort: () => {
        settleIfNoConnection();
        settleDone(null, cancelled());
      },
    });
    return Object.assign(result, { done });
  } catch (e) {
    await connection.close();
    throw toLlmError(e, task.name);
  }
}

function abortError(): Error {
  return new DOMException('The request was cancelled.', 'AbortError');
}

/** How a settled chat stream failed, as the error `done` rejects with; null when it is a usable answer. */
function chatFailure(o: StreamOutcome, name: string, cancelled: () => Error): unknown {
  if (o.keyHit) return new LlmError('invalid', `The AI answer for "${name}" was rejected. Try again.`);
  if (o.toolCall) return new LlmError('invalid', `The AI answer for "${name}" was not usable. Try again.`);
  if (o.ending === 'cancel') return cancelled();
  if (o.ending !== 'end') {
    const e = o.error;
    if (e instanceof LlmError) return e;
    if (e instanceof Error && e.name === 'AbortError') return cancelled();
    return new LlmError('unavailable', `The AI model server request failed for "${name}": the stream ended early.`);
  }
  if (o.finishReason === 'length') return new LlmError('truncated', `The AI answer for "${name}" was cut off. Try again.`);
  if (o.finishReason !== 'stop') return new LlmError('invalid', `The AI answer for "${name}" did not finish normally. Try again.`);
  if (!normalizeText(o.text)) return new LlmError('empty', `The AI gave an empty answer for "${name}". Try again.`);
  return null;
}

// ---------------------------------------------------------------------------

type Attempt<T> =
  | { type: 'ok'; data: T; raw: string; usage: LanguageModelUsage; fixes?: ContentIssue[] }
  | { type: 'truncated'; raw: string; usage: LanguageModelUsage }
  | { type: 'unfinished'; raw: string; finishReason: string; usage: LanguageModelUsage }
  | { type: 'empty'; raw: string; usage: LanguageModelUsage }
  | { type: 'key'; raw: ''; usage: LanguageModelUsage }
  | { type: 'tool-call'; raw: string; usage: LanguageModelUsage }
  | { type: 'bad-json'; raw: string; problem: string; usage: LanguageModelUsage };

async function callModel<T>(
  cfg: LlmConfig,
  task: LlmTask<T>,
  instructions: string,
  messages: ModelMessage[],
  opts: RunOptions,
): Promise<Attempt<T>> {
  const size = messagesSize(messages);
  const limits = outputLimits(cfg, instructions + size.text, size.attachments);
  let streamError: unknown;
  const outcome = newOutcome();
  const release = await admit(cfg, opts.abortSignal, opts); // waiting is cancellable but never times out
  const connection = trackConnection(debugFetch(cfg.debug, cfg.fetch ?? fetch), release);

  try {
    const signal = requestSignal(cfg, opts.abortSignal); // the timeout starts now, after admission
    const result = streamText({
      model: getModel(cfg, connection, guardAndCapture(outcome, secretsOf(cfg), undefined, (e) => toLlmError(e, task.name))),
      instructions,
      messages,
      ...requestSettings(limits),
      maxRetries: 0, // no automatic transport retries: the user retries explicitly
      abortSignal: signal,
      onError: ({ error }: { error: unknown }) => {
        streamError = error;
      },
    });
    // onDelta gets text only after the key guard: a key split across chunks never reaches it.
    if (opts.onDelta && task.kind === 'prose') for await (const d of result.textStream) opts.onDelta(d);
    // AI SDK v7 returns PromiseLike values: normalise to a Promise before attaching handlers.
    await Promise.resolve(result.consumeStream()).catch(() => {});
    const usage = await Promise.resolve(result.usage).catch(() => ({}) as LanguageModelUsage);
    if (outcome.keyHit) return { type: 'key', raw: '', usage };
    if (streamError) throw streamError;

    const raw = await result.text;
    // Before any classification, parsing or repair: literal, percent-encoded or JSON-escaped credentials,
    // also in malformed JSON (adopted from Fablefolk SL8-002).
    if (containsSecret(raw, secretsOf(cfg))) return { type: 'key', raw: '', usage };
    // No tools are ever offered: a tool call next to text or valid JSON is never a successful answer.
    const sdkToolCalls = await Promise.resolve((result as { toolCalls?: PromiseLike<unknown[]> }).toolCalls).catch(() => undefined);
    if (outcome.toolCall || (Array.isArray(sdkToolCalls) && sdkToolCalls.length > 0)) return { type: 'tool-call', raw, usage };
    // The finish part seen inside the stream; the SDK's own finish reason when none was seen.
    const finish = outcome.finishReason ?? normaliseFinish(await Promise.resolve(result.finishReason).catch(() => 'unknown'));
    if (finish === 'length') return { type: 'truncated', raw, usage };
    if (finish !== 'stop') return { type: 'unfinished', raw, finishReason: finish, usage };
    if (task.kind === 'prose') {
      const text = normalizeText(raw);
      return text ? { type: 'ok', data: text as T, raw, usage } : { type: 'empty', raw, usage };
    }
    if (!raw.trim()) return { type: 'empty', raw, usage };

    const parsed = parseStructured(raw, task.schema);
    if (parsed.decoded !== undefined && secretsOf(cfg).some((secret) => containsKeyDeep(parsed.decoded, secret))) {
      return { type: 'key', raw: '', usage }; // e.g. hidden with JSON escapes
    }
    return parsed.ok
      ? { type: 'ok', data: parsed.data, raw, usage, fixes: parsed.fixes }
      : { type: 'bad-json', raw, problem: parsed.problem, usage };
  } catch (e) {
    throw toLlmError(e, task.name);
  } finally {
    // Admission ends only when the connection is over: close it if it is somehow still open
    // (e.g. the SDK stopped on an error event) and wait for that, so the next request never overlaps.
    await connection.close();
  }
}

/** Chat streams: report a rejected answer to onRejected, the same codes as tasks plus 'interrupted'. */
async function reportChatOutcome(cfg: LlmConfig, task: string, o: StreamOutcome): Promise<void> {
  const raw = o.keyHit ? undefined : o.text.trim() ? o.text : undefined;
  let r: Omit<RejectedAttempt, 'task' | 'attempt' | 'willRepair'> | undefined;
  if (o.keyHit) r = { code: 'invalid', reason: 'the answer contained a protected credential' };
  else if (o.toolCall) r = { code: 'invalid', reason: 'the answer contained a tool call', rawOutput: raw };
  else if (o.ending !== 'end') r = { code: 'interrupted', reason: o.ending === 'cancel' ? 'the stream was cancelled' : 'the stream failed or the connection dropped', rawOutput: raw };
  else if (o.finishReason === 'length') r = { code: 'truncated', reason: 'cut off at the output limit', rawOutput: raw };
  else if (o.finishReason !== 'stop') r = { code: 'invalid', reason: `the answer did not finish normally (${o.finishReason ?? 'unknown'})`, rawOutput: raw };
  else if (!normalizeText(o.text)) r = { code: 'empty', reason: 'empty answer', rawOutput: raw };
  if (!r) return;
  console.info(`[llm] ${task} chat: rejected (${r.code})`);
  await notifyRejected(cfg, { task, attempt: 1, willRepair: false, ...r });
}

/** The central timeout plus the user's cancel signal. Created only after admission. */
function requestSignal(cfg: LlmConfig, external?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(cfg.timeoutMs);
  return external ? AbortSignal.any([timeout, external]) : timeout;
}

/** Calls the app's onRejected hook, if any. A failing hook never changes the outcome of the task. */
async function notifyRejected(cfg: LlmConfig, rejection: RejectedAttempt): Promise<void> {
  if (!cfg.onRejected) return;
  try {
    await cfg.onRejected(rejection);
  } catch (e) {
    console.warn(`[llm] ${rejection.task}: onRejected hook failed (${e instanceof Error ? e.name : 'error'})`);
  }
}

function toLlmError(e: unknown, name: string): unknown {
  if (e instanceof LlmError) return e;
  if (e instanceof Error && e.name === 'AbortError') return e; // cancelled by the user: not an error to show
  if (e instanceof Error && e.name === 'TimeoutError') {
    return new LlmError('timeout', `The AI took too long for "${name}". Try again.`);
  }
  const status = (e as { statusCode?: number } | null)?.statusCode;
  if (status === 401 || status === 403) {
    return new LlmError('unavailable', `The AI model server refused access for "${name}": the API key is missing or wrong. Check the model server settings.`);
  }
  // Fixed, content-free classification: provider messages can carry response content.
  return new LlmError('unavailable', `The AI model server request failed for "${name}": ${describeFailure(e)}.`);
}

/** Content-free: task name, attempt, status, token counts and issue paths/kinds only. */
function log(name: string, attempt: number, status: string, usage: LanguageModelUsage, issues: ContentIssue[]) {
  console.info(`[llm] ${name} attempt ${attempt}: ${status} (tokens in ${usage.inputTokens ?? '?'} / out ${usage.outputTokens ?? '?'})`);
  if (issues.length) console.info(`[llm] ${name} issues:`, issues.map((i) => `${i.severity} ${i.path} ${i.message}`).join('; '));
}
