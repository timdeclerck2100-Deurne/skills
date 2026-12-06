// Local LLM module — shared template. DO NOT EDIT in a project.
// Safe cosmetic cleanup of model output. Never changes meaning, never truncates content.

import { stripPartialReasoning } from './reasoning';

export function normalizeText(input: string): string {
  let s = input.replace(/<think>[\s\S]*?<\/think>/g, ''); // leftover reasoning
  s = stripPartialReasoning(s); // unclosed block or partial opener ("<thi") at the end
  s = s.trim();
  // Whole answer wrapped in a code fence
  const fence = s.match(/^```[a-zA-Z]*\n([\s\S]*?)\n```$/);
  if (fence) s = fence[1].trim();
  // Whole answer wrapped in quotes
  if (s.length > 1 && /^["“'].*["”']$/s.test(s) && !s.slice(1, -1).match(/["“”]/)) {
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  return s;
}

/** Applies normalizeText to every string in a parsed structured result. */
export function normalizeDeep<T>(value: T): T {
  if (typeof value === 'string') return normalizeText(value) as T;
  if (Array.isArray(value)) return value.map((v) => normalizeDeep(v)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, normalizeDeep(v)]),
    ) as T;
  }
  return value;
}
