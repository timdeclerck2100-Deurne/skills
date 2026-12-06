// The project's AI tasks: one place for every task's settings (llm.md rule 7).
// Project-owned: add a task here, plus prompts/<name>.md and test/prompt-examples/<name>/ (3–5 examples).

import { z } from 'zod/v4';
import { defineProseTask, defineStructuredTask, items, sentences, words, type LlmTask } from '@/lib/llm';
// Shared tools the app uses: add their tasks to TASKS below, e.g. TOOL_TASKS.askQuestions (import TOOL_TASKS from '@/lib/llm').

// --- Module self-check (keep: verifies the whole path when the module is installed and in every prompt check) ---

export const selfcheckProse = defineProseTask({
  name: '_selfcheck-prose',
  rules: [sentences('text', (t) => t, 2)],
});

export const selfcheckStructured = defineStructuredTask({
  name: '_selfcheck-structured',
  schema: z.object({
    title: z.string().describe('Short title'),
    ideas: z.array(z.object({ name: z.string(), pitch: z.string().describe('About 15 words') })),
  }),
  rules: [items('ideas', (d) => d.ideas, 3), words('ideas[0].pitch', (d) => d.ideas[0]?.pitch ?? '', 15)],
});

// --- Project tasks ---

// export const summary = defineProseTask({ name: 'summary', rules: [sentences('text', (t) => t, 3)] });

/** Every task, for scripts/llm-prompt-check.ts. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TASKS: LlmTask<any>[] = [selfcheckProse, selfcheckStructured /*, TOOL_TASKS.askQuestions */];
