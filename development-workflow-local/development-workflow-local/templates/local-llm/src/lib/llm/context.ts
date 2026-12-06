// Shared local-LLM module. DO NOT EDIT in a project.
// Output limits per call, from the central config only (llm.md rule 7). Thinking is always on.

import type { ModelMessage } from 'ai';
import type { LlmConfig } from './config';
import { LlmError } from './errors';
import { PROVIDER_NAME } from './provider';

/** Rough estimate, deliberately pessimistic (~3.5 chars per token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

/**
 * What a conversation costs in the context, for the pre-check only (messages are never changed):
 * the text of text and reasoning parts, and the number of image/file attachments, which are counted
 * at a fixed central cost instead of their bytes (base64 data is never counted as text).
 */
export function messagesSize(messages: ModelMessage[]): { text: string; attachments: number } {
  let attachments = 0;
  const text = messages
    .map((m) => {
      if (typeof m.content === 'string') return m.content;
      return (m.content as unknown[])
        .map((part) => {
          const p = part as { type?: string; text?: unknown; input?: unknown; output?: unknown };
          if (p.type === 'text' || p.type === 'reasoning') return typeof p.text === 'string' ? p.text : '';
          if (p.type === 'image' || p.type === 'file') {
            attachments++;
            return '';
          }
          if (p.type === 'tool-call') return JSON.stringify(p.input ?? '');
          if (p.type === 'tool-result') return JSON.stringify(p.output ?? '');
          return '';
        })
        .filter(Boolean) // attachments and empty parts add no separator
        .join('\n');
    })
    .filter(Boolean)
    .join('\n');
  return { text, attachments };
}

/** Smallest room for an answer (after thinking) that still makes a call worthwhile. */
const MIN_ANSWER_TOKENS = 1024;
/** Smallest useful thinking budget (OpenCode drops a thinking variant below Anthropic's 1 024 minimum). */
const MIN_THINKING_BUDGET = 1024;
const TEMPLATE_OVERHEAD = 256;

export interface OutputLimits {
  /** Sent as max_tokens: thinking + answer. */
  maxOutputTokens: number;
  /** Sent as reasoning_budget_tokens. Thinking is always on. */
  thinkingBudget: number;
}

/**
 * Like OpenCode: max output = min(configured max, what the context still holds);
 * thinking budget = min(configured budget, floor(max output / 2 - 1)).
 * Throws before calling the server when the prompt leaves too little room.
 */
export function outputLimits(cfg: LlmConfig, promptText: string, attachments = 0): OutputLimits {
  const room = cfg.contextPerRequest - estimateTokens(promptText) - attachments * cfg.attachmentTokens - TEMPLATE_OVERHEAD;
  const maxOutputTokens = Math.min(cfg.maxOutputTokens, room);
  const thinkingBudget = Math.min(cfg.thinkingBudget, Math.floor(maxOutputTokens / 2 - 1));
  if (maxOutputTokens - thinkingBudget < MIN_ANSWER_TOKENS || thinkingBudget < MIN_THINKING_BUDGET) {
    throw new LlmError(
      'context',
      `Prompt too large: about ${cfg.contextPerRequest - room} tokens of ${cfg.contextPerRequest} used, too little room for thinking and an answer. Trim or summarise the input.`,
    );
  }
  return { maxOutputTokens, thinkingBudget };
}

/**
 * The only generation settings the app sends. Sampling (temperature, top_p, top_k, min_p) and
 * thinking on/off are llama.cpp's domain: set them on llama-server, never in the app.
 * `reasoning_budget_tokens` is the canonical per-request field; `thinking_budget_tokens` is its
 * alias, read by older builds.
 */
export function requestSettings(limits: OutputLimits) {
  return {
    maxOutputTokens: limits.maxOutputTokens,
    providerOptions: {
      [PROVIDER_NAME]: {
        reasoning_budget_tokens: limits.thinkingBudget,
        thinking_budget_tokens: limits.thinkingBudget,
      },
    },
  };
}
