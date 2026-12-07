# LLM integration

Applies when the app itself calls a language model while the user works with it (proposals, generation, classification). The usual model is a local, quantized one on llama.cpp, which follows a short focused prompt well and a long rulebook badly. Most "the model keeps getting it wrong" problems are prompt design or configuration problems; fix them by moving work out of the prompt, not by adding rules to it.

## The shared module

Every app uses the same, proven model access: the skill's `templates/local-llm/` (see its README). It does what OpenCode and Open WebUI do with the same servers, on top of the Vercel AI SDK v7:

- OpenAI-compatible chat completions, always streamed;
- OpenCode's output limits for every call: 32 000 output tokens (thinking + answer) and a 16 000-token thinking budget, set centrally;
- no sampling or thinking switches from the app: temperature, top_p, top_k, min_p and thinking on/off are llama.cpp's domain, and thinking is always on;
- reasoning kept out of the answer;
- structured output read the Open WebUI way (from the first `{` to the last `}`);
- one request at a time per model server;
- the validation and repair of rules 1 and 8.

- **The first milestone copies it unchanged** (M0, or the first leaf that needs a model): `src/lib/llm/`, `scripts/llm-prompt-check.ts`, `test/llm-module.test.ts`, `test/llm-tools.test.ts`, the shared tools' `prompts/_tool-*.md` and `test/prompt-examples/_tool-*/`, plus the starting files `src/ai/tasks.ts`, `prompts/_selfcheck-*.md` and `test/prompt-examples/_selfcheck-*/`.
- **`src/lib/llm/`, the prompt-check script, the module and tool tests and the `_tool-*` prompts and examples are never edited in a project.** A needed change is a question for the user; the change goes into the skill template as a new `LLM_MODULE_VERSION` and is copied again. No copies, variants, wrappers with their own logic or test-only versions of the module.
- **`_comfy-*` tasks (prompts and examples) from the comfyui app module are skill-owned like `_tool-*`:** never edited in a project, examples kept (see `references/comfyui.md`).
- **Admission (one request at a time per server):** by default the module's in-process queue, keyed on the server origin (scheme://host:port). An app that calls the model from several processes (e.g. a web server and a worker) and whose spec requires one request at a time across them plugs its own app-wide lock into the central `admission` setting. That **replaces** the queue, never stacks on it; the module holds it until the request or stream has ended and releases it exactly once. The module itself never coordinates between processes.
- **Migration of an existing app:** code that still calls the model server itself wraps those calls in `withModelServerSlot(url, fn)`, so old and new callers share the module's one-request-at-a-time queue. Those uses disappear when the migration is done.
- **All model calls go through it:** `runTask` for generation, `streamChatTask` for chat UIs, the shared tools (below) for the steps they cover, `checkLlmHealth` for the settings page. No other file imports `ai` or `@ai-sdk/*` (not even for types: `ModelMessage` comes from `@/lib/llm`), creates a model client, or calls `/v1/chat/completions`.
- **Project code owns only:** the task definitions in `src/ai/tasks.ts`, the templates in `prompts/`, the example sets in `test/prompt-examples/`, and the feature code that builds each task's input facts and uses the result.
- **Supplied instructions (optional).** A skill library may ship complete, validated prompt guides for the app's own model calls, such as the ComfyUI skill's `model-prompt-*.md` guides (5.2+) for writing image, edit, video and music prompts:
  - **Placement:** copied byte for byte to `prompts/supplied/<library>/`, with a `SOURCE.md` naming the library, its version and the original paths, plus one `| <file> | <sha256> |` row per file.
  - **Use:** included in a task template with `{{> supplied/<library>/<file>}}`, which the module inserts verbatim.
  - **Never** edited, shortened, paraphrased or split into rules of our own; an update is a fresh copy from a newer library version.
  - Include the guide written for the model (the library's system prompt for the task), plus any file it says to follow. Leave out files written for agents or scripts (routing, workflows, job schemas): the app's own integration code (e.g. its ComfyUI client) uses those, not the model.
  - **Only a guide that fits this task as it stands.** A guide that also covers other tasks, workflows, post-processing pipelines, settings the app doesn't use, or tells the reader to open files or run tools is written for an agent, not for this model. Don't include it and don't neutralise parts of it with override or "precedence" lines in the template: that puts the unwanted concepts in front of the model twice. Ask the user (a `QUESTION:`) whether the library can ship a model-facing guide for exactly this task; until then the task uses its own template (rule 11).
  - Apps without such a library have no `prompts/supplied/` folder.
- **Model server settings:** URL, model id and context per request come from the environment or the app's settings (`configureLlm`), read server-side. Other server-side credentials of the app go into `protectedStrings` through `configureLlm` (never per task, never sent to the model), so the module rejects any answer that contains them. A settings page lists the server's models with `listModels({ baseURL, apiKey })` before a model is chosen, and checks the saved choice with `checkLlmHealth()`. The server URL never contains a user name or password. An **API key is optional**: only when the server requires one (`LLM_API_KEY`, or an optional field in the app's settings). It's stored server-side, never logged, never hard-coded and never sent to the browser in full.

## Shared tools

The module ships ready-made AI steps (since v2.8.0). Where one fits, the app uses it instead of writing a task of its own with the same purpose. Each tool is a structured or prose task plus the code around it, never model tool calling. The module README lists their inputs and results.

| Tool | For | Model call |
|---|---|---|
| `askQuestions` + `buildQuestion`, `validateAnswers`, `formatAnswers`, `matchOwnAnswer` | Asking the user for missing facts or preferences on one questions card | yes (code helpers: no) |
| `buildConfirmQuestion` | Confirming an action with side effects | no |
| `conversationTitle` / `fallbackTitle` | A chat title | yes / no |
| `planCompaction` + `compactConversation` | Keeping long chats inside the context | no / yes |
| `followUpSuggestions` | Suggested next questions after a reply | yes |
| `routeIntent` | Choosing which app path handles a message | yes |
| `extractFields` + `questionForField` | Filling an app record from free text, then asking for what's missing | yes |
| `rememberFacts` + `memoryText` | Lasting user preferences across chats | yes |

- **Opt-in.** A tool costs nothing until the app calls it. Every tool the app uses is in `TASKS` (e.g. `TOOL_TASKS.askQuestions`), so the prompt check covers it.
- **Only when the spec asks:** conversation titles and follow-up suggestions (each is one more queued model call). **Only with explicit spec approval:** `rememberFacts`. The app then shows the stored facts with delete and an off switch, and passes only the user's own words in, never model replies or attachment text.
- **`appRole`** is one optional line about the app (e.g. "a recipe assistant"); tool prompts are otherwise fixed.
- **Questions card flow** (the app enforces it):
  - One card per message lists all its questions. Model-written questions are at most 6 (`QUESTION_LIMIT`, enforced in code); app-built ones (`buildQuestion`, `questionForField`, `buildConfirmQuestion`) have no limit, so a request can always be completed on one card.
  - Every question has options and an own-answer field, except questions where the app supplies its own answer path (`ownAnswer: 'none'`, e.g. an image picker).
  - **Send answers** submits the whole card. `validateAnswers` decides: all valid → save them together with one user message from `formatAnswers`; anything invalid → save nothing and show each error on its question.
  - After answers are sent, the next reply runs once with them and never calls `askQuestions` again for that reply. **Cancel questions** ends the turn without a reply.
  - Composer text is never an answer to a pending card; Regenerate and Retry can't skip a pending card.
- **Compaction:** before a chat reply, `planCompaction` with the chat's system prompt and current summary. When needed, `compactConversation` folds the older turns into the summary (about 1 500 words; in several calls when the context needs it), and the app saves it with "covers turns up to X". The last 6 turns stay word for word. Show compaction as a step that can fail with **Retry** like any other.
- **Routing is not certainty.** When a wrong route would be costly, follow `routeIntent` with a confirm or questions card.

## Rules

1. **Code does what code can do.** Counting, limits, uniqueness, banned words, ordering, filtering, deduplication, IDs, dates and arithmetic are checked or done in code after the response: in the task's `postProcess` (drop, dedupe, filter, map labels back) and its content `rules`. The prompt may mention a rule as guidance, but code is the guarantee.
    - **Counts are targets with a tolerance, never exact or hard limits.** Local models vary from run to run, so sentence counts, word counts and item counts are a target with bands, rounded outward: within ±30% is accepted; within ±60% is still accepted unchanged and logged as a warning; beyond ±60%, or empty, is invalid output (rule 8). Bands are never narrower than ±1 sentence or item and ±2 words. Examples: target 100 words → accepted 70–130, warning 40–160; target 3 sentences → accepted 2–4, warning 1–5; target 1 sentence → accepted 1–2, warning up to 3. The module's `words`, `sentences` and `items` rules apply these bands.
    - A spec that states an exact or maximum text length ("exactly 3 sentences", "at most 50 words") is treated as the target. The prompt asks for the target ("about 100 words"); accepted output is never truncated or trimmed.
    - An item count is exact only when the spec or the UI really needs that number (e.g. exactly 8 slots): `items(..., { exact: true })`, `postProcess` drops extras, and a shortage is invalid.
    - **Minor deviations are never failures:** wording, style, order, synonyms, an extra or missing item within the band, slightly different formatting. Content rules use `check(..., 'warn')` by default and `'fail'` only when the output is unusable.
2. **One task per call.** Each call produces one kind of result (questions, or names, or a summary). Split long outputs (a full document) into parts generated in separate calls, then assemble them in code.
3. **Send only what the task needs.** Build a small, task-specific context from saved data: the facts this task uses, not whole records or bundles. Never send database IDs, internal state, bookkeeping or other tasks' output the model doesn't need. Where the model must refer to items, give them short local labels (`A`, `B`, `char-1`) and map them back in `postProcess`.
4. **The schema carries the structure.** Structured tasks (`defineStructuredTask`) use a small, flat zod object schema; format guidance goes in field `.describe()` texts, not prompt prose. The module adds the schema as JSON Schema to the system prompt and reads the answer the way Open WebUI does: everything from the first `{` to the last `}`, parsed as JSON and checked against the zod schema. So text or code fences around the JSON don't matter. Before the schema check the module fixes three small slips, guided by the schema only, and logs each as a warning: a missing field that accepts `null` becomes `null`, blank text in a field that accepts `null` becomes `null`, and unknown keys of a `.strict()` object are removed. No answer object, unparseable JSON or any other schema mismatch (wrong type, missing required value, enum mismatch) is invalid output (rule 8). Task rules see the fixed value, so a rule never needs to treat `""` and a missing field as `null` itself. Never ask the model for computed values such as character offsets, counts or positions in the input: let it quote the text and let code find positions. Keep schemas easy for a model to fill: all fields required, `.nullable()` instead of `.optional()`, enums for fixed choices, no regex `pattern`, no min/max length on text. No "return only JSON" instructions in templates and no JSON cleanup in feature code. When a task includes supplied instructions that ask for several parts, give the schema one field per part; when they ask for one plain-text answer, make it a prose task.
5. **Prompt budget.** Per call: a system prompt of at most about 300 words with at most about 7 instructions, plus the task context. Attachments (images, files) count at a fixed central cost each (`LLM_ATTACHMENT_TOKENS`, default 1 024) in the module's context pre-check, never by their bytes. Not counted:
    - the JSON Schema block the module adds for structured tasks (but a large schema is a sign the task should be split);
    - **supplied instructions** included with `{{> supplied/…}}`, which are complete as supplied. Only the template's own text around them is budgeted. They still count toward the context budget the module checks before each call. A prompt over budget is a design finding: move rules into code, split the task, or cut context.
6. **Prompts are readable files.** One template per task: `prompts/<task>.md`; supplied instructions live in `prompts/supplied/<library>/` (see The shared module). The system prompt is above the line `<!-- user -->`, the user message below it; values are `{{placeholders}}` filled by `runTask` (a list becomes `- item` lines; a missing value is an error). Other HTML comments are notes for people and are not sent. No prompts assembled from string fragments in code.
7. **Generation settings are central or llama.cpp's.**
    - **Central, in the module, never per task or per call:** max output tokens 32 000 (OpenCode's `OUTPUT_TOKEN_MAX`; thinking and answer share it, lowered automatically to what the context still holds) and a thinking budget of 16 000 (OpenCode's default "high" budget, capped at half the max output minus one; thinking switches off for a call when that leaves under 1 024). Also central: the timeout (default 20 minutes, `LLM_TIMEOUT_MS`; it starts when a request is admitted, so waiting for the server doesn't count), the repair policy (rule 8) and one request at a time per model server. Environment variables or `configureLlm` change them for the whole app, never per task. Apps never add timeouts or retries of their own around model calls.
    - **llama.cpp's domain, never in the app:** temperature, top_p, top_k, min_p and other sampling settings, and thinking on/off. They're set on llama-server (its flags or the model's defaults). Thinking is always on; the app sends only the max output tokens and the thinking budget.
    - **Per task, in `src/ai/tasks.ts`:** only the name, schema, `postProcess` and content rules.
    - No model-specific flags, prompt tricks or parsing workarounds anywhere else.
8. **Simple failure handling.** The module's fixed policy:
    - **No automatic transport retries.** A connection error, HTTP error, refused API key or timeout fails at once.
    - **At most one repair** (central setting `repair`, default `once`; an app whose spec forbids a second attempt sets `LLM_REPAIR=never`, never per task), and only for a completed, non-empty answer that is invalid: a `fail` rule, no JSON object, unparseable JSON, or JSON that doesn't match the schema. The repair attempt sends the problems back to the model.
    - **An answer containing a protected credential** (the API key, or any other server-side credential the app lists in the central `protectedStrings` setting, e.g. a ComfyUI key) is rejected at once (`LlmError('invalid')`): never repaired, so never put into a prompt, and never logged, kept, streamed on or returned. Literal and percent-encoded forms are caught inside the stream, even split across chunks, so `onDelta` and chat streams never show any part of them; JSON-escaped forms are caught in the complete answer, also when it is malformed JSON, before any parsing or repair. Preventive: credentials travel only in HTTP headers.
    - **Only a normal finish counts.** An answer is accepted only when the model finished normally (`stop`); cut off is `truncated`, any other finish (content filter, error, unknown) is `invalid`, even when the output looks valid. An answer that contains a tool call is `invalid` too, whatever its finish reason: the module never offers tools, and tool parts never reach a chat stream. None of these is repaired.
    - **What is validated is what is returned:** structured output is normalised first and then checked against the schema; prose that normalises to nothing is `empty`.
    - **No repair for a cut-off or empty answer.** It fails at once (`LlmError('truncated')` / `('empty')`); repairing a cut-off answer would resend it and usually run out of room again.
    - Every terminal failure (`LlmError`: `invalid`, `truncated`, `empty`, `timeout`, `unavailable`, `context`, `config`) shows the step as *failed* with **Retry** and a plain message. `warn` results are used normally.
    - **Cancelling** (the user stops a step): a request cancelled before or while it waits for admission is never sent, and a running request keeps its admission until its connection to the model server is over (answer complete, dropped, cancelled or failed), so it never overlaps the next request and a dropped stream never keeps the server locked. An error event inside a stream doesn't end admission while the response body is still open. Errors in `onWaiting` / `onAdmitted` never affect admission, and a cancel from inside them is honoured. Chat routes pass the route's `request.signal` (or a controller the app aborts when it gives up on a stream) as `abortSignal`, so a closed browser connection ends the model request too. `onWaiting` / `onAdmitted` let the UI show "Waiting…".
    - **Error messages are fixed classifications** (HTTP status, connection error code, "invalid response from the server"), never the provider's or SDK's exception text, which can carry response content.
    - **Chat streams** go through the same terminal check inside the stream: a cut-off, empty, unfinished or interrupted (failed, cancelled, dropped) chat answer, or one with the API key, is reported to `onRejected` with its original text when available (code `interrupted` for the last kind). The chat route learns the outcome from `streamChatTask(…).done`: it resolves with the text of a usable answer, which the app saves, and rejects with an `LlmError` (failed, with **Retry**; never saved as a normal answer) or an `AbortError` (cancelled). Errors from chat streams are content-free like task errors; the app never builds its own wrapper or reads finish reasons itself.
    - **Rejected output:** logs stay content-free by default. `LlmError.rawOutput` holds the original, unmodified answer of the last rejected attempt (absent for an empty answer or one that contained the API key); it and `lastOutput` are non-enumerable, so they never end up in serialised errors. An app whose spec approves logging model output does that only in the central `onRejected` hook, server-side, which receives every rejected attempt with its reason and original answer.
    - No stacked feedback, scoring or self-critique loops unless the spec asks for them.
9. **Check prompt validity against the real model.** Each task has a fixed example set of 3–5 realistic inputs: `test/prompt-examples/<task>/<example>.json` (the task's placeholder values). At milestone verification the developer runs `npx tsx scripts/llm-prompt-check.ts <tasks> --out .tmp/<leaf>` for each task the milestone added or changed. It writes one ledger line per task: valid first try (with warnings), after repair, failed, and the slowest response time. Two or more failures for a task is a defect to fix by applying rules 1–5, not by adding prompt rules. A model server that's down means "not run" (the script records it).
10. **Review the content, not only the validity.** A valid answer can still be unusable. The prompt-check script saves the first usable output per task to `.tmp/<leaf>/samples/<task>.md`; for multi-part outputs such as documents, the developer also saves the final assembled result there. The developer reads each sample and checks it against this list:
    - **Grounded:** says nothing the input and confirmed facts don't support; no invented terms, features or technical claims.
    - **Consistent:** no contradiction with confirmed facts (stack, network target, risk level, scope, earlier answers) or within itself.
    - **Clean:** no instruction text, guidance phrasing, placeholders, schema field names or prompt fragments in the output; no headings or structure inside a part where none belongs.
    - **Complete:** every section or field required by the template has real content for this input.
    - **Not repetitive:** sections add new information instead of restating the same sentences.
    - **Fit for use:** the person who receives it could act on it as is (for apps whose output feeds another process, e.g. a planning package: that process could start from it).

    Each failed item is a defect with the sample as the reproducing input: fix it through code (rules, assembly, context) first, then the template; add the input to the task's example set. Small variations in length, wording or order within the bands are not content defects. For apps whose AI output is mostly structured data shown in the UI, the list applies to what the user sees.
11. **Write the prompt for the model, not for the developer or reviewer.** The model sees only the rendered system prompt and user message; it knows nothing about the app, its plan, its CRs, its skills or other tasks.
    - **Only what this task needs** to turn these inputs into this output: the job in one or two sentences, the few rules that shape the answer, and clearly labelled inputs.
    - **Never mention what the model isn't asked to do:** techniques, pipelines, services, models, workflows, file formats, settings, inputs or other tasks that don't apply to this call (e.g. a green screen that isn't used, a video model's negative prompt in an image task, `image 2` in a task without reference images). Naming an unwanted thing, even to forbid it, pulls the answer towards it.
    - **Code-enforced constraints and project policy stay out of the prompt.** Validation, workflow settings, post-processing and AGENTS rules are guaranteed in code (rule 1); the prompt doesn't explain or restate them unless the model itself must act on them, and then as one positive instruction ("describe a complete, natural background"), never as a prohibition of the alternative.
    - **No override, precedence or caveat lists.** Each one is a sign that the template or a supplied guide doesn't fit the task: fix the input structure, the task split or the guide choice instead.
    - **Fix failures in this order:** clearer input structure and labels → a better example in the example set → one concise positive rule → a code check. Never a caveat that names the unwanted output.
    - **Read it as the model gets it.** For every new or changed task, the developer renders the full prompt for one example with `renderPrompt` from `@/lib/llm` (supplied guides included) and saves it to `.tmp/<leaf>/prompts/<task>.md` beside the samples. Every sentence must help produce this task's output from this task's inputs.

    Bad (one image task's template): "Images always have ordinary opaque backgrounds; no greenscreen or ClearFrame pipeline. If image roles occur, spell them as image 1, image 2, image 3. LTX negative prompts remain fixed by code." None of it helps write the prompt, and every line names something the model should not produce. Good: "Write one paragraph describing the image: subject, composition, environment, camera, lighting and mood. Use only the visible details the facts below support."

## Tests

- Unit tests stub the HTTP boundary with `createLlmStub` from `@/lib/llm/testing` and `configureLlm(() => ({ ...stubConfig, fetch: stub.fetch }))`. Never mock the `ai` package or the module.
- Tests check behaviour around the model (what the feature does with a valid, warned or invalid answer), never exact model wording or exact counts.
- Browser and smoke checks without a live model point the app's model server setting at `startLlmStubServer(...)`.
- `test/llm-module.test.ts` and `test/llm-tools.test.ts` stay in the suite.

## Planning

- A step a shared tool covers names the tool in the AI-task table instead of a new task (input facts and what the app does with the result; the tool's own targets are fixed).
- The plan (`dev_plan.md` → AI tasks) lists per task: its input (which saved facts), its output (schema or prose), its targets with the accepted range, and what `postProcess` does in code. Output limits and model settings are never planned per task. That table is where rules 1–5 are applied, before code exists.
- Spec requirements about AI output are split in the plan into "asked in the prompt" and "enforced in code". Most belong in code. Only the first kind may appear in a template (rule 11); a CR or plan never asks a template to "state" a project policy, a code check or a precedence rule.
- Targets are written as "summary: target 3 sentences, accepted 2–4"; exact item counts only with the spec line that needs them.
- The first milestone (M0, or the first leaf that needs a model) copies the module; no feature leaf builds model access of its own.

## Review checklist

At milestone verification, the reviewer reads the saved samples (rule 10) and checks the developer's verdict per item; a missed failure is a finding.

The reviewer treats each of these as a MAJOR finding:

- a model call, `ai`/`@ai-sdk/*` import or model client outside `src/lib/llm/`; an edit to `src/lib/llm/`, the prompt-check script, the module or tool tests, or a `_tool-*` prompt or example;
- a project task that duplicates a shared tool's purpose; a shared tool the app uses missing from `TASKS`; `askQuestions` called again for the reply that follows sent answers; composer text, Regenerate or Retry accepted as a way past a pending questions card; answers saved one by one or partly (instead of `validateAnswers` → all or nothing);
- titles or follow-up suggestions the spec didn't ask for; `rememberFacts` without spec approval, without a user-visible list with delete and an off switch, or fed with model replies or attachment text;
- an API key that is required instead of optional, hard-coded, logged, or sent to the browser; generated content written to logs (the module's errors and issues are content-free; `LlmError.lastOutput` is for the UI only);
- a prompt over budget (rule 5), not counting supplied instructions;
- a supplied instruction file that was edited, condensed or paraphrased, is missing from its `SOURCE.md`, or is pasted into a template instead of included with `{{> supplied/…}}`;
- a rule in the prompt that code could enforce, without the code check (rule 1);
- a hard sentence, word or item limit (exact count, or a maximum or minimum without the bands) where the spec doesn't need it, a `fail` rule for a minor deviation, or text truncated to a length (rule 1);
- whole records, IDs or unrelated output sent to the model (rule 3);
- a large or deeply nested schema, JSON cleanup in feature code (including the module's own null/blank/unknown-key fixes), model-computed offsets or counts, or "only JSON" prompt instructions (rule 4);
- a prompt built in code instead of a template file (rule 6);
- a max output token, thinking budget or timeout setting outside the module, any sampling setting (temperature, top_p, top_k, min_p) or thinking switch sent by the app, or model-specific flags and parsing tricks (rule 7);
- a chat reply saved without waiting for `streamChatTask(…).done`, or saved when `done` rejected (cut-off, empty or failed answers shown as normal replies);
- failure handling beyond the module's policy (rule 8): automatic retries, repair loops, repairing cut-off or empty answers, a timeout or repair setting per task, or a timeout of the app's own around model calls;
- a second queue or lock stacked on the module's admission, or model output logged anywhere but the central `onRejected` hook (and there only when the spec approves it);
- a task without an example set, or tests that assert exact model output;
- a sample with a failed content-review item reported as passing (rule 10);
- a template that mentions techniques, pipelines, settings, inputs or tasks that don't apply to the call, restates code-enforced constraints or project policy, or carries override/precedence/caveat lists; a supplied guide included although it covers other tasks or pipelines; a changed task without its rendered prompt in `.tmp/<leaf>/prompts/` (rule 11).
