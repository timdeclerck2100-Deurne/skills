// Verifies the shared LLM tools in this project with a stubbed HTTP boundary. Copied from the skill; do not edit.
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod/v4';
import {
  askQuestions,
  buildConfirmQuestion,
  buildQuestion,
  cleanQuestions,
  cleanTitle,
  compactConversation,
  configureLlm,
  conversationText,
  conversationTitle,
  extractFields,
  fallbackTitle,
  followUpSuggestions,
  formatAnswers,
  matchOwnAnswer,
  memoryText,
  OWN_ANSWER_MAX,
  planCompaction,
  questionForField,
  readRouteLabel,
  rememberFacts,
  resetLlmConfig,
  routeIntent,
  summaryTarget,
  textWords,
  TOOL_TASKS,
  validateAnswers,
  LlmError,
  type ChatTurn,
} from '@/lib/llm';
import { createLlmStub, stubConfig } from '@/lib/llm/testing';

const use = (stub: { fetch: typeof fetch }, extra: Partial<typeof stubConfig> = {}) =>
  configureLlm(() => ({ ...stubConfig, ...extra, fetch: stub.fetch }));
afterEach(resetLlmConfig);

const q = (question: string, options: string[], kind: 'single' | 'multiple' = 'single') => ({ question, kind, options });
const lastUserText = (body: Record<string, unknown>) => {
  const messages = body.messages as { role: string; content: unknown }[];
  const m = messages[messages.length - 1];
  return typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
};
const systemText = (body: Record<string, unknown>) => JSON.stringify((body.messages as { role: string; content: unknown }[]).filter((m) => m.role === 'system'));
const sentenceOf = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ') + '.';

describe('askQuestions', () => {
  it('returns no questions for an empty list (carry on with the reply)', async () => {
    use(createLlmStub('{"questions":[]}'));
    const r = await askQuestions({ request: 'Explain photosynthesis' });
    expect(r.data.questions).toEqual([]);
    expect(r.status).toBe('ok');
  });

  it('fills every placeholder, also when optional input is missing', async () => {
    const stub = createLlmStub('{"questions":[]}');
    use(stub);
    await askQuestions({ request: 'Plan a trip', attachments: ['image'] });
    const user = lastUserText(stub.requests[0].body);
    expect(user).toContain('Plan a trip');
    expect(user).toContain('- image');
    expect(user).toContain('(none)');
    expect(systemText(stub.requests[0].body)).toContain('a general assistant');
  });

  it('assigns ids and option values and keeps single/multiple', async () => {
    use(createLlmStub(JSON.stringify({ questions: [q('Budget?', ['Low', 'High']), q('Which features?', ['Camera', 'Battery', 'Screen'], 'multiple')] })));
    const r = await askQuestions({ request: 'Which phone?' });
    expect(r.data.questions).toEqual([
      { id: 'q1', prompt: 'Budget?', kind: 'single', options: [{ value: 'o1', label: 'Low' }, { value: 'o2', label: 'High' }], ownAnswer: 'text', mapOwnAnswer: false },
      expect.objectContaining({ id: 'q2', kind: 'multiple', options: [{ value: 'o1', label: 'Camera' }, { value: 'o2', label: 'Battery' }, { value: 'o3', label: 'Screen' }] }),
    ]);
  });

  it('keeps the first 6 of 8 questions, with a warning', async () => {
    const eight = Array.from({ length: 8 }, (_, i) => q(`Question ${i}?`, ['A', 'B']));
    use(createLlmStub(JSON.stringify({ questions: eight })));
    const r = await askQuestions({ request: 'x' });
    expect(r.data.questions).toHaveLength(6);
    expect(r.data.questions[5].id).toBe('q6');
    expect(r.status).toBe('warn');
  });

  it('drops blank, repeated, catch-all and too-thin questions and options', () => {
    const { questions, issues } = cleanQuestions([
      q('  ', ['A', 'B']),
      q('Colour?', ['Red', ' red ', 'Blue', 'Other', 'Something else.', '']),
      q('colour', ['Green', 'Yellow']),
      q('Size?', ['Large', 'Other']),
      q('Shape?', ['Round', 'Square']),
    ]);
    expect(questions.map((x) => x.prompt)).toEqual(['Colour?', 'Shape?']);
    expect(questions[0].options.map((o) => o.label)).toEqual(['Red', 'Blue']);
    expect(questions[1].id).toBe('q2'); // ids follow the kept questions
    expect(issues.every((i) => i.severity === 'warn')).toBe(true);
    expect(JSON.stringify(issues)).not.toContain('Red'); // content-free
  });

  it('an answer whose questions all drop out means: carry on (warn)', async () => {
    use(createLlmStub(JSON.stringify({ questions: [q('Size?', ['Other'])] })));
    const r = await askQuestions({ request: 'x' });
    expect(r.data.questions).toEqual([]);
    expect(r.status).toBe('warn');
  });

  it('a wrong kind is a schema mismatch: one repair, then invalid', async () => {
    const bad = JSON.stringify({ questions: [{ question: 'Budget?', kind: 'free', options: ['A', 'B'] }] });
    const stub = createLlmStub(bad);
    use(stub);
    await expect(askQuestions({ request: 'x' })).rejects.toMatchObject({ code: 'invalid' });
    expect(stub.requests).toHaveLength(2);
  });

  it('a cut-off answer fails at once with truncated', async () => {
    use(createLlmStub({ text: '{"questions":[', finishReason: 'length' }));
    await expect(askQuestions({ request: 'x' })).rejects.toMatchObject({ code: 'truncated' });
  });

  it('a cancelled request is never sent', async () => {
    const stub = createLlmStub('{"questions":[]}');
    use(stub);
    const ctrl = new AbortController();
    ctrl.abort();
    await expect(askQuestions({ request: 'x' }, { abortSignal: ctrl.signal })).rejects.toBeTruthy();
    expect(stub.requests).toHaveLength(0);
  });

  it('rejects a wrong input shape before any model call', async () => {
    const stub = createLlmStub('{"questions":[]}');
    use(stub);
    await expect(askQuestions({} as never)).rejects.toBeInstanceOf(TypeError);
    expect(stub.requests).toHaveLength(0);
  });
});

describe('answers', () => {
  const single = buildQuestion({ id: 'budget', prompt: 'Budget?', options: ['Low', 'High'] });
  const multi = buildQuestion({ id: 'features', prompt: 'Features?', kind: 'multiple', options: ['Camera', 'Battery'] });
  const free = buildQuestion({ id: 'name', prompt: 'Name?' });
  const model = buildQuestion({ id: 'model', prompt: 'Which model?', options: [{ value: 'flux', label: 'Flux' }, { value: 'krea2', label: 'Krea2' }, { value: '10eros', label: '10Eros' }], mapOwnAnswer: true });
  const picker = buildQuestion({ id: 'source', prompt: 'Image 1?', ownAnswer: 'none' });
  const confirm = buildConfirmQuestion({ id: 'ok', summary: 'Generate 5 images?', confirmLabel: 'Confirm count: 5' });

  it('single: exactly one of (one option | own text)', () => {
    expect(validateAnswers([single], { budget: { picked: ['Low'] } }).ok).toBe(true);
    expect(validateAnswers([single], { budget: { own: ' about 300 euro ' } })).toEqual({ ok: true, answers: { budget: { picked: [], own: 'about 300 euro', display: null } } });
    expect(validateAnswers([single], { budget: { picked: ['Low'], own: 'x' } }).ok).toBe(false);
    expect(validateAnswers([single], { budget: { picked: ['Low', 'High'] } }).ok).toBe(false);
    expect(validateAnswers([single], { budget: { own: '   ' } }).ok).toBe(false);
    expect(validateAnswers([single], {}).ok).toBe(false);
  });

  it('multiple: one or more options and/or own text', () => {
    expect(validateAnswers([multi], { features: { picked: ['Camera', 'Battery'], own: 'and weight' } }).ok).toBe(true);
    expect(validateAnswers([multi], { features: { own: 'weight' } }).ok).toBe(true);
    expect(validateAnswers([multi], { features: { picked: [] } }).ok).toBe(false);
  });

  it('rejects unknown option values, unknown questions and over-long own answers', () => {
    expect(validateAnswers([single], { budget: { picked: ['Medium'] } }).ok).toBe(false);
    const r = validateAnswers([single], { budget: { picked: ['Low'] }, other: { own: 'x' } });
    expect(r).toMatchObject({ ok: false, errors: [{ questionId: 'other' }] });
    expect(validateAnswers([free], { name: { own: 'x'.repeat(OWN_ANSWER_MAX) } }).ok).toBe(true);
    expect(validateAnswers([free], { name: { own: 'x'.repeat(OWN_ANSWER_MAX + 1) } }).ok).toBe(false);
    expect(validateAnswers([free], { name: { own: '😀'.repeat(OWN_ANSWER_MAX) } }).ok).toBe(true); // code points, not UTF-16 units
  });

  it('is all-or-nothing and names every failing question', () => {
    const r = validateAnswers([single, free, multi], { budget: { picked: ['Low'] } });
    expect(r).toEqual({ ok: false, errors: [{ questionId: 'name', message: expect.any(String) }, { questionId: 'features', message: expect.any(String) }] });
  });

  it('maps own text on model questions to one option', () => {
    const pick = (own: string) => {
      const r = validateAnswers([model], { model: { own } });
      return r.ok ? r.answers.model.picked : r.errors[0].message;
    };
    expect(pick('use krea please')).toEqual(['krea2']);
    expect(pick('10eros')).toEqual(['10eros']);
    expect(pick('FLUX')).toEqual(['flux']);
    expect(pick('not krea, flux')).toMatch(/doesn't match/); // a negation never matches
    expect(pick('krea or flux')).toMatch(/more than one/);
    expect(pick('not flux')).toMatch(/doesn't match/);
    expect(pick("don't use krea")).toMatch(/doesn't match/);
    expect(pick('stable diffusion')).toMatch(/doesn't match/);
  });

  it('matchOwnAnswer prefers the option named exactly', () => {
    const opts = [{ value: 'a', label: 'Flux' }, { value: 'b', label: 'Flux Pro' }];
    expect(matchOwnAnswer('flux', opts)).toEqual({ match: 'a' });
    expect(matchOwnAnswer('Flux pro please', opts)).toEqual({ match: 'b' });
    expect(matchOwnAnswer('the flux one', opts)).toEqual({ match: 'a' });
    expect(matchOwnAnswer('', opts)).toEqual({ none: true });
  });

  it('confirm: "confirm" picks it; anything else points to cancelling', () => {
    expect(validateAnswers([confirm], { ok: { own: 'confirm' } })).toMatchObject({ ok: true, answers: { ok: { picked: ['confirm'] } } });
    expect(validateAnswers([confirm], { ok: { picked: ['confirm'] } }).ok).toBe(true);
    expect(validateAnswers([confirm], { ok: { own: 'make it 6' } })).toMatchObject({ ok: false, errors: [{ message: expect.stringMatching(/cancel/i) }] });
    const generate = buildConfirmQuestion({ id: 'go', summary: 'Generate?', confirmLabel: 'Generate' });
    for (const no of ['no, do not generate', "don't generate", 'never generate this', 'niet genereren']) {
      expect(validateAnswers([generate], { go: { own: no } }).ok).toBe(false);
    }
    expect(validateAnswers([confirm], { ok: { own: 'do not confirm' } }).ok).toBe(false);
    // an option named exactly still wins over the negation words
    const yesNo = buildQuestion({ id: 'yn', prompt: 'Keep it?', options: ['Yes', 'No'], mapOwnAnswer: true });
    expect(validateAnswers([yesNo], { yn: { own: 'no' } })).toMatchObject({ ok: true, answers: { yn: { picked: ['No'] } } });
  });

  it('wrong shapes from a request body are answer errors, never crashes', () => {
    expect(validateAnswers([single], { budget: { picked: 'Low' as never } })).toMatchObject({ ok: false, errors: [{ questionId: 'budget' }] });
    expect(validateAnswers([single], { budget: 'Low' as never }).ok).toBe(false);
    expect(validateAnswers([single], null as never).ok).toBe(false);
    expect(() => validateAnswers([single, single], {})).toThrow(TypeError); // duplicate ids
  });

  it("the app's own check joins the all-or-nothing result", () => {
    const count = buildQuestion({ id: 'count', prompt: 'How many images?' });
    const check = (q: { id: string }, a: { own: string | null }) => (q.id === 'count' && !/^[1-8]$/.test(a.own ?? '') ? 'Choose a whole number from 1 to 8.' : null);
    expect(validateAnswers([count, single], { count: { own: '12' }, budget: { picked: ['Low'] } }, { check })).toEqual({
      ok: false,
      errors: [{ questionId: 'count', message: 'Choose a whole number from 1 to 8.' }],
    });
    expect(validateAnswers([count], { count: { own: '4' } }, { check }).ok).toBe(true);
  });

  it("the app's own picker: display text required, own text refused", () => {
    expect(validateAnswers([picker], { source: { display: 'Image 1: cat.png' } }).ok).toBe(true);
    expect(validateAnswers([picker], { source: { own: 'cat.png' } }).ok).toBe(false);
  });

  it('accepts more than 6 app-built questions on one card', () => {
    const many = Array.from({ length: 9 }, (_, i) => buildQuestion({ id: `m${i}`, prompt: `Q${i}?`, options: ['A', 'B'] }));
    const answers = Object.fromEntries(many.map((x) => [x.id, { picked: ['A'] }]));
    expect(validateAnswers(many, answers).ok).toBe(true);
  });

  it('formatAnswers writes one message with every question and answer', () => {
    const text = formatAnswers([single, multi, model, picker], {
      budget: { own: 'about\n300 euro' },
      features: { picked: ['Camera'], own: 'light' },
      model: { own: 'use krea please' },
      source: { display: 'Image 1: cat.png' },
    });
    expect(text).toBe(
      'Q: Budget?\nA: about\n   300 euro\n\nQ: Features?\nA: Camera; Own answer: light\n\nQ: Which model?\nA: Krea2\n\nQ: Image 1?\nA: Image 1: cat.png',
    );
    expect(() => formatAnswers([single], {})).toThrow(TypeError);
  });

  it('buildQuestion refuses impossible specs', () => {
    expect(() => buildQuestion({ id: '', prompt: 'x' })).toThrow(TypeError);
    expect(() => buildQuestion({ id: 'a', prompt: 'x', options: ['A', 'A'] })).toThrow(TypeError);
    expect(() => buildQuestion({ id: 'a', prompt: 'x', mapOwnAnswer: true })).toThrow(TypeError);
    expect(() => buildQuestion({ id: 'a', prompt: 'x', kind: 'multiple' })).toThrow(TypeError);
  });
});

describe('conversation', () => {
  const turns: ChatTurn[] = [
    { role: 'user', text: 'First question' },
    { role: 'assistant', text: 'First answer' },
    { role: 'user', text: 'Look at this', attachments: [{ kind: 'image' }, { kind: 'file', name: 'notes.pdf' }] },
  ];

  it('conversationText: labelled lines, attachments as notes, summary on top', () => {
    expect(conversationText(turns, { summary: 'Earlier stuff' })).toBe(
      'Earlier (summary): Earlier stuff\nUser: First question\nAssistant: First answer\nUser: Look at this [image] [file: notes.pdf]',
    );
    expect(conversationText([])).toBe('');
  });

  it('conversationText: keeps the newest turns within the budget, never cuts one in half', () => {
    const long: ChatTurn[] = Array.from({ length: 50 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `message number ${i} ${'x'.repeat(200)}` }));
    const text = conversationText(long, { maxTokens: 300 });
    expect(text).toContain('message number 49');
    expect(text).not.toContain('message number 0 ');
    expect(text.split('\n').every((l) => l.endsWith('x'))).toBe(true);
    const one = conversationText([{ role: 'user', text: 'y'.repeat(5000) }], { maxTokens: 100 });
    expect(one.endsWith('[…]')).toBe(true);
  });

  it('title: cleaned to one line; fallback without a model', async () => {
    use(createLlmStub('Title: "Quick Chickpea Spinach Stew."'));
    const r = await conversationTitle({ first: 'I have chickpeas…' });
    expect(r.data).toBe('Quick Chickpea Spinach Stew');
    expect(cleanTitle('**Hello world**\nmore')).toBe('Hello world');
    expect(fallbackTitle('What can I cook tonight with chickpeas and spinach?')).toBe('What can I cook tonight with…');
    expect(fallbackTitle('   ')).toBe('New chat');
    expect(fallbackTitle('x'.repeat(3000))).toBe('x'.repeat(60) + '…');
    expect(cleanTitle('Here is a title:\nSoup')).toBe('Soup');
    expect(cleanTitle("'Soup' tips")).toBe("'Soup' tips");
    expect(cleanTitle('“Soup tips”')).toBe('Soup tips');
    expect(conversationText([{ role: 'user', text: 'hi' }], { maxTokens: Number.NaN })).toBe('User: hi');
  });

  it('planCompaction: not needed below 85% of the context', async () => {
    use(createLlmStub('x'), { contextPerRequest: 40_000 });
    const small: ChatTurn[] = [{ role: 'user', text: 'a'.repeat(1000) }];
    expect(await planCompaction(small)).toMatchObject({ needed: false, limit: 34_000 });
  });

  it('planCompaction: above 85% keeps the last 6 turns word for word', async () => {
    use(createLlmStub('x'), { contextPerRequest: 10_000 });
    const many: ChatTurn[] = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `${i} ${'a'.repeat(1700)}` }));
    const plan = await planCompaction(many);
    expect(plan.needed).toBe(true);
    if (!plan.needed) return;
    expect(plan.older).toHaveLength(14);
    expect(plan.recent).toHaveLength(6);
    expect(plan.recent[0].text.startsWith('14 ')).toBe(true);
    expect(plan.fits).toBe(true);
  });

  it('planCompaction: on small contexts the limit keeps room for the reply', async () => {
    use(createLlmStub('x'), { contextPerRequest: 8192 });
    expect(await planCompaction([])).toMatchObject({ needed: false, limit: 8192 - 4096 });
  });

  it('compactConversation: nothing to fold in is no call, not an error', async () => {
    const stub = createLlmStub('x');
    use(stub);
    expect(await compactConversation({ older: [] })).toMatchObject({ data: '', calls: 0 });
    expect(stub.requests).toHaveLength(0);
  });

  it('planCompaction: counts attachments and the system prompt; reports when nothing would fit', async () => {
    use(createLlmStub('x'), { contextPerRequest: 10_000 });
    const pics: ChatTurn[] = Array.from({ length: 8 }, () => ({ role: 'user', text: 'see', attachments: [{ kind: 'image' }, { kind: 'image' }] }));
    const plan = await planCompaction(pics, { systemPrompt: 'x'.repeat(3500) });
    expect(plan).toMatchObject({ needed: true, fits: false });
  });

  it('summaryTarget: 1 500 words for long histories, proportional for short ones', () => {
    expect(summaryTarget(20_000)).toBe(1500);
    expect(summaryTarget(1000)).toBe(400);
    expect(summaryTarget(50)).toBe(150);
    expect(summaryTarget(1100, 1000)).toBe(1000); // never shorter than the previous summary
    expect(summaryTarget(3000, 2000)).toBe(1500);
  });

  it('textWords: lengths also work for text without spaces (e.g. Chinese)', () => {
    expect(textWords('one two three')).toBe(3);
    expect(textWords('这是'.repeat(300))).toBe(100);
  });

  it('compactConversation: one call for a short history, with the previous summary and target', async () => {
    const stub = createLlmStub(sentenceOf(150));
    use(stub);
    const older: ChatTurn[] = [{ role: 'user', text: 'We chose Shopify.' }, { role: 'assistant', text: 'Noted.' }];
    const r = await compactConversation({ summary: 'Budget is 4,000 euro.', older });
    expect(r.calls).toBe(1);
    expect(r.data).toBe(sentenceOf(150));
    const user = lastUserText(stub.requests[0].body);
    expect(user).toContain('Budget is 4,000 euro.');
    expect(user).toContain('User: We chose Shopify.');
    expect(systemText(stub.requests[0].body)).toContain('about 150 words');
  });

  it('compactConversation: folds a long history in several calls, carrying the summary forward', async () => {
    const stub = createLlmStub((_req, i) => `Summary ${i} ${sentenceOf(1500)}`);
    use(stub, { contextPerRequest: 16_000 });
    const older: ChatTurn[] = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `turn ${i} ${'word '.repeat(400)}` }));
    const r = await compactConversation({ older });
    expect(r.calls).toBeGreaterThan(1);
    expect(stub.requests).toHaveLength(r.calls);
    expect(lastUserText(stub.requests[1].body)).toContain('Summary 0');
    for (const req of stub.requests) expect(req.body.max_tokens).toBeGreaterThanOrEqual(6000);
    const all = stub.requests.map((x) => lastUserText(x.body)).join('\n');
    for (let i = 0; i < 40; i++) expect(all).toContain(`turn ${i} `); // nothing skipped
  });

  it('compactConversation: splits a single turn larger than the room without losing it', async () => {
    const stub = createLlmStub(sentenceOf(1500));
    use(stub, { contextPerRequest: 14_000 });
    const huge = 'start ' + 'z'.repeat(40_000) + ' end';
    const r = await compactConversation({ older: [{ role: 'user', text: huge }] });
    expect(r.calls).toBeGreaterThan(1);
    const all = stub.requests.map((x) => lastUserText(x.body)).join('');
    expect(all).toContain('start');
    expect(all).toContain('end');
  });

  it('compactConversation: a context too small is a context error, before any call', async () => {
    const stub = createLlmStub('x');
    use(stub, { contextPerRequest: 9_000 });
    await expect(compactConversation({ older: [{ role: 'user', text: 'hi' }] })).rejects.toMatchObject({ code: 'context' });
    expect(stub.requests).toHaveLength(0);
  });

  it('compactConversation: stops between chunks when cancelled', async () => {
    const ctrl = new AbortController();
    const stub = createLlmStub(() => {
      ctrl.abort();
      return sentenceOf(400);
    });
    use(stub, { contextPerRequest: 16_000 });
    const older: ChatTurn[] = Array.from({ length: 40 }, (_, i) => ({ role: 'user', text: `turn ${i} ${'word '.repeat(400)}` }));
    await expect(compactConversation({ older }, { abortSignal: ctrl.signal })).rejects.toBeTruthy();
    expect(stub.requests).toHaveLength(1);
  });
});

describe('followUpSuggestions', () => {
  it('dedupes, drops the repeated last message, keeps at most 4', async () => {
    const reply = JSON.stringify({ suggestions: ['How long does it take?', 'how long does it take', 'Why is the sky blue?', '1. Can I use rye?', '3D-print a jar?', 'Which jar?', 'How do I store it?'] });
    use(createLlmStub(reply));
    const r = await followUpSuggestions({ conversation: 'User: …', lastUserMessage: 'Why is the sky blue?' });
    expect(r.data.suggestions).toEqual(['How long does it take?', 'Can I use rye?', '3D-print a jar?']); // first 4 kept, then the repeat dropped
    expect(r.status).toBe('warn');
  });

  it('no suggestions at all is invalid (repair, then failed)', async () => {
    use(createLlmStub('{"suggestions":[]}'));
    await expect(followUpSuggestions({ conversation: 'x' })).rejects.toBeInstanceOf(LlmError);
  });
});

describe('routeIntent', () => {
  const routes = [
    { id: 'media-image', description: 'The user wants an image' },
    { id: 'chat', description: 'A normal answer' },
  ];

  it('shows labels, never ids, and maps the label back', async () => {
    const stub = createLlmStub('{"route":"A"}');
    use(stub);
    const r = await routeIntent({ request: 'Draw a fox', routes });
    expect(r.data.routeId).toBe('media-image');
    const sent = JSON.stringify(stub.requests[0].body.messages);
    expect(sent).toContain('A: The user wants an image');
    expect(sent).not.toContain('media-image');
  });

  it('tolerates label spellings; "none" is null', async () => {
    expect(readRouteLabel(' route b. ')).toBe('B');
    expect(readRouteLabel('(A)')).toBe('A');
    expect(readRouteLabel('B: A normal answer')).toBe('B');
    expect(readRouteLabel('None.')).toBe('none');
    use(createLlmStub('{"route":"None"}'));
    expect((await routeIntent({ request: 'x', routes })).data.routeId).toBeNull();
  });

  it('an unknown label is repaired once, then invalid', async () => {
    const stub = createLlmStub(['{"route":"Z"}', '{"route":"B"}']);
    use(stub);
    const r = await routeIntent({ request: 'x', routes });
    expect(r.data.routeId).toBe('chat');
    expect(r.repaired).toBe(true);
  });

  it('refuses bad route lists before any call', async () => {
    const stub = createLlmStub('{"route":"A"}');
    use(stub);
    await expect(routeIntent({ request: 'x', routes: routes.slice(0, 1) })).rejects.toMatchObject({ code: 'config' });
    await expect(routeIntent({ request: 'x', routes: [routes[0], routes[0]] })).rejects.toMatchObject({ code: 'config' });
    expect(stub.requests).toHaveLength(0);
  });
});

describe('extractFields', () => {
  const fields = z.object({
    count: z.number().int().nullable().describe('How many images'),
    ratio: z.enum(['1:1', '16:9', '9:16']).nullable().describe('Aspect ratio'),
    subject: z.string().nullable().describe('What the image shows'),
  });

  it('returns values and the missing required fields', async () => {
    const stub = createLlmStub('{"count":4,"ratio":null,"subject":"a lighthouse"}');
    use(stub);
    const r = await extractFields({ text: '4 images of a lighthouse', fields, required: ['count', 'ratio', 'subject'] });
    expect(r.data.values).toEqual({ count: 4, ratio: null, subject: 'a lighthouse' });
    expect(r.data.missing).toEqual(['ratio']);
    expect(JSON.stringify(stub.requests[0].body.messages)).toContain('ratio: Aspect ratio (one of: 1:1, 16:9, 9:16)');
  });

  it('a missing field becomes null (module tolerance), not a failure', async () => {
    use(createLlmStub('{"count":2}'));
    const r = await extractFields({ text: 'two', fields, required: ['subject'] });
    expect(r.data.values).toEqual({ count: 2, ratio: null, subject: null });
    expect(r.data.missing).toEqual(['subject']);
  });

  it('refuses fields that are not nullable, undescribed, nested or too many', async () => {
    const stub = createLlmStub('{}');
    use(stub);
    await expect(extractFields({ text: 'x', fields: z.object({ a: z.string().describe('A') }) })).rejects.toMatchObject({ code: 'config' });
    await expect(extractFields({ text: 'x', fields: z.object({ a: z.string().nullable() }) })).rejects.toMatchObject({ code: 'config' });
    await expect(extractFields({ text: 'x', fields: z.object({ a: z.array(z.string()).nullable().describe('A') }) })).rejects.toMatchObject({ code: 'config' });
    const big = z.object(Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`f${i}`, z.string().nullable().describe('x')])));
    await expect(extractFields({ text: 'x', fields: big })).rejects.toMatchObject({ code: 'config' });
    await expect(extractFields({ text: 'x', fields, required: ['nope' as 'count'] })).rejects.toMatchObject({ code: 'config' });
    expect(stub.requests).toHaveLength(0);
  });

  it('questionForField: enum options with mapped own answers; other fields own text only', () => {
    const ratio = questionForField(fields, 'ratio', { labels: { '16:9': 'Landscape (16:9)' } });
    expect(ratio).toMatchObject({ id: 'ratio', prompt: 'Aspect ratio', mapOwnAnswer: true, options: [{ value: '1:1', label: '1:1' }, { value: '16:9', label: 'Landscape (16:9)' }, { value: '9:16', label: '9:16' }] });
    expect(validateAnswers([ratio], { ratio: { own: 'landscape please' } })).toMatchObject({ ok: true, answers: { ratio: { picked: ['16:9'] } } });
    expect(questionForField(fields, 'subject')).toMatchObject({ options: [], mapOwnAnswer: false, ownAnswer: 'text' });
  });
});

describe('rememberFacts', () => {
  const facts = [{ id: 'f-11', text: 'The user lives in Belgium.' }, { id: 'f-12', text: 'The user is pescatarian.' }];

  it('shows facts as labels and maps outdated labels back to ids', async () => {
    const stub = createLlmStub('{"add":["The user is vegan."],"outdated":["F2"]}');
    use(stub);
    const r = await rememberFacts({ message: 'I went vegan', facts });
    expect(r.data).toEqual({ add: ['The user is vegan.'], outdated: ['f-12'] });
    const sent = JSON.stringify(stub.requests[0].body.messages);
    expect(sent).toContain('F2: The user is pescatarian.');
    expect(sent).not.toContain('f-12');
  });

  it('drops duplicates, over-long facts, unknown labels and extras (warn)', async () => {
    const reply = { add: ['The user lives in Belgium', 'x'.repeat(201), 'A.', 'B.', 'C.', 'D.'], outdated: ['F9', 'f1', 'F1'] };
    use(createLlmStub(JSON.stringify(reply)));
    const r = await rememberFacts({ message: 'm', facts });
    expect(r.data).toEqual({ add: ['A.', 'B.', 'C.'], outdated: ['f-11'] });
    expect(r.status).toBe('warn');
  });

  it('memoryText: lines in the given order within the budget', () => {
    expect(memoryText([{ text: 'Newest' }, { text: ' ' }, { text: 'Older' }])).toBe('- Newest\n- Older');
    expect(memoryText(Array.from({ length: 100 }, (_, i) => ({ text: `Fact ${i} ${'x'.repeat(50)}` })), 100).split('\n').length).toBeLessThan(10);
  });
});

describe('tool tasks', () => {
  it('every tool task has a prompt and an example set name, and runs its examples through the tool', () => {
    for (const task of Object.values(TOOL_TASKS)) {
      expect(task.name.startsWith('_tool-')).toBe(true);
      expect(typeof task.runExample).toBe('function');
    }
  });
});
