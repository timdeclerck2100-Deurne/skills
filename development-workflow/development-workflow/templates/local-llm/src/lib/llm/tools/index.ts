// Shared local-LLM module. DO NOT EDIT in a project.
// The shared tools (llm.md → Shared tools). Apps import them from '@/lib/llm'.

import type { LlmTask } from '../tasks';
import { askQuestionsTask } from './questions';
import { compactConversationTask, conversationTitleTask } from './conversation';
import { followUpSuggestionsTask } from './suggestions';
import { routeIntentTask } from './route';
import { extractFieldsTask } from './extract';
import { rememberFactsTask } from './memory';

export * from './questions';
export * from './conversation';
export * from './suggestions';
export * from './route';
export * from './extract';
export * from './memory';

/**
 * Every tool task, for src/ai/tasks.ts TASKS (prompt checks). Add only the tools the app uses,
 * e.g. `TOOL_TASKS.askQuestions`, or all of them with `...Object.values(TOOL_TASKS)`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const TOOL_TASKS: Record<'askQuestions' | 'conversationTitle' | 'compactConversation' | 'followUpSuggestions' | 'routeIntent' | 'extractFields' | 'rememberFacts', LlmTask<any>> = {
  askQuestions: askQuestionsTask,
  conversationTitle: conversationTitleTask,
  compactConversation: compactConversationTask,
  followUpSuggestions: followUpSuggestionsTask,
  routeIntent: routeIntentTask,
  extractFields: extractFieldsTask,
  rememberFacts: rememberFactsTask,
};
