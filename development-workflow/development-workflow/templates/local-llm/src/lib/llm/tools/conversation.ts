// Shared local-LLM module. DO NOT EDIT in a project.
//
// Conversation tools (llm.md → Shared tools):
//   conversationText()     a chat as one budget-limited text value for tool prompts (code only)
//   conversationTitle()    a short chat title (only when the spec asks); fallbackTitle() without a model
//   planCompaction()       whether a chat needs compacting, and which turns (code only)
//   compactConversation()  an updated summary of the older turns, in as many calls as the context needs
// A turn is one message (user or assistant). Compaction starts above 85% of the context per request
// and always keeps the last 6 turns word for word; the summary is about 1 500 words for long histories.

import { getLlmConfig } from '../config';
import { estimateTokens } from '../context';
import { LlmError } from '../errors';
import { defineProseTask, runTask, type LlmResult, type LlmTask, type RunOptions } from '../tasks';
import { acceptedRange, countWords, words, type ContentIssue, type ContentRule } from '../validation';
import { addUsage, appRoleOf, assertInput, isRecord, orNone } from './shared';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  /** Attachment notes only; their data is never sent to tools */
  attachments?: readonly { kind: 'image' | 'file'; name?: string }[];
}

/** Compaction starts when the chat uses more than this share of the context per request. */
export const COMPACT_AT = 0.85;
/** Turns (messages) always kept word for word after compaction. */
export const KEEP_RECENT_TURNS = 6;
/** Summary length target for long histories, in words. */
export const SUMMARY_WORDS = 1500;

const SUMMARY_MIN_WORDS = 150;
/** Shorter histories get a proportionally shorter summary (share of their words). */
const SUMMARY_SHARE = 0.4;
/** Room kept free in every compaction call for thinking and a ~2 000-word answer. */
const COMPACT_OUTPUT_RESERVE = 8192;
/** The compaction template's own text and the module's overhead, in tokens (estimate). */
const COMPACT_TEMPLATE_TOKENS = 700;
/** A 1 500-word summary, in tokens (estimate, ~1.4 tokens per word). */
const SUMMARY_TOKENS = Math.ceil(SUMMARY_WORDS * 1.4);
/** Room a chat reply always needs (thinking + answer minimums of context.ts, plus margin): on small contexts the limit is below 85%. */
const REPLY_RESERVE = 4096;

function checkTurns(turns: readonly ChatTurn[], fn: string) {
  assertInput(Array.isArray(turns), `${fn}: turns must be an array`);
  for (const t of turns) {
    assertInput(isRecord(t) && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string', `${fn}: every turn needs role 'user' | 'assistant' and text`);
  }
}

function turnLine(t: ChatTurn): string {
  const notes = (t.attachments ?? []).map((a) => (a.kind === 'image' ? '[image]' : `[file${a.name ? `: ${a.name}` : ''}]`));
  const text = [t.text.trim(), ...notes].filter(Boolean).join(' ');
  return `${t.role === 'user' ? 'User' : 'Assistant'}: ${text || '(empty)'}`;
}

/** Shortens input text (never model output) to about `tokens`, with a visible marker. */
function shorten(text: string, tokens: number): string {
  const chars = Math.max(0, Math.floor(tokens * 3.5) - 4);
  return text.length <= chars ? text : `${text.slice(0, chars).trimEnd()} […]`;
}

/**
 * A chat (oldest turn first) as one text value for tool prompts: `User:` / `Assistant:` lines, newest
 * turns kept and oldest dropped first to stay within `maxTokens`; a summary from compaction goes on top.
 * A turn is never cut in half, except a newest turn that alone is over the budget (shortened with […]).
 * Returns '' for no turns and no summary.
 */
export function conversationText(turns: readonly ChatTurn[], opts: { summary?: string | null; maxTokens?: number } = {}): string {
  checkTurns(turns, 'conversationText');
  const budget = Math.max(64, Number.isFinite(opts.maxTokens) ? (opts.maxTokens as number) : 4000);
  const summary = opts.summary?.trim() ? `Earlier (summary): ${opts.summary.trim()}` : '';
  let used = summary ? estimateTokens(summary) + 1 : 0;
  const head = summary && used > budget / 2 ? shorten(summary, Math.floor(budget / 2)) : summary;
  if (head !== summary) used = estimateTokens(head) + 1;

  const kept: string[] = [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const line = turnLine(turns[i]);
    const cost = estimateTokens(line) + 1;
    if (used + cost <= budget) {
      kept.unshift(line);
      used += cost;
    } else {
      if (!kept.length) kept.unshift(shorten(line, budget - used));
      break;
    }
  }
  return [head, ...kept].filter(Boolean).join('\n');
}

// ---------------------------------------------------------------------------
// Title

export const conversationTitleTask = defineProseTask({
  name: '_tool-title',
  postProcess: cleanTitle,
  rules: [words('title', (t) => t, 5)],
  runExample: (example) => conversationTitle(example as unknown as TitleInput),
});

export interface TitleInput {
  /** The first user message */
  first: string;
  /** The first reply, when there is one */
  reply?: string;
  appRole?: string;
}

/** A short chat title. Only when the spec asks for titles; on LlmError keep fallbackTitle(). */
export async function conversationTitle(input: TitleInput, opts: RunOptions = {}): Promise<LlmResult<string>> {
  assertInput(typeof input?.first === 'string', 'conversationTitle: first must be a string');
  return runTask(
    conversationTitleTask,
    {
      first: orNone(shorten(input.first, 450)),
      reply: orNone(shorten(input.reply ?? '', 450)),
      appRole: appRoleOf(input.appRole),
    },
    opts,
  );
}

/** One line; no lead-in line ("Here is a title:"), "Title:" prefix, markdown, wrapping quotes or trailing punctuation. Exported for tests. */
export function cleanTitle(text: string): string {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const line = (lines.length > 1 && lines[0].endsWith(':') ? lines[1] : lines[0]) ?? '';
  let t = line
    .replace(/^#+\s*/, '')
    .replace(/^\*\*(.*)\*\*$/, '$1')
    .replace(/^title\s*:\s*/i, '')
    .trim();
  // Only a matching pair of quotes around the whole title is removed ("'Soup' tips" keeps its quotes).
  const pairs: Record<string, string> = { '"': '"', '“': '”', "'": "'", '‘': '’', '`': '`' };
  if (t.length > 1 && pairs[t[0]] === t[t.length - 1]) t = t.slice(1, -1).trim();
  return t.replace(/[.!?:;,]+$/, '').trim();
}

/** A title without a model: the first words of the first message. */
export function fallbackTitle(text: string, maxWords = 6, maxChars = 60): string {
  const w = (text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  let t = w.slice(0, maxWords).join(' ').replace(/[.!?:;,]+$/, '');
  let more = w.length > maxWords;
  if (Array.from(t).length > maxChars) {
    t = Array.from(t).slice(0, maxChars).join('').trimEnd(); // a title shown in a list, not model output
    more = true;
  }
  return t ? (more ? `${t}…` : t) : 'New chat';
}

// ---------------------------------------------------------------------------
// Compaction

export type CompactionPlan =
  | { needed: false; tokens: number; limit: number }
  | {
      needed: true;
      tokens: number;
      limit: number;
      /** Turns to fold into the summary (oldest first); may be empty when only recent turns are left */
      older: ChatTurn[];
      /** The last turns, kept word for word */
      recent: ChatTurn[];
      /**
       * false: even a full summary plus the recent turns won't fit (e.g. a few huge messages). Compacting
       * still helps when `older` isn't empty; the next reply may fail with LlmError('context'): tell the
       * user to start a new chat or shorten the message.
       */
      fits: boolean;
    };

/**
 * Whether a chat needs compacting before the next reply. Counts the app's chat system prompt, the
 * current summary and every turn (attachments at the central attachment cost), against 85% of the
 * context per request, or less on small contexts so the reply always keeps the room it needs.
 * Code only; reads the central config. Compaction itself needs a context of about 10 000 tokens or more.
 */
export async function planCompaction(
  turns: readonly ChatTurn[],
  opts: { summary?: string | null; systemPrompt?: string; keepRecent?: number } = {},
): Promise<CompactionPlan> {
  checkTurns(turns, 'planCompaction');
  const cfg = await getLlmConfig();
  const keep = Math.max(1, Math.floor(opts.keepRecent ?? KEEP_RECENT_TURNS));
  const size = (list: readonly ChatTurn[]) =>
    list.reduce((n, t) => n + estimateTokens(t.text) + (t.attachments?.length ?? 0) * cfg.attachmentTokens + 4, 0);
  const base = estimateTokens(opts.systemPrompt ?? '') + estimateTokens(opts.summary ?? '');
  const tokens = base + size(turns);
  const limit = Math.max(0, Math.min(Math.floor(cfg.contextPerRequest * COMPACT_AT), cfg.contextPerRequest - REPLY_RESERVE));
  if (tokens <= limit) return { needed: false, tokens, limit };
  const older = turns.slice(0, Math.max(0, turns.length - keep));
  const recent = turns.slice(Math.max(0, turns.length - keep));
  const fits = estimateTokens(opts.systemPrompt ?? '') + SUMMARY_TOKENS + size(recent) <= limit;
  return { needed: true, tokens, limit, older: [...older], recent: [...recent], fits };
}

export interface CompactInput {
  /** The current summary, when the chat was compacted before */
  summary?: string | null;
  /** Turns to fold in (planCompaction().older), oldest first */
  older: readonly ChatTurn[];
  appRole?: string;
}

/**
 * Target words for a summary of `sourceWords` words (previous summary + new turns): 40% of the
 * source, at least 150 and at most 1 500, and never shorter than the previous summary (a small new
 * chunk must not make the model shrink what it already kept).
 */
export function summaryTarget(sourceWords: number, previousSummaryWords = 0): number {
  const share = Math.max(SUMMARY_MIN_WORDS, Math.round(sourceWords * SUMMARY_SHARE), previousSummaryWords);
  return Math.min(SUMMARY_WORDS, share);
}

/**
 * Length of a text in words, also for scripts without spaces (Chinese, Japanese, …) and long
 * unbroken strings: the larger of the word count and characters / 6.
 */
export function textWords(text: string): number {
  return Math.max(countWords(text), Math.round(text.replace(/\s+/g, '').length / 6));
}

/** The words band of validation.ts, measured with textWords. */
function summaryLength(target: number): ContentRule<string> {
  return (t) => {
    const n = textWords(t);
    const r = acceptedRange(target, {}, 2);
    if (n === 0) return [{ path: 'summary', severity: 'fail', message: `words: empty (target ${target})` }];
    if (n >= r.ok[0] && n <= r.ok[1]) return [];
    const severity = n >= r.warn[0] && n <= r.warn[1] ? 'warn' : 'fail';
    return [{ path: 'summary', severity, message: `words: ${n} (target ${target}, accepted ${r.ok[0]}–${r.ok[1]})` }];
  };
}

function compactTask(target: number): LlmTask<string> {
  return defineProseTask({ name: '_tool-compact', rules: [summaryLength(target)] });
}

export const compactConversationTask: LlmTask<string> = {
  ...compactTask(SUMMARY_WORDS),
  runExample: (example) =>
    compactConversation({
      summary: typeof example.summary === 'string' ? example.summary : null,
      older: example.older as ChatTurn[],
      appRole: typeof example.appRole === 'string' ? example.appRole : undefined,
    }),
};

/**
 * Folds the older turns into an updated summary. Works in chunks that fit the context (each chunk's
 * summary is the next chunk's input); every chunk is one normal runTask call: queued, cancellable,
 * failing with LlmError (Retry). `data` is the new summary; issues of all calls are kept.
 */
export async function compactConversation(input: CompactInput, opts: RunOptions = {}): Promise<LlmResult<string> & { calls: number }> {
  assertInput(isRecord(input), 'compactConversation: input must be an object');
  checkTurns(input.older, 'compactConversation');
  const started = Date.now();
  const cfg = await getLlmConfig();
  const appRole = appRoleOf(input.appRole);
  let summary = input.summary?.trim() ?? '';
  if (!input.older.length) {
    // Nothing to fold in (planCompaction can return older: [] when only recent turns are large): no call.
    return { data: summary, status: 'ok', issues: [], repaired: false, usage: {} as LlmResult<string>['usage'], ms: 0, calls: 0 };
  }

  const pending = input.older.map(turnLine);
  const issues: ContentIssue[] = [];
  let usage: LlmResult<string>['usage'] | undefined;
  let repaired = false;
  let calls = 0;

  while (pending.length) {
    if (opts.abortSignal?.aborted) throw opts.abortSignal.reason ?? new DOMException('Aborted', 'AbortError');
    const room = cfg.contextPerRequest - COMPACT_OUTPUT_RESERVE - COMPACT_TEMPLATE_TOKENS - estimateTokens(summary);
    if (room < 1000) {
      throw new LlmError('context', 'The context per request is too small to compact this conversation. Raise the context size of the model server.');
    }
    const chunk: string[] = [];
    let used = 0;
    while (pending.length) {
      const cost = estimateTokens(pending[0]) + 1;
      if (used + cost <= room) {
        chunk.push(pending.shift() as string);
        used += cost;
      } else if (!chunk.length) {
        // One turn larger than the room: split it (input only; nothing is lost, the rest follows).
        const chars = Math.floor(room * 3.5) - 16;
        const piece = pending[0].slice(0, chars);
        pending[0] = `(continued) ${pending[0].slice(chars)}`;
        chunk.push(`${piece} (continues)`);
        break;
      } else break;
    }
    const older = chunk.join('\n');
    const target = summaryTarget(textWords(summary) + textWords(older), textWords(summary));
    const r = await runTask(compactTask(target), { summary: orNone(summary), older, target, appRole }, opts);
    calls++;
    summary = r.data;
    issues.push(...r.issues);
    repaired ||= r.repaired;
    usage = addUsage(usage, r.usage);
  }
  return {
    data: summary,
    status: issues.length ? 'warn' : 'ok',
    issues,
    repaired,
    usage: usage as LlmResult<string>['usage'],
    ms: Date.now() - started,
    calls,
  };
}
