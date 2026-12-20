# Shared LLM module, TypeScript (llm-module skill 2.10.0)

The one way apps talk to their language model: a local llama.cpp server or any other OpenAI-compatible server. It copies what
OpenCode and Open WebUI do with the same llama.cpp servers, on top of the Vercel AI SDK v7, and
enforces the llm-module skill's `references/llm.md`. A project copies it once, before its first model call, and never rebuilds it.
Projects that follow `development-workflow` or `development-workflow-local` copy it in the milestone their workflow names.

## What gets copied (once, unchanged)

`S` is this folder, `llm-module/templates/app-ts` in the skill. Do not copy this README over the project's own `README.md`.

| From this folder | To the project | Owner |
|---|---|---|
| `src/lib/llm/` | `src/lib/llm/` | Skill. Never edited in the project |
| `scripts/llm-prompt-check.ts` | `scripts/` | Skill. Never edited |
| `test/llm-module.test.ts`, `test/llm-tools.test.ts` | `test/` | Skill. Never edited |
| `src/ai/tasks.ts` | `src/ai/tasks.ts` | Project: one entry per AI task |
| `prompts/_selfcheck-*.md` | `prompts/` | Keep; project tasks add `prompts/<task>.md` |
| `test/prompt-examples/_selfcheck-*/` | `test/prompt-examples/` | Keep; project tasks add 3–5 examples each |
| `prompts/_tool-*.md`, `test/prompt-examples/_tool-*/` | `prompts/`, `test/prompt-examples/` | Skill: the shared tools' prompts and examples. Never edited; keep them all, used or not |

```sh
S=<path to the skill>/llm-module/templates/app-ts
mkdir -p src/lib src/ai scripts prompts test/prompt-examples
cp -r "$S/src/lib/llm" src/lib/
cp "$S/src/ai/tasks.ts" src/ai/            # only when the project has no src/ai/tasks.ts yet
cp "$S/scripts/llm-prompt-check.ts" scripts/
cp "$S"/test/llm-*.test.ts test/
cp "$S"/prompts/_*.md prompts/
cp -r "$S"/test/prompt-examples/_* test/prompt-examples/
```

To update the module later, copy only the skill-owned files again; `src/ai/tasks.ts` and the `_selfcheck-*` prompts and examples are the project's and stay as they are:

```sh
rm -rf src/lib/llm && cp -r "$S/src/lib/llm" src/lib/
cp "$S/scripts/llm-prompt-check.ts" scripts/
cp "$S"/test/llm-*.test.ts test/
cp "$S"/prompts/_tool-*.md prompts/
cp -r "$S"/test/prompt-examples/_tool-* test/prompt-examples/
```

Then:

1. Node.js 22 or newer (AI SDK v7 is ESM-only; its stream results are `PromiseLike`, so the module wraps them in `Promise.resolve(...)` before `.catch`). `npm i ai@7 @ai-sdk/openai-compatible zod@4` and `npm i -D tsx`. The `@/` import alias must point to `src/`.
2. `.env.example`:
   - `LLM_BASE_URL` (e.g. `http://192.168.1.20:8080/v1`), `LLM_MODEL`;
   - optional: `LLM_API_KEY`, only when the server requires one (llama-server `--api-key`, a proxy). Leave it empty otherwise;
   - `LLM_CONTEXT_PER_REQUEST` (llama-server `--ctx-size` / `--parallel`; at least about 40000 to use the full output limit);
   - optional: `LLM_MAX_OUTPUT_TOKENS` (default 32000), `LLM_THINKING_BUDGET` (default 16000), `LLM_TIMEOUT_MS` (default 1200000; counts from admission), `LLM_MAX_PARALLEL` (default 1), `LLM_REPAIR` (`once` default, or `never`), `LLM_ATTACHMENT_TOKENS` (default 1024: context cost per image or file in the pre-check);
   - `LLM_DEBUG=0`.

   Apps that keep the model server in their settings call `configureLlm(() => …)` once at startup and run `checkLlmHealth()` when the setting is saved. The API key is then an optional settings field: stored server-side, shown masked, never sent to the browser in full.
3. Run `npx vitest run test/llm-module.test.ts test/llm-tools.test.ts` and
   `npx tsx scripts/llm-prompt-check.ts --all --out .tmp/<run>` (live model; `<run>` names the piece of work, e.g. `M0.V`). Both pass before the work that copied the module is done.

llama-server: start with `--jinja`, keep its default reasoning handling (thinking returned separately), set sampling there (e.g. `--temp`, `--top-p`, `--top-k`, `--min-p`), and use build b9982 or newer so the per-request thinking budget is honoured.

A needed change to `src/lib/llm/` goes back to the llm-module skill (new version, fresh copy), never into one project. `src/lib/llm/MANIFEST.json` lists the sha256 of every skill-owned file; the development-workflow audit checks the project copy against it.

## Adding an AI task (project code)

```ts
// src/ai/tasks.ts
export const summary = defineStructuredTask({
  name: 'summary',                       // prompts/summary.md, test/prompt-examples/summary/
  schema: z.object({
    summary: z.string().describe('About 3 sentences'),
    points: z.array(z.string()).describe('About 5 key points'),
  }),
  postProcess: (d) => ({ ...d, points: [...new Set(d.points)] }),   // code-side work (rule 1)
  rules: [
    sentences('summary', (d) => d.summary, 3),                     // accepted 2–4, warning 1–5
    items('points', (d) => d.points, 5),                           // accepted 3–7, warning 2–8
  ],
});
export const TASKS = [selfcheckProse, selfcheckStructured, summary];
```

```md
<!-- prompts/summary.md: system prompt above the marker, user message below -->
You summarise project ideas for a planning team. About 3 sentences, then about 5 key points.

<!-- user -->
Idea: {{idea}}
Confirmed facts:
{{facts}}
```

```ts
// feature code (server side)
const r = await runTask(summary, { idea, facts });   // r.status: 'ok' | 'warn'
// LlmError('invalid' | 'timeout' | 'unavailable' | …) → show the step as failed with Retry
```

Before a task's first prompt check, read its inputs as the model gets them (`references/llm.md` rules 3 and 11):

- only confirmed facts and confirmed answers; no earlier chat turns, earlier model suggestions or rejected candidates (chat replies and the `conversation` input of the shared tools excepted);
- one version of each fact, chosen in code, written in words, without notes on where it came from;
- for a rewrite or continuation: what must stay and the requested change as separate placeholders;
- a system prompt that names only what the inputs contain.

## Shared tools (v2.8.0)

Ready-made AI steps every app can use instead of writing its own task. Each is a structured or prose
task (never model tool calling: the module still offers no tools) plus the code around it. Import
from `@/lib/llm`; add the task of each tool the app uses to `TASKS` in `src/ai/tasks.ts`
(e.g. `TOOL_TASKS.askQuestions`) so the prompt check covers it. The app owns the UI, storage and flow
(the skill's `references/llm.md` → Shared tools, which also gives the questions card flow).

| Tool | Model call | Returns | Notes |
|---|---|---|---|
| `askQuestions({ request, conversation?, answered?, attachments?, appRole? })` | structured | `{ questions: Question[] }` | 0–6 `single`/`multiple` questions with option values; empty = carry on. Ids are `q1…` per card: store answers per card. `answered` repeats the path's `formatAnswers` messages so they stand out (they stay in `conversation` too) |
| `buildQuestion(spec)`, `buildConfirmQuestion({ id, summary, confirmLabel? })` | none | `Question` | App-built questions; no 6 limit; a confirm question never changes a value |
| `validateAnswers(questions, answers, { check? })` | none | `{ ok, answers }` / `{ ok: false, errors }` | All-or-nothing; maps own text where `mapOwnAnswer`; own answers up to 4 000 characters; wrong body shapes are answer errors; `check` adds the app's own rule per question (e.g. a whole number 1–8) |
| `formatAnswers(questions, answers)` | none | `string` | The one user message that records the answers |
| `matchOwnAnswer(text, options)` | none | `{ match }` / `{ none }` / `{ ambiguous }` | "use krea please" → Krea2; "krea or flux" → ambiguous; a negation ("not krea, flux", "don't generate") never matches, unless the answer is exactly an option's name |
| `conversationText(turns, { summary?, maxTokens? })` | none | `string` | A chat as one budget-limited placeholder value |
| `conversationTitle({ first, reply?, appRole? })`, `fallbackTitle(text)` | prose | `string` | About 5 words. Only when the spec asks |
| `planCompaction(turns, { summary?, systemPrompt?, keepRecent? })` | none | plan | Needed above 85% of the context per request (lower on small contexts, so a reply always has room); keeps the last 6 turns word for word. `fits: false` = even compacted, the next reply may hit `LlmError('context')` |
| `compactConversation({ summary?, older, appRole? })` | prose, in chunks | `string` + `calls` | About 1 500 words for long histories (40% of shorter ones, at least 150; never shorter than the previous summary). Needs a context per request of about 10 000 tokens or more; empty `older` = no call |
| `followUpSuggestions({ conversation, lastUserMessage?, appRole? })` | structured | `{ suggestions }` | About 3, at most 4. Only when the spec asks |
| `routeIntent({ request, conversation?, routes, appRole? })` | structured | `{ routeId \| null }` | 2–8 routes, shown to the model as A, B, … plus none |
| `extractFields({ text, conversation?, fields, required?, appRole? })`, `questionForField(fields, name, { prompt?, labels? })` | structured | `{ values, missing }` | Flat `z.object`, every field `.nullable()` with `.describe()`, at most 12. `.describe()` texts are written for the model: give `questionForField` a `prompt` for the user |
| `rememberFacts({ message, facts, appRole? })`, `memoryText(facts)` | structured | `{ add, outdated }` | Only with spec approval; the user sees, deletes and switches off stored facts. `memoryText` returns `''` when there are none: leave the block out of the chat prompt |

```ts
// A chat turn with questions (server side)
const ask = await askQuestions({ request, conversation: conversationText(earlier, { summary }), appRole: 'a recipe assistant' });
if (ask.data.questions.length) return saveQuestionCard(ask.data.questions);       // the turn ends here
const reply = await streamChatTask(chatReply, vars, messages, { abortSignal: request.signal });
reply.done.then(({ text }) => saveReply(text), (e) => markReplyFailed(e));  // LlmError → failed with Retry; AbortError → cancelled
return reply.toUIMessageStreamResponse();

// Send answers (one submit for the whole card)
const check = validateAnswers(pendingQuestions, body.answers);
if (!check.ok) return Response.json({ errors: check.errors }, { status: 422 });     // nothing saved
await saveAnswersAndAppendUserMessage(check.answers, formatAnswers(pendingQuestions, body.answers));
// then reply once with the answers; never call askQuestions again for this reply
```

Chat routes import the message type as `import type { ModelMessage } from '@/lib/llm'`, never from `ai`.

All tool input mistakes in app code (wrong shapes) throw `TypeError` before any model call; impossible
settings (`routes`, `fields`) throw `LlmError('config')`. Everything else fails like any task: `LlmError`
→ *failed* with **Retry**. `appRole` is one optional line about the app; tool prompts are otherwise fixed.

### Supplied instructions (optional, e.g. the ComfyUI skill)

Some skill libraries ship complete, validated prompt guides for a model to follow, such as the ComfyUI skill's `krea2-system-prompt-reference.md` or `acestep-v1.5-xl-sft-system-prompt.md`. Apps without such a library skip this section.

- **Placement:** copy each file byte for byte to `prompts/supplied/<library>/<file>` (e.g. `prompts/supplied/comfyui/krea2-system-prompt-reference.md`). Add `prompts/supplied/<library>/SOURCE.md` naming the library, its version and the original path, with one `| <file> | <sha256> |` row per copied file. Never edit, shorten or paraphrase a supplied file. To update it, copy it again from a newer library version and update `SOURCE.md`.
- **Use:** include it in the task's template with `{{> supplied/<library>/<file>}}`. The module inserts it verbatim: placeholders, `<…>` and comments inside it are left alone, and only files under `prompts/supplied/` can be included.

```md
<!-- prompts/image-prompt-krea2.md -->
{{> supplied/comfyui/krea2-system-prompt-reference.md}}

Answer with only the optimized prompt paragraph.

<!-- user -->
Idea: {{idea}}
```

- **Budget:** supplied text is exempt from the 300-word / 7-instruction template budget; the template's own text around it is not. It still counts toward the context budget, which the module checks before every call.
- **Output format:** if the supplied guide asks for plain text (one prompt paragraph), use a prose task. If it asks for several parts (e.g. caption, lyrics, metadata), use a structured task with one schema field per part. The module's JSON instruction comes after the supplied text, so JSON wins.

### Central settings for special cases

```ts
configureLlm(() => ({
  baseURL, model, apiKey,                       // from the app's settings
  protectedStrings: [comfyApiKey],              // other credentials that must never appear in model output
  timeoutMs: 180_000,                           // only if the spec sets a different timeout
  repair: 'never',                              // only if the spec forbids a second attempt
  admission: (server, signal) => appLock.acquire(server.key, { signal, onWait: server.waiting }), // several processes
  onRejected: (r) => log.info('llm rejected', r), // only if the spec approves logging model output
}));
```

A task sets only its name, schema, `postProcess` and rules. Output limits are central; sampling and thinking on/off belong to llama-server.

## What the module guarantees

| Concern | How |
|---|---|
| Transport | AI SDK v7, `@ai-sdk/openai-compatible`, `/v1/chat/completions`, always streamed |
| Credentials | Optional API key, sent as `Authorization: Bearer …` on model calls and the health check; nothing sent without one; never logged. Optional `protectedStrings` for the app's other credentials (e.g. ComfyUI). An answer containing any of them, literal, with any of its characters percent-encoded, or JSON-escaped (also in malformed JSON), is rejected at once: never repaired (so never put into a prompt), logged, kept or returned, and a chat's `done` rejects. The stream guard catches literal and percent-encoded forms split across chunks before any of it reaches `onDelta` or a chat stream; only text that could be the start of a credential is held back for that. A JSON-escaped form is only recognised at the end of the answer, so its escaped text can already have been streamed: clear the shown text when the task or `done` rejects |
| Finish | Only a normal finish (`stop`) is accepted; cut off → `truncated`; content filter, error or unknown → `invalid`, even if the output looks valid. Any tool call in the answer → `invalid`, whatever the finish reason (no tools are ever offered; tool parts never reach a chat stream). No repair for any of these |
| Chat outcome | Chat streams get the same terminal check inside the stream. `streamChatTask(…).done` (v2.8.0) resolves with `{ text }` for a usable answer and rejects with `LlmError` (`truncated`, `empty`, `invalid`, `unavailable`, `timeout`) or an `AbortError` (cancelled) otherwise; it settles once the stream has been read (or `consumeStream()`ed). Rejected chat answers (truncated, empty, unfinished, `interrupted`, key) also go to `onRejected` with their original text when available |
| Content-free errors | Every error from a chat stream (error parts, `onError`, `done`, `text`) and from tasks is the module's own fixed classification: the SDK's errors, which carry the request body (the prompt) and the server's response, never reach app code (v2.8.0) |
| Redirects | Generation requests never follow redirects (admission is per server) |
| Output limits | Central, like OpenCode: max output 32 000 tokens (thinking + answer), lowered to what the context still holds; never per task |
| Thinking | Always on. Budget min(16 000, max output / 2 − 1), sent as `reasoning_budget_tokens`; a prompt that leaves under 1 024 for thinking or the answer is an error |
| Model settings | Never sent: temperature, top_p, top_k, min_p and thinking on/off are llama.cpp's domain. Set them on llama-server (flags or the model's defaults) |
| Structured output | Like Open WebUI: the JSON Schema is added to the system prompt, the answer is taken from the first `{` to the last `}`, parsed, and checked with the zod schema. Before the check, three schema-guided fixes (v2.7.0): a missing field that accepts `null` becomes `null`, blank text in a field that accepts `null` becomes `null`, and unknown keys of a `.strict()` object are removed. Each fix is a `warn` issue (path only, never key names or values); nothing else is changed or guessed |
| Reasoning | Never in the answer: server `reasoning_content`, `<think>` middleware, normalisation; an incomplete opener at the end (`<thi`) or an unclosed `<think>` block is dropped, ordinary text (`a < b`, `<table>`) is kept |
| One at a time | One request per model server at a time: in-process queue keyed on the server origin (scheme://host:port; path and spelling don't matter; configure one URL per server); `LLM_MAX_PARALLEL` raises it. Apps with several processes plug their own app-wide lock into `admission`, which replaces the queue |
| Timeout | Central, default 20 minutes (`LLM_TIMEOUT_MS`), counted from admission: waiting for the server never uses it up. Never per task |
| Prompts | One template per task, `{{placeholders}}`, missing values are an error; optional supplied instructions included verbatim with `{{> supplied/…}}` |
| Context | Prompt size checked before the call (text counted by its characters, each image/file attachment at `LLM_ATTACHMENT_TOKENS`, never by its bytes); too little room for an answer is an error |
| Validation | Tolerant bands (below); one repair attempt with the problems; then `LlmError('invalid')` |
| Failure policy | No automatic transport retries. One repair only for a completed, non-empty invalid answer (`LLM_REPAIR=never` turns it off centrally, also for prompt checks). Cut-off (`truncated`) and empty (`empty`) answers fail at once. Every `LlmError` → *failed* with **Retry** |
| Cancellation | A request cancelled before or while waiting for admission is never sent; a running request holds its admission until its connection to the model server is over (complete, dropped, cancelled or failed), so a dropped stream never keeps the server locked; an SDK error event alone never releases it while the body is open. On abort the body is cancelled first, then admission is released. Callback errors are contained and a cancel from inside `onWaiting` is honoured. Pass the route's `request.signal` to `streamChatTask`. `onWaiting` / `onAdmitted` callbacks for the UI |
| Model discovery | `listModels({ baseURL, apiKey })` works before any model is selected and validates the `{ data: [{ id }] }` envelope (an empty list is valid, a missing or malformed one is not; numeric ids become strings); `checkLlmHealth()` checks the configured model |
| Diagnostics | Logs, error messages and issues hold only task names, codes, counts and field paths: never generated content or the API key. Transport and provider failures are fixed classifications (HTTP status, connection error code, invalid response), never exception text. `LlmError.lastOutput` (last answer, for the UI) and `LlmError.rawOutput` (original answer, server-side) are non-enumerable, so they never appear in a serialised error. The optional central `onRejected` hook receives every rejected attempt with its reason and original answer, for apps whose spec approves logging it. `LLM_DEBUG=1` logs request bodies (prompts and answers) for debugging and is off by default |
| Migration | `withModelServerSlot(url, fn)` lets an app's remaining own model calls share the queue until they move to `runTask` |
| Debugging | `LLM_DEBUG=1` logs every request body; one log line per attempt with tokens and issues |

## Tolerant validation

| Deviation from target | Result |
|---|---|
| within ±30% (at least ±1 sentence/item, ±2 words) | ok |
| within ±60% | warn: accepted and saved unchanged, logged |
| missing or blank nullable field, unknown key in a strict object | warn: fixed (`null` / removed), accepted, logged |
| beyond ±60%, no JSON object, or JSON not matching the schema (completed, non-empty answer) | invalid → one repair attempt → `LlmError('invalid')` |
| cut off at the output limit, or empty | no repair → `LlmError('truncated')` / `LlmError('empty')` |

`items(..., { exact: true })` only when the spec needs an exact count; `postProcess` then drops extras.
Wording, style and order are never validated. Text is never truncated to a length.

## Tests

Unit tests stub the HTTP boundary with `createLlmStub` from `@/lib/llm/testing` (replies can also be `{ status: 500 }` or `{ text, finishReason: 'length' }`) and
`configureLlm(() => ({ ...stubConfig, fetch: stub.fetch }))`; never mock `ai` or this module.
Browser and smoke checks without a live model: `startLlmStubServer(replies)` and point the app's
model server setting at its URL.
