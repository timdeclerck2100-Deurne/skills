// Shared local-LLM module (development-workflow-local). DO NOT EDIT in a project.
// App code imports only from '@/lib/llm'. Tests may also import '@/lib/llm/testing'.

export {
  LLM_MODULE_VERSION,
  OUTPUT_TOKEN_MAX,
  THINKING_BUDGET_MAX,
  configureLlm,
  resetLlmConfig,
  getLlmConfig,
  type LlmConfig,
} from './config';
export {
  defineProseTask,
  defineStructuredTask,
  runTask,
  streamChatTask,
  type LlmTask,
  type LlmResult,
  type RunOptions,
} from './tasks';
export { checkLlmHealth, listModels, type LlmHealth } from './health';
/** The message type streamChatTask takes, so app code never imports 'ai' itself. */
export type { ModelMessage } from 'ai';
export { withModelServerSlot, serverKey } from './queue';
export type { AdmissionServer, RejectedAttempt } from './config';
export { LlmError, type LlmErrorCode } from './errors';
export { renderPrompt, templateWords, type PromptVars, type PromptValue } from './prompts';
export { estimateTokens, messagesSize, outputLimits, requestSettings } from './context';
export { extractJson } from './json';
export {
  words,
  sentences,
  items,
  notEmpty,
  check,
  each,
  evaluate,
  acceptedRange,
  countWords,
  countSentences,
  type ContentRule,
  type ContentIssue,
  type ToleranceOptions,
} from './validation';
export * from './tools';
