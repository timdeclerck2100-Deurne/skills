// Shared local-LLM module. DO NOT EDIT in a project.
// Small helpers shared by the tools (src/lib/llm/tools/*). Not exported from '@/lib/llm'.

import type { LanguageModelUsage } from 'ai';
import type { LlmResult } from '../tasks';
import type { ContentIssue } from '../validation';

/** Used when the app passes no appRole: tool prompts always get a value. */
export const DEFAULT_APP_ROLE = 'a general assistant';

/** Comparison key: lower case, accents removed, only letters and digits. */
export function normKey(s: string): string {
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Words of a text as comparison keys (letters and digits only). */
export function normWords(s: string): string[] {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Placeholder values must never be empty-looking to the model. */
export function orNone(s: string | undefined | null): string {
  const t = (s ?? '').trim();
  return t ? t : '(none)';
}

export function appRoleOf(appRole: string | undefined): string {
  const t = (appRole ?? '').replace(/\s+/g, ' ').trim();
  return t || DEFAULT_APP_ROLE;
}

export const warnIssue = (path: string, message: string): ContentIssue => ({ path, severity: 'warn', message });

/** A tool result: the task result with the tool's own code-side issues added (warn only). */
export function withIssues<T, D>(r: LlmResult<D>, data: T, extra: ContentIssue[]): LlmResult<T> {
  const issues = [...r.issues, ...extra];
  if (extra.length) console.info(`[llm] tool issues:`, extra.map((i) => `${i.severity} ${i.path} ${i.message}`).join('; '));
  return { ...r, data, issues, status: issues.length ? 'warn' : r.status };
}

/** Adds token counts of several calls (compaction in chunks). */
export function addUsage(a: LanguageModelUsage | undefined, b: LanguageModelUsage): LanguageModelUsage {
  if (!a) return b;
  const sum = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0));
  return {
    ...b,
    inputTokens: sum(a.inputTokens, b.inputTokens),
    outputTokens: sum(a.outputTokens, b.outputTokens),
    totalTokens: sum(a.totalTokens, b.totalTokens),
  };
}

/** Programmer errors in tool input (wrong shapes from app code), thrown before any model call. */
export function assertInput(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TypeError(`[llm tools] ${message}`);
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
