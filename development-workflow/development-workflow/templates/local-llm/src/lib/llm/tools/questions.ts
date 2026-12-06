// Shared local-LLM module. DO NOT EDIT in a project.
//
// Ask questions (tool) and the code helpers every questions card uses (llm.md → Shared tools):
//   askQuestions()          the model decides whether it needs facts or preferences from the user (0–6 questions)
//   buildQuestion()         questions the app builds itself (no 6 limit: that limit is for model-written ones)
//   buildConfirmQuestion()  a one-option confirm question before an action with side effects (no model call)
//   validateAnswers()       all-or-nothing check of the answers of one card
//   formatAnswers()         the one user message that records the answers
//   matchOwnAnswer()        maps typed text to exactly one option, or says it can't
// The app owns the card UI, storage and the flow: after answers are sent, the next reply runs once
// with them and never calls askQuestions again for that reply.

import { z } from 'zod/v4';
import { defineStructuredTask, runTask, type LlmResult, type RunOptions } from '../tasks';
import type { ContentIssue } from '../validation';
import { appRoleOf, assertInput, isRecord, normKey, normWords, orNone, warnIssue, withIssues } from './shared';

/** Most questions the model may ask in one card (spec maximum; extras are dropped with a warning). */
export const QUESTION_LIMIT = 6;
/** Longest own answer, in characters (code points), after trimming. */
export const OWN_ANSWER_MAX = 4000;

export interface QuestionOption {
  value: string;
  label: string;
}

export interface Question {
  id: string;
  prompt: string;
  /** single = exactly one of (one option | own text); multiple = one or more options and/or own text */
  kind: 'single' | 'multiple';
  /** [] with ownAnswer 'text' = own text required; [] with ownAnswer 'none' = the app's own picker */
  options: QuestionOption[];
  /** 'none' when the app supplies its own answer path (e.g. an image picker) */
  ownAnswer: 'text' | 'none';
  /** true: own text must match exactly one option (matchOwnAnswer); it then counts as that pick */
  mapOwnAnswer: boolean;
  /** Confirm question (buildConfirmQuestion): own text that doesn't match points to cancelling */
  confirm?: boolean;
}

export interface Answer {
  /** Picked option values */
  picked?: readonly string[];
  /** The user's own text */
  own?: string | null;
  /** Questions with ownAnswer 'none' and no options: the app's text for its own pick (e.g. "Image 1: cat.png") */
  display?: string | null;
}

/** An answer after validateAnswers: own text trimmed (or null), mapped own text moved into picked. */
export interface ValidAnswer {
  picked: string[];
  own: string | null;
  display: string | null;
}

export type AnswerCheck =
  | { ok: true; answers: Record<string, ValidAnswer> }
  | { ok: false; errors: { questionId: string; message: string }[] };

// ---------------------------------------------------------------------------
// Model-written questions

const askSchema = z.object({
  questions: z.array(
    z.object({
      question: z.string().describe('One short question to the user'),
      kind: z.enum(['single', 'multiple']).describe('single = the user picks one; multiple = the user may pick several'),
      options: z.array(z.string()).describe('2 to 5 short, distinct choices; no "Other" choice (the app adds an own-answer field)'),
    }),
  ).describe('Empty when no question is needed'),
});

export const askQuestionsTask = defineStructuredTask({
  name: '_tool-ask-questions',
  schema: askSchema,
  runExample: (example) => askQuestions(example as unknown as AskQuestionsInput),
});

export interface AskQuestionsInput {
  /** The user's latest message */
  request: string;
  /** conversationText() of the selected path, without the latest message */
  conversation?: string;
  /** Earlier question/answer pairs on the path (formatAnswers output), when any */
  answered?: string;
  /** Notes about attachments of the latest message, e.g. ["image", "file: notes.pdf"] */
  attachments?: readonly string[];
  /** One line about the app, e.g. "an assistant for image generation" */
  appRole?: string;
}

/** Asks the model whether it needs anything from the user. `data.questions` empty = carry on. */
export async function askQuestions(input: AskQuestionsInput, opts: RunOptions = {}): Promise<LlmResult<{ questions: Question[] }>> {
  assertInput(typeof input?.request === 'string', 'askQuestions: request must be a string');
  const r = await runTask(
    askQuestionsTask,
    {
      request: orNone(input.request),
      conversation: orNone(input.conversation),
      answered: orNone(input.answered),
      attachments: input.attachments?.length ? input.attachments.map(String) : '(none)',
      appRole: appRoleOf(input.appRole),
    },
    opts,
  );
  const { questions, issues } = cleanQuestions(r.data.questions);
  return withIssues(r, { questions }, issues);
}

/** "Other", "Something else", "None of the above", …: the app adds its own-answer field instead. */
const CATCH_ALL = /^(other|others|something else|anything else|none of (the|these) (above|options)|not sure|other \(.*\)|other:.*)$/i;

/** Code-side cleanup of model-written questions (llm.md rule 1). Exported for tests. */
export function cleanQuestions(raw: readonly { question: string; kind: 'single' | 'multiple'; options: readonly string[] }[]): {
  questions: Question[];
  issues: ContentIssue[];
} {
  const issues: ContentIssue[] = [];
  const out: Question[] = [];
  const seen = new Set<string>();
  raw.forEach((q, i) => {
    const path = `questions[${i}]`;
    const prompt = q.question.replace(/\s+/g, ' ').trim();
    const key = normKey(prompt);
    if (!key) return void issues.push(warnIssue(path, 'blank question dropped'));
    if (seen.has(key)) return void issues.push(warnIssue(path, 'repeated question dropped'));
    const optionKeys = new Set<string>();
    const labels: string[] = [];
    let dropped = 0;
    for (const o of q.options) {
      const label = o.replace(/\s+/g, ' ').trim();
      const k = normKey(label);
      if (!k || optionKeys.has(k) || CATCH_ALL.test(label.replace(/[.!…]+$/, ''))) {
        dropped++;
        continue;
      }
      optionKeys.add(k);
      labels.push(label);
    }
    if (dropped) issues.push(warnIssue(`${path}.options`, `${dropped} blank, repeated or catch-all option${dropped > 1 ? 's' : ''} dropped`));
    if (labels.length < 2) return void issues.push(warnIssue(path, 'question with fewer than 2 usable options dropped'));
    seen.add(key);
    out.push({
      id: `q${out.length + 1}`,
      prompt,
      kind: q.kind,
      options: labels.map((label, j) => ({ value: `o${j + 1}`, label })),
      ownAnswer: 'text',
      mapOwnAnswer: false,
    });
  });
  if (out.length > QUESTION_LIMIT) {
    issues.push(warnIssue('questions', `${out.length - QUESTION_LIMIT} questions over the limit of ${QUESTION_LIMIT} dropped`));
    out.length = QUESTION_LIMIT;
  }
  return { questions: out, issues };
}

// ---------------------------------------------------------------------------
// App-built questions

export interface QuestionSpec {
  id: string;
  prompt: string;
  kind?: 'single' | 'multiple';
  /** Plain strings become { value: label, label } */
  options?: readonly (string | QuestionOption)[];
  ownAnswer?: 'text' | 'none';
  mapOwnAnswer?: boolean;
}

/** A question built by app code (e.g. a missing media model). Throws TypeError on an impossible spec. */
export function buildQuestion(spec: QuestionSpec): Question {
  assertInput(isRecord(spec), 'buildQuestion: spec must be an object');
  const id = String(spec.id ?? '').trim();
  const prompt = String(spec.prompt ?? '').replace(/\s+/g, ' ').trim();
  assertInput(id, 'buildQuestion: id is required');
  assertInput(prompt, `buildQuestion(${id}): prompt is required`);
  const options = (spec.options ?? []).map((o) =>
    typeof o === 'string' ? { value: o, label: o.trim() } : { value: String(o.value), label: String(o.label).trim() },
  );
  const values = new Set(options.map((o) => o.value));
  assertInput(values.size === options.length, `buildQuestion(${id}): option values must be unique`);
  assertInput(options.every((o) => o.value && o.label), `buildQuestion(${id}): every option needs a value and a label`);
  const kind = spec.kind ?? 'single';
  const ownAnswer = spec.ownAnswer ?? 'text';
  const mapOwnAnswer = spec.mapOwnAnswer ?? false;
  if (mapOwnAnswer) {
    assertInput(kind === 'single', `buildQuestion(${id}): mapOwnAnswer needs kind 'single'`);
    assertInput(ownAnswer === 'text', `buildQuestion(${id}): mapOwnAnswer needs ownAnswer 'text'`);
    assertInput(options.length > 0, `buildQuestion(${id}): mapOwnAnswer needs options`);
  }
  assertInput(!(kind === 'multiple' && options.length === 0), `buildQuestion(${id}): a multiple question needs options`);
  return { id, prompt, kind, options, ownAnswer, mapOwnAnswer };
}

/** A confirm question before an action with side effects: one option; it never changes a value. */
export function buildConfirmQuestion(spec: { id: string; summary: string; confirmLabel?: string }): Question {
  const q = buildQuestion({
    id: spec.id,
    prompt: spec.summary,
    options: [{ value: 'confirm', label: (spec.confirmLabel ?? 'Confirm').trim() || 'Confirm' }],
    mapOwnAnswer: true,
  });
  return { ...q, confirm: true };
}

// ---------------------------------------------------------------------------
// Answers

/**
 * Words that turn an answer around ("not flux", "don't generate", "anything but krea"). An own answer
 * with one of them never matches: the user is asked to pick an option instead (English, Dutch, French).
 */
const NEGATIONS = new Set([
  'no', 'not', 'dont', 'don', 'never', 'without', 'except', 'but', 'instead', 'nor', 'neither', 'none', 'nothing', 'stop', 'cancel', 'avoid', 'skip',
  'niet', 'geen', 'nee', 'nooit', 'zonder', 'behalve', 'annuleer',
  'pas', 'non', 'sans', 'jamais', 'sauf', 'annuler',
]);

const STOP_WORDS = new Set([
  'the', 'and', 'use', 'please', 'one', 'that', 'this', 'with', 'for', 'want', 'like', 'would', 'can', 'you',
  'option', 'pick', 'choose', 'take', 'give', 'let', 'lets', 'just', 'maybe', 'yes', 'not', 'but', 'instead',
]);

/**
 * Maps typed text to exactly one option (by label or value), ignoring case, spaces and punctuation:
 *  1. an option whose whole name equals the whole answer is the match;
 *  2. otherwise every option that is named: its whole name equals a word of the answer, a word of the
 *     answer (3+ characters, not a filler word) occurs in its name, or its whole name occurs in the answer.
 *     A word that names an option exactly is not also used to find others ("flux" → Flux, not Flux Pro).
 * Exactly one named option is a match; several are ambiguous ("krea or flux"); none is none.
 * An answer with a negation ("not krea, flux", "don't generate", "anything but flux") never matches.
 * Never calls the model.
 */
export function matchOwnAnswer(text: string, options: readonly QuestionOption[]): { match: string } | { none: true } | { ambiguous: string[] } {
  const answerKey = normKey(text ?? '');
  const words = normWords(text ?? '');
  if (!answerKey || !options.length) return { none: true };
  const keyed = options.map((o) => ({ value: o.value, label: normKey(o.label), keys: [...new Set([normKey(o.label), normKey(o.value)].filter(Boolean))] }));

  const whole = keyed.filter((o) => o.keys.includes(answerKey));
  if (whole.length === 1) return { match: whole[0].value };
  if (whole.length > 1) return { ambiguous: whole.map((o) => o.value) };
  // An option named exactly wins above; otherwise a negation ("not flux", "don't generate") never matches.
  // "doesn't", "don't", "won't" split into "doesn" + "t": catch the n't form too.
  if (words.some((w) => NEGATIONS.has(w)) || /n['’]t\b/i.test(text)) return { none: true };

  const exactWords = new Set<string>();
  const named = new Set<string>();
  for (const o of keyed) {
    const hit = words.find((w) => o.keys.includes(w));
    if (hit) {
      exactWords.add(hit);
      named.add(o.value);
    }
  }
  const useful = words.filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !exactWords.has(w));
  for (const o of keyed) {
    if (named.has(o.value)) continue;
    if (o.keys.some((k) => useful.some((w) => k.includes(w)) || (k.length >= 3 && answerKey.includes(k) && ![...exactWords].some((w) => w.includes(k))))) {
      named.add(o.value);
    }
  }
  // "flux pro" names both Flux and Flux Pro: the longer name written out in full wins over the name inside it.
  const written = keyed.filter((o) => named.has(o.value) && o.keys.some((k) => k.length >= 3 && answerKey.includes(k)));
  for (const o of keyed) {
    if (!named.has(o.value)) continue;
    const inside = !!o.label && written.some((w) => w.value !== o.value && w.label !== o.label && w.label.includes(o.label) && answerKey.includes(w.label));
    if (inside) named.delete(o.value);
  }
  const list = keyed.filter((o) => named.has(o.value)).map((o) => o.value);
  if (list.length === 1) return { match: list[0] };
  if (list.length > 1) return { ambiguous: list };
  return { none: true };
}

const codePoints = (s: string) => Array.from(s).length;

/**
 * All-or-nothing check of the answers to one card (pass only the questions still pending).
 * On success, mapped own text has become a pick and own text is trimmed.
 * Messages are short, fixed texts for the UI (they never quote the user's text).
 */
export function validateAnswers(
  questions: readonly Question[],
  answers: Readonly<Record<string, Answer | undefined>>,
  opts: {
    /** The app's own rule per question (e.g. a whole number from 1 to 8), run on answers that passed: return an error message or null. Its errors join the others, so the check stays all-or-nothing. */
    check?: (question: Question, answer: ValidAnswer) => string | null;
  } = {},
): AnswerCheck {
  const errors: { questionId: string; message: string }[] = [];
  const valid: Record<string, ValidAnswer> = {};
  const ids = new Set(questions.map((q) => q.id));
  assertInput(ids.size === questions.length, 'validateAnswers: question ids must be unique within a card');
  const err = (questionId: string, message: string) => void errors.push({ questionId, message });
  const given: Record<string, unknown> = isRecord(answers) ? answers : {};

  for (const id of Object.keys(given)) if (!ids.has(id)) err(id, 'This question is not open any more.');

  for (const q of questions) {
    const raw = given[q.id];
    // A request body can hold anything: a wrong shape is an answer error, never a crash.
    if (raw !== undefined && raw !== null && (!isRecord(raw) || (raw.picked !== undefined && raw.picked !== null && !Array.isArray(raw.picked)))) {
      err(q.id, 'Answer this question.');
      continue;
    }
    const a = (raw ?? undefined) as Answer | undefined;
    const picked = [...new Set((a?.picked ?? []).map(String))];
    let own: string | null = typeof a?.own === 'string' && a.own.trim() ? a.own.trim() : null;
    const display = typeof a?.display === 'string' && a.display.trim() ? a.display.trim() : null;

    if (q.ownAnswer === 'none' && q.options.length === 0) {
      // The app's own picker: it validated the pick; we only need its display text.
      if (!display) err(q.id, 'Answer this question.');
      else valid[q.id] = { picked: [], own: null, display };
      continue;
    }
    if (picked.some((v) => !q.options.some((o) => o.value === v))) {
      err(q.id, 'Choose one of the listed options.');
      continue;
    }
    if (own !== null && q.ownAnswer === 'none') {
      err(q.id, 'Choose one of the listed options.');
      continue;
    }
    if (own !== null && codePoints(own) > OWN_ANSWER_MAX) {
      err(q.id, `Your own answer is too long (at most ${OWN_ANSWER_MAX} characters).`);
      continue;
    }
    if (q.kind === 'single') {
      if (picked.length > 1) {
        err(q.id, 'Choose only one option.');
        continue;
      }
      if (picked.length === 1 && own !== null) {
        err(q.id, 'Choose an option or write your own answer, not both.');
        continue;
      }
    }
    if (!picked.length && own === null) {
      err(q.id, q.options.length ? 'Choose an option or write your own answer.' : 'Write your answer.');
      continue;
    }
    if (q.mapOwnAnswer && own !== null) {
      const m = matchOwnAnswer(own, q.options);
      if ('match' in m) {
        picked.push(m.match);
        own = null;
      } else if (q.confirm) {
        err(q.id, 'To change it, cancel these questions and start a new request.');
        continue;
      } else if ('ambiguous' in m) {
        const names = m.ambiguous.map((v) => q.options.find((o) => o.value === v)?.label ?? v).join(', ');
        err(q.id, `Your answer fits more than one option (${names}). Choose one.`);
        continue;
      } else {
        err(q.id, "Your answer doesn't match any option. Choose one of the options.");
        continue;
      }
    }
    valid[q.id] = { picked, own, display: null };
  }
  if (opts.check) {
    for (const q of questions) {
      const v = valid[q.id];
      const message = v ? opts.check(q, v) : null;
      if (message) {
        err(q.id, message);
        delete valid[q.id];
      }
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, answers: valid };
}

/**
 * The one user message that records the answers of a card (it goes into the conversation the next
 * reply sees). Validates first and throws TypeError when the answers are not valid.
 */
export function formatAnswers(questions: readonly Question[], answers: Readonly<Record<string, Answer | undefined>>): string {
  const check = validateAnswers(questions, answers);
  if (!check.ok) throw new TypeError(`[llm tools] formatAnswers: answers are not valid (${check.errors.map((e) => e.questionId).join(', ')})`);
  const indent = (s: string) => s.replace(/\r?\n/g, '\n   ');
  return questions
    .map((q) => {
      const a = check.answers[q.id];
      const parts = [
        ...a.picked.map((v) => q.options.find((o) => o.value === v)?.label ?? v),
        ...(a.own !== null ? [a.picked.length ? `Own answer: ${a.own}` : a.own] : []),
        ...(a.display !== null ? [a.display] : []),
      ];
      return `Q: ${q.prompt}\nA: ${indent(parts.join('; '))}`;
    })
    .join('\n\n');
}
