// Shared local-LLM module. DO NOT EDIT in a project.
//
// Follow-up suggestions (llm.md → Shared tools): about 3 short next questions after a reply, shown
// as chips. Only when the spec asks: it is one more queued model call per reply. Run it after the
// reply has finished, pass an abortSignal, and drop it when the user sends a new message first.

import { z } from 'zod/v4';
import { defineStructuredTask, runTask, type LlmResult, type RunOptions } from '../tasks';
import { check, countWords, items, type ContentIssue } from '../validation';
import { appRoleOf, assertInput, normKey, orNone, warnIssue, withIssues } from './shared';

/** Most suggestions returned. */
export const SUGGESTION_LIMIT = 4;

export const followUpSuggestionsTask = defineStructuredTask({
  name: '_tool-follow-ups',
  schema: z.object({
    suggestions: z.array(z.string()).describe('About 3 short next questions the user might ask, in the user\'s voice'),
  }),
  postProcess: (d) => {
    const seen = new Set<string>();
    const suggestions = d.suggestions
      .map((s) => s.replace(/\s+/g, ' ').trim().replace(/^(?:[-*•]\s*|\d+[.)]\s+)/, ''))
      .filter((s) => {
        const k = normKey(s);
        if (!k || seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, SUGGESTION_LIMIT); // extras are dropped in code (rule 1), never a failure
    return { suggestions };
  },
  rules: [
    items('suggestions', (d) => d.suggestions, 3),
    check('suggestions', (d) => d.suggestions.every((s) => countWords(s) <= 16), 'a suggestion is longer than about 16 words'),
  ],
  runExample: (example) => followUpSuggestions(example as unknown as FollowUpInput),
});

export interface FollowUpInput {
  /** conversationText() of the last few turns, including the latest reply */
  conversation: string;
  /** The user's last message: a suggestion that repeats it is dropped */
  lastUserMessage?: string;
  appRole?: string;
}

export async function followUpSuggestions(input: FollowUpInput, opts: RunOptions = {}): Promise<LlmResult<{ suggestions: string[] }>> {
  assertInput(typeof input?.conversation === 'string', 'followUpSuggestions: conversation must be a string');
  const r = await runTask(followUpSuggestionsTask, { conversation: orNone(input.conversation), appRole: appRoleOf(input.appRole) }, opts);
  const issues: ContentIssue[] = [];
  const last = normKey(input.lastUserMessage ?? '');
  const suggestions = r.data.suggestions.filter((s) => !last || normKey(s) !== last);
  if (suggestions.length < r.data.suggestions.length) issues.push(warnIssue('suggestions', 'suggestion repeating the last message dropped'));
  return withIssues(r, { suggestions }, issues);
}
