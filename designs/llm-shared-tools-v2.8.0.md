# Design — Shared LLM tools (local-LLM module v2.8.0)

**Status:** Implemented in module v2.8.0 (development-workflow v3.25, development-workflow-local v2.17) · 2026-12-06
**Applies to:** `development-workflow/…/templates/local-llm/` and `development-workflow-local/…/templates/local-llm/` (identical code; only header comments differ)
**Origin:** TokenRaccoon extension 5 / M16 (chat questions tool), generalised so every app gets it from the module instead of building it again.

---

## 1. Decisions already made

- Eight tools ship in the module: **ask questions, conversation title, context compaction, follow-up suggestions, intent routing, confirm action, extract fields, remember facts**.
- Every tool is a **structured or prose task** (or plain code), never AI SDK tool calling. The module's guarantee "no tools are ever offered; a tool call in an answer is `invalid`" stays exactly as it is.

## 2. Principles

1. **Skill-owned, never edited in a project.** Tool code lives in `src/lib/llm/tools/`, tool prompts in `prompts/_tool-*.md`, tool examples in `test/prompt-examples/_tool-*/`, tool tests in `test/llm-tools.test.ts`. Same ownership as `_selfcheck-*` and `src/lib/llm/`.
2. **Opt-in per app.** The files are always copied with the module, but a tool only costs anything when the app calls it and lists its task in `src/ai/tasks.ts` `TASKS` (so the prompt check covers it).
3. **One exported function per tool.** Each tool is `await toolName(input, runOptions)`: it builds the facts, calls `runTask`, then does all cleanup in code and returns typed data plus the usual `status` / `issues` / `repaired`. Errors are the normal `LlmError` codes, so apps show *failed* with **Retry** as for any task.
4. **Code does what code can do (rule 1).** Limits (6 questions, 4 000-character own answers), dedupe, label mapping, matching own answers, validation and answer formatting are code helpers in the module, usable without a model call.
5. **The app owns UI, storage and flow.** The module never touches the database, the browser or routes. It defines data shapes, validation and the answer message text; the workflow references describe the UI pattern (section 6).
6. **Rule 3 everywhere.** Tools take short text facts, never records or IDs. Where the model must refer to items (routes, stored facts) it sees local labels (`A`, `B`, `F1`) and code maps them back.

## 3. Shared building blocks

### 3.1 Conversation text — `conversationText(turns, opts)`

Pure code. Most tools need "the conversation so far" as one placeholder value, because `runTask` sends one rendered user message.

- Input: `turns: { role: 'user' | 'assistant'; text: string }[]` (the app's selected path, oldest first), optional `summary` (from compaction), `maxTokens` (default 4 000, estimated with `estimateTokens`).
- Output: plain text, `User:` / `Assistant:` lines, newest turns kept, oldest dropped first; a kept summary goes on top as `Earlier (summary): …`. Attachments become `[image]` / `[file: name]` notes, never data.
- Never cuts a turn in half: a single turn larger than the budget is shortened with a visible `[…]` marker *in the input only* (output text is still never truncated).

### 3.2 Dynamic tasks

Intent routing and extract fields need a schema that depends on the call (route labels, the app's fields). They build a task object per call with a fixed name (`_tool-route`, `_tool-extract`), so prompts, logs and examples stay keyed on one name.

To make every tool prompt-checkable as apps use it, `LlmTask` gains one optional field set only by the tools:

```ts
/** Prompt check only: run one example file through the complete tool, including its code-side work. */
runExample?: (example: Record<string, unknown>) => Promise<LlmResult<unknown>>;
```

`scripts/llm-prompt-check.ts` uses it when present, so tool example files hold tool *inputs* and samples show the tool's real result. Project tasks are unchanged.

### 3.3 New constants and exports (all from `@/lib/llm`)

`QUESTION_LIMIT = 6`, `OWN_ANSWER_MAX = 4000`, `TOOL_TASKS` (every tool task, for `TASKS`), and the functions and types listed per tool below.

---

## 4. The tools

Each section lists: when to use it, input facts, schema or prose target, code after the response, and the helpers that work without a model.

### 4.1 Ask questions — `askQuestions()` (task `_tool-ask-questions`)

**Use:** before a chat reply (or any step), to find out whether the model needs facts or preferences from the user. Replaces app-built "clarification assessment" tasks.

**Input facts:** `request` (latest user text), `conversation` (`conversationText`), `answered` (earlier question/answer pairs on the path, as text), `attachments` (type notes), optional `appRole` (one line, e.g. "an assistant for image generation").

**Schema (small, flat):**

```ts
z.object({
  questions: z.array(z.object({
    question: z.string(),
    kind: z.enum(['single', 'multiple']),
    options: z.array(z.string()).describe('2 to 5 short, distinct choices; no "Other"'),
  })),
})
```

**Prompt asks:** ask only when a useful answer depends on missing facts or preferences; nothing for clear requests or things already answered; pick the type per question; short distinct options; no "Other" option. Target 0–3 questions (guidance, not a rule).

**Code after the response:** trim; drop blank and duplicate options (case/space/punctuation-insensitive) and options named like "Other"/"Something else"; drop questions that are blank, have fewer than 2 options left, or repeat an earlier question; keep the first `QUESTION_LIMIT`; each drop is a `warn` issue (path + reason only). Assign option values `o1…oN` and question ids `q1…qN`.

**Returns:** `{ questions: Question[] }` — empty means "no questions, carry on".

**Code helpers (no model call)** — also used for questions the app builds itself (e.g. TokenRaccoon's media questions):

```ts
type Question = {
  id: string;
  prompt: string;
  kind: 'single' | 'multiple';
  options: { value: string; label: string }[];   // [] = own answer only, then required
  ownAnswer: 'text' | 'none';                     // 'none' when the app supplies its own path (e.g. an image picker)
  mapOwnAnswer: boolean;                          // true: own text must match one option (model/source/confirm choices)
};
type Answer = { picked: string[]; own: string | null };

buildQuestion(spec): Question                     // app-built questions; no QUESTION_LIMIT (that limit is for model-written ones)
validateAnswers(questions, answers): { ok: true } | { ok: false; errors: { questionId: string; message: string }[] }
formatAnswers(questions, answers): string         // the one user message: "Q: … / A: …" per question
matchOwnAnswer(text, options): { match: string } | { none: true } | { ambiguous: string[] }
```

- `validateAnswers`: `single` = exactly one of (one picked value | own text); `multiple` = one or more picked values and/or own text; picked values must exist in the saved options; own text trimmed, 1–`OWN_ANSWER_MAX` characters; a question without options needs own text; a question with `ownAnswer: 'none'` and no options (e.g. an image picker) is skipped here and validated by the app. Questions marked `mapOwnAnswer: true` (set by `buildQuestion`/`buildConfirmQuestion`) run own text through `matchOwnAnswer` and fail on `none`/`ambiguous`. All-or-nothing: the app saves nothing if any error is returned.
- `matchOwnAnswer` (from M16): normalise to lowercase alphanumerics; an option matches when a word of the answer (3+ characters) occurs in the option's normalised label/value, or the whole normalised label occurs in the normalised answer; exactly one match is a match, otherwise `none` / `ambiguous`. Only for questions where the app wants own text mapped to an option (model or source choices); ordinary questions keep own text as text.

**Flow rule (documented in `llm.md`, enforced by the app):** after answers are sent, the next reply runs once with the answers and **does not** call `askQuestions` again for that reply.

### 4.2 Confirm action — `buildConfirmQuestion()` (no model call)

**Use:** before something with side effects (generate, delete, send, spend). Code knows exactly what will happen, so the model writes nothing.

- `buildConfirmQuestion({ id, summary, confirmLabel = 'Confirm' })` → a `single` question with one option.
- Own text is matched with `matchOwnAnswer`; anything else makes `validateAnswers` return an error on that question: "To change it, cancel these questions and start a new request." A confirm question never changes a value.
- Same card, same **Send answers** / **Cancel questions** as 4.1.

### 4.3 Conversation title — `conversationTitle()` (task `_tool-title`, prose)

**Only when the spec asks** (decision 3).

**Input:** first user message and first reply (each through `conversationText` with a small budget, ~600 tokens).
**Target:** about 5 words (`words` rule, accepted 3–7, warning up to 8).
**Code after:** single line; strip surrounding quotes, a `Title:` prefix and trailing punctuation.
**Helper:** `fallbackTitle(text)` — first ~6 words of the first message, for when the app skips the call or it fails (a failed title is never shown as an error to the user; the app keeps the fallback).

### 4.4 Context compaction — `planCompaction()` + `compactConversation()` (task `_tool-compact`, prose)

**`planCompaction(turns, { summary, contextTokens, keepRecent = 6 })`** (code): estimates the chat request size against the per-request context minus the central output reserve; returns `{ needed: false }` or `{ needed: true, older, recent }`. Compaction is needed above **85%** of the room; `recent` always keeps the last **6 turns** verbatim (`keepRecent`, default 6).

**`compactConversation({ summary, older })`:** writes an updated summary of the earlier turns, merging the previous summary.
- **Target:** about **1 500 words** for long histories (accepted 1 050–1 950, warning 600–2 400). Shorter histories get 40% of their length (at least 150 words), and a summary is never asked to shrink below the previous summary. Length is measured script-independently (the larger of the word count and characters / 6), so languages without spaces work.
- **Fits the context:** at 85% the older turns can be most of the context, so a single call may not leave room for a ~2 000-token summary plus thinking. `compactConversation` therefore works in chunks: it splits `older` into pieces that leave room for the previous summary, the answer and the thinking budget, and folds them in one call at a time (each call's result is the next call's `summary`). Every chunk is a normal `runTask` call: queued, cancellable, failing with **Retry**. Small chats need one call.
- **Prompt asks:** keep facts, decisions, names, numbers, open questions and the user's stated preferences; no new information.
- **App stores** the summary with "covers turns up to X" and passes it to `conversationText` and to its chat prompt (`{{earlier}}` placeholder in the app's chat template; empty string when there is none).

This stops long chats from hitting the module's `context` error. It matters most for development-workflow-local's smaller contexts.

### 4.5 Follow-up suggestions — `followUpSuggestions()` (task `_tool-follow-ups`)

**Input:** `conversation` (last few turns, ~1 500 tokens), optional `appRole`.
**Schema:** `{ suggestions: string[] }` with `.describe('About 3 short next questions the user might ask, in their voice')`.
**Rules:** `items` target 3 (accepted 2–4); each about 8 words (`warn` only).
**Code after:** dedupe; drop suggestions equal to the last user message; keep at most 4.
**Only when the spec asks** (decision 3). **Note for apps:** this is an extra model call after every reply, on a server that runs one request at a time. Run it after the reply has finished, make it cancellable, and drop it when the user sends a new message first.

### 4.6 Intent routing — `routeIntent()` (task `_tool-route`, dynamic)

**Use:** pick which app path handles a message (e.g. TokenRaccoon's "media request or normal reply").

**Input:** `request`, short `conversation`, `routes: { id: string; description: string }[]` (2–8, from the app). The model sees them as `A: <description>`, `B: …`, plus `none` (always added: "none of these").

**Schema (built per call):** `{ route: z.enum(['A', 'B', …, 'none']) }`. A label outside the list is a schema mismatch → one repair → `invalid`.

**Code after:** map the label back to the route id (`none` → `null`).
**Planning rule:** routing is not a confidence score; an app that needs certainty asks with `askQuestions` or `buildConfirmQuestion` after routing.

### 4.7 Extract fields — `extractFields()` (task `_tool-extract`, dynamic)

**Use:** fill an app-defined record from free text (a form, a media request's count/ratio/model), then ask for what is missing.

**Input:** `text`, optional `conversation`, and the app's `fields`: a flat `z.object` whose fields are all `.nullable()`, at most 12 fields, each with a `.describe()`. Anything else is a `config` error, thrown before any model call.

**Prompt asks:** fill a field only when the text states it; otherwise `null`; never guess or invent defaults.

**Code after:** returns `{ values, missing: string[] }`, where `missing` lists required fields (from `required`, passed by the app) that are `null`.

**Pairing:** the app turns `missing` into questions with `buildQuestion` (enum fields give their options automatically through `questionForField(fields, name)`), then shows them on one card with no `QUESTION_LIMIT` (they are code-built).

### 4.8 Remember facts — `rememberFacts()` (task `_tool-remember`) + `memoryText()`

**Use:** keep durable user preferences and facts across chats ("prefers metric units", "works in Dutch").

**Input:** the latest **user** message only (never model replies or attachment text: prompt-injection risk), and existing facts labelled `F1…Fn`.
**Schema:** `{ add: string[], outdated: string[] }` (`outdated` = labels of existing facts the message contradicts).
**Rules:** `add` target 1 (accepted 0–2, warning up to 4).
**Code after:** drop adds that duplicate an existing fact (normalised), adds over 200 characters (warn, never truncated), and unknown `outdated` labels; map labels back to the app's ids; keep at most 3 adds.

**`memoryText(facts, maxTokens = 500)`:** newest facts first, as `- …` lines for the app's chat prompt.

**Spec approval required:** planning uses this tool only when the spec explicitly approves storing user facts.

**The app must (planning rule):** show stored facts to the user with delete; let the user turn memory off; never store facts from messages that contained attachments only. The module's protected-credential check already rejects any answer containing a protected string.

---

## 5. Prompts and examples

| Task | Kind | Placeholders | Examples (3–5) |
|---|---|---|---|
| `_tool-ask-questions` | structured | request, conversation, answered, attachments, appRole | ambiguous comparison → 1 single; trip plan → multiple + single; clear science question → none; already answered → none; laptop choice → 2–4 |
| `_tool-title` | prose | first, reply | recipe chat; code bug; travel question |
| `_tool-compact` | prose | summary, older | long planning chat; chat with an earlier summary; numbers-heavy chat |
| `_tool-follow-ups` | structured | conversation, appRole | explanation; recommendation; how-to |
| `_tool-route` | structured (dynamic) | request, conversation, routes | image request; normal question; ambiguous → `none` (example files include `routes`) |
| `_tool-extract` | structured (dynamic) | text, conversation, fields | full request; partial request; nothing stated (example files include a field list) |
| `_tool-remember` | structured | message, facts | new preference; contradiction of F2; nothing durable |

Each template stays within rule 5 (≤ ~300 words, ≤ ~7 instructions). `appRole` is optional for apps; an empty string is valid.

---

## 6. UI pattern (workflow references, not module code)

Added to `references/llm.md` (flow) and `references/design.md` (look), shared by both workflows:

- **Questions card:** one card per message lists all its questions. Per question: prompt, hint ("Choose one" / "Choose any"), options as chips, **Your own answer** field (when `ownAnswer: 'text'`), or the app's own picker. One **Send answers** (disabled with a short reason line until `validateAnswers` would pass), ghost **Cancel questions**. Errors shown on the question they belong to, announced politely. Answered/cancelled questions stay visible read-only.
- **Composer text is never an answer** to a pending card; Regenerate/Retry can't skip a pending card.
- **Follow-up chips** under the last reply; clicking one sends it as a normal message.
- **Memory list** in settings: view, delete, turn off.

The skill does **not** ship UI components (decision 1).

---

## 7. Changes per file

| File (both workflows) | Change |
|---|---|
| `templates/local-llm/src/lib/llm/tools/*.ts` | New: `questions.ts`, `conversation.ts`, `suggestions.ts`, `route.ts`, `extract.ts`, `memory.ts` |
| `src/lib/llm/index.ts` | Export tools, helpers, types, constants, `TOOL_TASKS` |
| `src/lib/llm/tasks.ts` | Optional `runExample` on `LlmTask` |
| `src/lib/llm/config.ts` | `LLM_MODULE_VERSION = '2.8.0'` |
| `prompts/_tool-*.md`, `test/prompt-examples/_tool-*/` | New, skill-owned |
| `test/llm-tools.test.ts` | New, skill-owned, stubbed (`createLlmStub`) |
| `scripts/llm-prompt-check.ts` | Use `runExample` when present |
| `src/ai/tasks.ts` | Comment showing how to add `...TOOL_TASKS` or single tool tasks to `TASKS` |
| `templates/local-llm/README.md` | Copy table + "Shared tools" section |
| `references/llm.md` | "Shared tools" section; rule: use the tool instead of an own task with the same purpose; flow rules from 4.1, 4.5, 4.8; review checklist items |
| `references/design.md` | Questions card / follow-up chips / memory list pattern |
| `references/planning.md` | AI-task table may name a tool instead of a new task |
| `CHANGES.md`, `SKILL.md` version | development-workflow v3.25, development-workflow-local v2.17 |

New review-checklist MAJOR findings: an app task that duplicates a shared tool's purpose; an edited `_tool-*` prompt or tool file; a second `askQuestions` call right after answers; memory without a user-visible list and delete.

## 8. Tests (skill-owned, stubbed)

- Questions: cleanup (blank, <2 options, duplicate, "Other"), 0/1/6/8 questions (8 → 6 + warn), `validateAnswers` for single exclusivity, multiple, own-only, unknown values, length limit; `formatAnswers` shape; `matchOwnAnswer` cases from M16 ("use krea please", "10eros", "not krea, flux").
- Confirm: match, reask message, no value change.
- Title/compaction/follow-ups/memory: post-processing and band outcomes; `planCompaction` 85% threshold and 6 kept turns; chunked compaction (several calls, summary carried forward, cancel between chunks); `conversationText` budget and summary placement.
- Route/extract: dynamic enum mismatch → repair → `invalid`; label mapping; `none` → `null`; `config` error for non-nullable or >12 fields; `missing` list.
- Module guarantees unchanged: `test/llm-module.test.ts` passes untouched.

## 9. Effect on TokenRaccoon M16

M16 becomes "adopt module v2.8.0":

- copy the module again; replace `clarification-assessment` with `askQuestions` (TokenRaccoon's `chat-questions` task is no longer needed);
- media questions use `buildQuestion` / `buildConfirmQuestion` / `matchOwnAnswer`; source questions use `ownAnswer: 'none'` with the existing picker;
- the endpoint uses `validateAnswers` + `formatAnswers`;
- legacy record handling (`choice` → `single`, `text` → no options, partly answered sets) stays TokenRaccoon code;
- media detection may move to `routeIntent` + `extractFields` later (not part of M16).

## 10. Decisions on the open questions (2026-12-06)

1. **UI components:** pattern only. `references/design.md` describes the questions card, follow-up chips and memory list; the skill ships no components.
2. **`appRole`:** kept as one optional line passed into tool prompts (empty string valid).
3. **Titles and follow-ups:** added only when the app's spec asks for them; the workflows don't recommend them by default.
4. **Memory:** planning may use `rememberFacts` only when the spec explicitly approves storing user facts; the list with delete and the off switch stay required.
5. **Version numbers:** module 2.8.0, development-workflow v3.25, development-workflow-local v2.17 (user-confirmed).

## 11. Added during implementation

- **`streamChatTask` outcome (user-approved, 2026-12-06):** found by the integration run. Chat stream errors are now content-free `LlmError`s (the SDK's errors carried the prompt and server response), and the result has `done`, which resolves with `{ text }` for a usable answer and rejects with `LlmError` / `AbortError` otherwise.
- **Integration hardening:** negations never match an own answer (a refusal can't confirm), `validateAnswers` takes an app `check` and turns bad body shapes into answer errors, `planCompaction` keeps reply room on small contexts, `ModelMessage` is exported from `@/lib/llm`, and the audit compares module files by path (the `tools/` folder was reported as edited).
