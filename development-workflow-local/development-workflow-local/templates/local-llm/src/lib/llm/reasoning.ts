// Shared local-LLM module. DO NOT EDIT in a project.
//
// Partial reasoning tags. The reasoning middleware moves complete <think>…</think> blocks out of the
// answer, but when a stream ends on an incomplete opener (e.g. "<thi") it flushes that prefix as
// answer text. This outer middleware holds back a trailing prefix of "<think>" in each text stream
// and drops it only when the text ends there; anything that turns out to be ordinary text is passed on.

import type { LanguageModelMiddleware } from 'ai';

const OPENER = '<think>';

/** The longest suffix of `s` that is a proper or full prefix of "<think>" (empty if none). */
export function partialOpenerSuffix(s: string): string {
  for (let k = Math.min(OPENER.length, s.length); k >= 1; k--) {
    const tail = s.slice(-k);
    if (OPENER.startsWith(tail)) return tail;
  }
  return '';
}

/** At the end of a text: a held-back "<t" … "<think>" is a reasoning tag fragment; a lone "<" is text. */
export function isTagFragment(held: string): boolean {
  return held.length >= 2;
}

/** Final-text clean-up with the same rule, plus an unclosed reasoning block at the end. */
export function stripPartialReasoning(text: string): string {
  let s = text.replace(/<think>(?![\s\S]*<\/think>)[\s\S]*$/, ''); // unclosed block at the end
  const held = partialOpenerSuffix(s);
  if (held && isTagFragment(held)) s = s.slice(0, -held.length);
  return s;
}

type Part = { type: string; id?: string; delta?: string };

export function dropPartialReasoningTag(): LanguageModelMiddleware {
  return {
    wrapStream: async ({ doStream }) => {
      const { stream, ...rest } = await doStream();
      const held = new Map<string, string>();
      const flush = (id: string, controller: TransformStreamDefaultController<Part>) => {
        const h = held.get(id) ?? '';
        held.delete(id);
        if (h && !isTagFragment(h)) controller.enqueue({ type: 'text-delta', id, delta: h });
      };
      const transform = new TransformStream<Part, Part>({
        transform(part, controller) {
          if (part.type === 'text-delta' && typeof part.delta === 'string') {
            const id = part.id ?? '';
            const combined = (held.get(id) ?? '') + part.delta;
            const tail = partialOpenerSuffix(combined);
            held.set(id, tail);
            const emit = tail ? combined.slice(0, -tail.length) : combined;
            if (emit) controller.enqueue({ ...part, delta: emit });
            return;
          }
          if (part.type === 'text-end') flush(part.id ?? '', controller);
          controller.enqueue(part);
        },
        flush(controller) {
          for (const id of [...held.keys()]) flush(id, controller);
        },
      });
      return { stream: (stream as ReadableStream<Part>).pipeThrough(transform) as typeof stream, ...rest };
    },
  };
}
