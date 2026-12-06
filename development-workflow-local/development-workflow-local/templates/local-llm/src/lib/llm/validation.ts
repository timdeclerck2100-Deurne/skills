// Shared local-LLM module. DO NOT EDIT in a project.
//
// Tolerant content validation (llm.md rule 1). Local models vary from run to run, so counts
// are targets with bands, never exact values:
//
//   within ±tolerance (default 30%)       → ok
//   within ±hardTolerance (default 60%)   → warn: accepted and saved unchanged, issue logged
//   beyond hardTolerance, or empty         → fail: invalid output → one repair attempt
//
// Bands are rounded outward and never narrower than the minimum slack (±1 sentence or item,
// ±2 words). Structure (valid JSON, required fields, enum values) is not checked here:
// json.ts extracts the JSON and the task's zod schema checks it first.

export type Severity = 'ok' | 'warn' | 'fail';

export interface ContentIssue {
  path: string;
  severity: Exclude<Severity, 'ok'>;
  message: string;
}

export type ContentRule<T> = (data: T) => ContentIssue[];

export interface ToleranceOptions {
  /** Relative deviation that is fully accepted. Default 0.3. */
  tolerance?: number;
  /** Relative deviation still accepted with a warning. Default 0.6. */
  hardTolerance?: number;
}

const DEFAULTS = { tolerance: 0.3, hardTolerance: 0.6 };

export function countWords(s: string): number {
  return s.trim() ? s.trim().split(/\s+/).length : 0;
}

export function countSentences(s: string): number {
  if (!s.trim()) return 0;
  const parts = s.split(/(?<=[.!?…])\s+(?=[\p{Lu}\d"“'(])/u).filter((p) => p.trim());
  return Math.max(1, parts.length);
}

/** The accepted range for a target, as written in plans: target 100 → 70–130 (ok), 40–160 (warn). */
export function acceptedRange(target: number, opts: ToleranceOptions = {}, minSlack = 1) {
  const { tolerance, hardTolerance } = { ...DEFAULTS, ...opts };
  const soft = Math.max(target * tolerance, minSlack);
  const hard = Math.max(target * hardTolerance, minSlack * 2);
  return {
    ok: [Math.max(1, Math.floor(target - soft)), Math.ceil(target + soft)] as const,
    warn: [Math.max(1, Math.floor(target - hard)), Math.ceil(target + hard)] as const,
  };
}

function band(path: string, what: string, actual: number, target: number, opts: ToleranceOptions, minSlack: number): ContentIssue[] {
  if (actual === 0 && target > 0) return [{ path, severity: 'fail', message: `${what}: empty (target ${target})` }];
  const r = acceptedRange(target, opts, minSlack);
  if (actual >= r.ok[0] && actual <= r.ok[1]) return [];
  const severity = actual >= r.warn[0] && actual <= r.warn[1] ? 'warn' : 'fail';
  return [{ path, severity, message: `${what}: ${actual} (target ${target}, accepted ${r.ok[0]}–${r.ok[1]})` }];
}

/** Word count as a target, never a hard limit. */
export function words<T>(path: string, get: (d: T) => string, target: number, opts: ToleranceOptions = {}): ContentRule<T> {
  return (d) => band(path, 'words', countWords(get(d) ?? ''), target, opts, 2);
}

/** Sentence count as a target. A 1-sentence target accepts 1–2 (warn up to 3). */
export function sentences<T>(path: string, get: (d: T) => string, target: number, opts: ToleranceOptions = {}): ContentRule<T> {
  return (d) => band(path, 'sentences', countSentences(get(d) ?? ''), target, opts, 1);
}

/**
 * Number of list items. Default: a target with tolerance (at least ±1).
 * `exact: true` only when the spec needs an exact count: then postProcess drops extras in code
 * and any other count is invalid.
 */
export function items<T>(
  path: string,
  get: (d: T) => readonly unknown[],
  target: number,
  opts: ToleranceOptions & { exact?: boolean } = {},
): ContentRule<T> {
  return (d) => {
    const n = (get(d) ?? []).length;
    if (opts.exact) return n === target ? [] : [{ path, severity: 'fail', message: `items: ${n} (exactly ${target} needed)` }];
    return band(path, 'items', n, target, opts, 1);
  };
}

/** Text must contain something. */
export function notEmpty<T>(path: string, get: (d: T) => string | undefined | null): ContentRule<T> {
  return (d) => ((get(d) ?? '').trim() ? [] : [{ path, severity: 'fail', message: 'empty' }]);
}

/** Custom check. Default 'warn'; 'fail' only when the output is unusable. */
export function check<T>(path: string, ok: (d: T) => boolean, message: string, severity: 'warn' | 'fail' = 'warn'): ContentRule<T> {
  return (d) => (ok(d) ? [] : [{ path, severity, message }]);
}

/** Applies a rule to every element of a list; the path gets [i]. */
export function each<T, I>(path: string, get: (d: T) => readonly I[], rule: (itemPath: string) => ContentRule<I>): ContentRule<T> {
  return (d) => (get(d) ?? []).flatMap((it, i) => rule(`${path}[${i}]`)(it));
}

export function evaluate<T>(data: T, rules: readonly ContentRule<T>[] = []): { status: Severity; issues: ContentIssue[] } {
  const issues = rules.flatMap((r) => r(data));
  const status: Severity = issues.some((i) => i.severity === 'fail') ? 'fail' : issues.length ? 'warn' : 'ok';
  return { status, issues };
}
