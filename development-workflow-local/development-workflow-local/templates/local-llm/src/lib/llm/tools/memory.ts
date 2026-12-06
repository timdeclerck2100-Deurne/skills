// Shared local-LLM module. DO NOT EDIT in a project.
//
// Remember facts (llm.md → Shared tools): durable user preferences and facts noticed in the user's
// own messages. Only when the spec explicitly approves storing user facts. The app owns storage and
// must show the stored facts with delete and an off switch. Never pass model replies or attachment
// text in: only what the user wrote (prompt-injection risk).

import { z } from 'zod/v4';
import { estimateTokens } from '../context';
import { defineStructuredTask, runTask, type LlmResult, type RunOptions } from '../tasks';
import { appRoleOf, assertInput, isRecord, normKey, warnIssue, withIssues } from './shared';
import type { ContentIssue } from '../validation';

/** Most new facts kept from one message. */
export const NEW_FACTS_LIMIT = 3;
/** Longest fact, in characters; longer ones are dropped (never cut). */
export const FACT_MAX_CHARS = 200;

export interface StoredFact {
  /** The app's id */
  id: string;
  text: string;
}

export const rememberFactsTask = defineStructuredTask({
  name: '_tool-remember',
  schema: z.object({
    add: z.array(z.string()).describe('New lasting facts or preferences about the user, one short sentence each; usually none'),
    outdated: z.array(z.string()).describe('Labels (F1, F2, …) of known facts this message contradicts'),
  }),
  runExample: (example) => rememberFacts(example as unknown as RememberInput),
});

export interface RememberInput {
  /** The user's latest message (their own words only) */
  message: string;
  /** Stored facts; the model sees them as F1, F2, … */
  facts: readonly StoredFact[];
  appRole?: string;
}

/** `add`: new fact texts to store; `outdated`: ids of stored facts the message contradicts. */
export async function rememberFacts(input: RememberInput, opts: RunOptions = {}): Promise<LlmResult<{ add: string[]; outdated: string[] }>> {
  assertInput(isRecord(input) && typeof input.message === 'string', 'rememberFacts: message must be a string');
  assertInput(Array.isArray(input.facts) && input.facts.every((f) => isRecord(f) && typeof f.id === 'string' && typeof f.text === 'string'), 'rememberFacts: facts must be { id, text }[]');
  const r = await runTask(
    rememberFactsTask,
    {
      message: input.message.trim() || '(empty)',
      facts: input.facts.length ? input.facts.map((f, i) => `F${i + 1}: ${f.text.replace(/\s+/g, ' ').trim()}`) : '(none)',
      appRole: appRoleOf(input.appRole),
    },
    opts,
  );
  const issues: ContentIssue[] = [];
  const known = new Set(input.facts.map((f) => normKey(f.text)));
  const add: string[] = [];
  for (const raw of r.data.add) {
    const text = raw.replace(/\s+/g, ' ').trim();
    const k = normKey(text);
    if (!k || known.has(k)) continue;
    if (text.length > FACT_MAX_CHARS) {
      issues.push(warnIssue('add', `fact over ${FACT_MAX_CHARS} characters dropped`));
      continue;
    }
    known.add(k);
    add.push(text);
  }
  if (add.length > NEW_FACTS_LIMIT) {
    issues.push(warnIssue('add', `${add.length - NEW_FACTS_LIMIT} facts over the limit dropped`));
    add.length = NEW_FACTS_LIMIT;
  }
  const outdated: string[] = [];
  let unknown = 0;
  for (const label of r.data.outdated) {
    const m = /^\s*F?\s*(\d+)\s*$/i.exec(label);
    const fact = m ? input.facts[Number(m[1]) - 1] : undefined;
    if (!fact) unknown++;
    else if (!outdated.includes(fact.id)) outdated.push(fact.id);
  }
  if (unknown) issues.push(warnIssue('outdated', `${unknown} unknown label${unknown > 1 ? 's' : ''} dropped`));
  return withIssues(r, { add, outdated }, issues);
}

/** Stored facts as "- …" lines for the app's chat prompt, in the given order (pass newest first), within maxTokens. */
export function memoryText(facts: readonly { text: string }[], maxTokens = 500): string {
  const lines: string[] = [];
  let used = 0;
  for (const f of facts) {
    const line = `- ${String(f.text).replace(/\s+/g, ' ').trim()}`;
    if (line === '- ') continue;
    const cost = estimateTokens(line) + 1;
    if (used + cost > maxTokens) break;
    lines.push(line);
    used += cost;
  }
  return lines.join('\n');
}
