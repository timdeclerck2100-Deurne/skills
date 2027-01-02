# development-workflow-local v3.32

## Why

Asked in a new session to "update the specifications with …", the agents created a change request instead of changing the specs. `AGENTS.md` sent every request to this skill, and this skill knew only changes to the app (in a project without a plan, the request could even start the project start).

## What changed

- **Spec update or app change?** The orchestrator checks this before it chooses a flow. A request to change the specs changes the specs. So does any addition or change while the project has specs but no plan yet. Otherwise it is a bug or change request, as before.
- **Spec updates** (new `references/spec-updates.md`) have flow **S**: planner → the user approves the changes → documenter → reviewer. No change request, leaf or code. When a plan exists, the orchestrator asks whether to create a change request now or later; for later it leaves a reminder that the specs are ahead of the plan.
- **Specification phase:** Napkin Promotion 1.8 puts this section in `AGENTS.md` for projects that haven't started. When the user has the project planned or started, the documenter removes it first.
- **`workflow-audit.mjs`** reports the section when it is still there after the start.
- **`templates/project_start.md`:** new section *Specs ahead of the plan*.

## Migrating from the previous version

Replace the skill folder and agent files. Existing projects work as they are: an explicit request to change the specs ranks above the old line in `AGENTS.md`. To update that line, replace "User-owned; agents read them but never edit them:" with:

> User-owned; agents edit them only when the user asks for a spec change:

---

# development-workflow-local v3.31

## Why

- Both workflows assumed that a project has an `AGENTS.md`. Without it, agents worked out commands, skills and design sources again each session, and the audit skipped its LAN checks without saying so.
- The checks were written for web apps. A project without tests, a server or AI services (e.g. a Blender project) was still asked for a test suite, coverage and browser checks.

## What changed

- **A missing `AGENTS.md` is created** after the plan files exist, also in a project that is already underway (new `references/agents-md.md`). The new flow **A** runs researcher → planner → documenter → reviewer in one session. The planner names a source for every project-specific line. A bug report or change request goes first, and the user can skip it. An existing file is never replaced.
- **Before the plan,** the orchestrator only confirms the risk level and, for an app used over a network, the network target. Without specs as well, it stops and says what it needs.
- **Placeholders:** the documenter may replace `<set when known: …>` (and Napkin Promotion's "filled in during Foundation") in `AGENTS.md` with a value the developer has run. Everything else in the file stays with the user.
- **Checks follow the project:** a project without an app, tests, a build or services leaves those checks out and uses the new "How a result is checked" line in `AGENTS.md`. Agents never add a test setup only for the workflow. Web apps keep all their checks.
- **Leaf splits follow planner → documenter → reviewer**, like every other plan change (before, the reviewer came before the documenter). The first new leaf becomes upcoming only after approval, and an interrupted review resumes in the next session.
- **New `templates/project_agents.md`.**
- **`templates/dev_plan.md`:** new Live services section and "How a result is checked".
- **`workflow-audit.mjs`:** reports a missing or differently spelled `AGENTS.md` and placeholders still open after a verified milestone; without `AGENTS.md` it reads the network target from `dev_plan.md`.

## Migrating from the previous version

Replace the skill folder and agent files. Projects with an `AGENTS.md` keep it. To let the agents fill in its placeholders, replace "Only the user edits this file." in it with:

> Only the user edits this file, with one exception: the documenter replaces a `<set when known: …>` or "filled in during Foundation" placeholder with a value the developer has run.

---

# development-workflow-local v3.30

## Why

In OpenCode, sub-agent calls with a long brief regularly failed with `Missing key at ["subagent_type"]`. The orchestrator had written `subagent_type` after the prompt, and it was read as part of the prompt text. A `task_id` written there can get lost the same way.

## What changed

- **`agents/orchestrator.md`:** new section "Calling a sub-agent". It fixes the argument order: `subagent_type`, `description`, `task_id` (only when continuing a session), and `prompt` always last. After a `Missing key` error the orchestrator sends the complete brief again in this order.

## Migrating from the previous version

Replace the skill folder and agent files. Nothing else changes.

---

# development-workflow-local v3.29

## What changed

- **Version number only:** jumps from 2.20 to 3.29, so it equals the version of `development-workflow`. The two stay equal from now on. No versions were skipped, and the skill is still based on development-workflow v3.9.

## Migrating from the previous version

Nothing to do.

---

# development-workflow-local v2.20

## Why

The asset-creator generates images (for example with ComfyUI) but nothing told it to look at them, and its browser tools are denied. It could report an asset as done without ever seeing it.

## What changed

- **`agents/asset-creator.md`:** new section "Look at what you generate". The agent opens every image it creates or changes with the file read tool (no browser) and judges subject, composition, artefacts, cut-out edges, transparency and fit to the brief. If the tool returns no image it says so in `VALIDATION` instead of claiming a visual check. A failing asset is fixed or regenerated before the report.
- No permission changes. The model serving the asset-creator (`llama-cpp-main/Qwen3.8-27B`) must accept images (llama.cpp needs a vision projector, `--mmproj`); otherwise the agent reports that it could not check.

## Migrating from the previous version

Replace the skill folder and agent files. Nothing else changes.

---

# development-workflow-local v2.19

## Why

The shared LLM module lived in two identical copies, one here and one in the other development workflow, with nothing checking that they stayed equal. The comfyui app module depends on it too. It now has one home: the new **llm-module** skill (2.9.0).

## What changed

- **Removed `templates/local-llm/`.** Foundation now copies the module from the llm-module skill's `templates/app-ts/`. Module 2.9.0 has the same API and behaviour as 2.8.0; it adds `src/lib/llm/MANIFEST.json` and neutral header comments.
- **`references/llm.md`** keeps only what this workflow decides: when the module is copied, `<run>` = the leaf id (`.tmp/<leaf>/`), checks at milestone verification, Planning and the MAJOR review checklist. The shared module, shared tools, rules 1–11 and tests moved to the llm-module skill's `references/llm.md`, with the same rule numbers.
- **SKILL.md, README, agents, AGENTS templates and project templates** name the llm-module skill as the module's source and say where its rules are. Apps that call a model need the llm-module skill installed next to this one.
- **`workflow-audit.mjs`:** checks `src/lib/llm/` against the `MANIFEST.json` that travels with the copy, so it no longer needs the module template next to the script. Copies from before 2.9.0 (no manifest) are checked against frozen 2.8.0 hashes of both workflows' copies (`scripts/llm-module-legacy.json`). An extra file under `src/lib/llm/` is still reported. The other LLM checks are unchanged.

## Migrating from the previous version

Replace the skill folder and agent files, and install the `llm-module` skill in the same skills folder. Projects on module 2.8.0 need nothing else: the audit accepts their copy. Projects on older modules recopy as before, now from the llm-module skill.

---

# development-workflow-local v2.18

## Why

The ComfyUI skill 6.0 ships an app module (`templates/app-ts`, `templates/app-py`) with graph builders, a stateless runner, output validation and prompt tasks. Apps that bypass it rebuild graphs by hand, call ComfyUI directly, lose prompt IDs on restart and write image prompts in templates of their own. development-workflow-local now says how projects use the module and checks that nobody edits it.

## What changed

- **New `references/comfyui.md`:**
  - The first leaf that needs ComfyUI copies the app module unchanged; module files and `_comfy-*` prompts and examples are never edited in a project.
  - All ComfyUI calls go through the module: no hand-built graphs, no direct `fetch`/`urllib`.
  - The app persists `onPromptId` before waiting; retry attempts come from the risk level and the background policy (`none` / `greenscreen`) from `AGENTS.md`, set in code, never in prompts.
  - Prompt tasks come from `COMFY_PROMPT_TASKS` into `TASKS`; the app writes `purpose` and selects subjects per request; review and manual prompts go through `validateSubmittedPrompt`; an LLM failure is *failed* with **Retry**, no fallback.
  - A needed module change is a question for the user and a new comfyui skill version.
  - Compatibility: comfyui app module 6.x needs LLM module ≥ 2.8.0. Includes Planning and a MAJOR review checklist.
- **`references/llm.md`:** one line: `_comfy-*` tasks are skill-owned like `_tool-*`. Rule 11 back-ported from development-workflow 3.26 ("Write the prompt for the model": only what the task needs, never mention what the model isn't asked to do, no restated code checks or policy, no override lists, fix order, rendered prompt saved and read), with its planning line, review checklist item and the "only a guide that fits this task" rule for supplied instructions; the supplied-guide example now names the ComfyUI `model-prompt-*.md` guides. `references/comfyui.md` refers to rule 11, which was missing here.
- **Rule 11 in SKILL.md and agents:** "Prompts are written for the model" in the LLM section; developer saves and reads the rendered prompt of each new or changed task; reviewer flags templates written for people instead of the model; planner marks each AI-output constraint "asked in the prompt" or "enforced in code".
- **SKILL.md, README:** version, a ComfyUI integration section pointing to `references/comfyui.md`.
- **Agents:** developer copies and uses the module; reviewer flags MAJOR edited module files, hand-built graphs, ComfyUI calls outside the module, prompt ID not persisted before waiting, policy in prompts, `_comfy-*` edits and prompts submitted without `validateSubmittedPrompt`; planner plans media leaves around the module; auditor lists the manifest check.
- **`workflow-audit.mjs`:** compares project copies of the module with the `MANIFEST.json` that travels with them (`src/lib/comfyui/` and any `comfyui_app/`, including nested Python packages) and reports edited or missing files as `comfyui-module-edited`. It needs no path to the comfyui skill. Projects without the module get no findings.

## Migrating from the previous version

Replace the skill folder and agent files. The shared LLM module is unchanged. Projects that already use ComfyUI: copy the comfyui skill's app module as its README says and replace hand-built graphs and direct calls with it in the next leaf that touches ComfyUI; until then the audit reports nothing, because there is no manifest.

---

# development-workflow-local v2.17

## Why

TokenRaccoon needed a chat questions card (extension 5 / M16) and was about to build it as a project task. Every chat app needs the same steps: asking for missing facts, titles, keeping long chats inside the context, follow-ups, routing, filling a record from free text, remembering preferences. They now ship once, tested, in the shared LLM module instead of being rebuilt (with new bugs) in every project.

## What changed

- **Shared LLM module v2.8.0** (`templates/local-llm/`): new `src/lib/llm/tools/`, exported from `@/lib/llm`. Every tool is a structured or prose task plus the code around it; the module still never offers model tool calling.
  - `askQuestions`: 0–6 `single`/`multiple` questions with option values, cleaned in code (blank, repeated, catch-all "Other" options and thin questions dropped; at most 6). Helpers without a model call: `buildQuestion`, `buildConfirmQuestion`, `validateAnswers` (all-or-nothing; own answers up to 4 000 characters), `formatAnswers` (the one user message), `matchOwnAnswer` ("use krea please" → Krea2, "not krea, flux" → ambiguous).
  - `conversationText`, `conversationTitle` / `fallbackTitle`, `planCompaction` + `compactConversation` (starts above 85% of the context per request, keeps the last 6 turns word for word, summary about 1 500 words for long histories, folded in chunks when the context needs it), `followUpSuggestions`, `routeIntent`, `extractFields` + `questionForField`, `rememberFacts` + `memoryText`.
  - Skill-owned prompts `prompts/_tool-*.md`, examples `test/prompt-examples/_tool-*/` and `test/llm-tools.test.ts`; `TOOL_TASKS` for `src/ai/tasks.ts` `TASKS`.
  - `LlmTask.runExample` (set by the tools only): `scripts/llm-prompt-check.ts` runs tool examples through the complete tool, so samples show what apps get.
  - Hardened after an integration test run (a separate agent built a small app on the tools before release): a negation in an own answer ("no, do not generate", "not flux") never matches an option, so it can't confirm an action; `validateAnswers` turns wrong request-body shapes into answer errors, refuses duplicate question ids, and takes an optional `check` for the app's own rules (still all-or-nothing); `planCompaction` keeps room for the reply on small contexts; `compactConversation` with nothing to fold in makes no call; `ModelMessage` is exported from `@/lib/llm`, so chat routes never import `ai`; the module test uses a `file` part instead of the deprecated `image` part.
  - `json.ts`: the JSON Schema `$schema` key is removed without an unused variable (default typescript-eslint config flagged it).
- **`streamChatTask` fails like tasks** (found by the integration run; existed before v2.8.0): its stream errors were the AI SDK's own (`AI_APICallError` with the full prompt in `requestBodyValues` and the server's response body), and cut-off or empty chat answers resolved as normal text. Now every error leaving the model stream is the module's content-free `LlmError` (or an `AbortError` for a cancel), and the result has `done`: resolves with `{ text }` for a usable answer, rejects with `LlmError` (`truncated`, `empty`, `invalid`, `unavailable`, `timeout`) otherwise. Chat routes save the reply from `done` instead of their own checks.
- **`references/llm.md`:** new **Shared tools** section (tool list, opt-in, titles and follow-ups only when the spec asks, `rememberFacts` only with spec approval, `appRole`, questions card flow, compaction, routing); copy list, tests, planning and review checklist updated.
- **`references/design.md`:** new section 9, UI patterns for the questions card, follow-up chips and the memory list (pattern only; no components shipped).
- **Agents:** developer uses shared tools where they fit and never edits tool files; reviewer flags edited tool files and tools used outside their flow rules.
- **`workflow-audit.mjs`:** module files are compared by their path in the template (subfolders such as `tools/` were reported as edited before), and the tools' prompts, examples and tests are checked too.

## Migrating from the previous version

Replace the skill folder and agent files. In projects with the LLM module: copy `templates/local-llm/` again (Foundation's copy step) as its README says (`src/lib/llm/` including `tools/`, `scripts/llm-prompt-check.ts`, `test/llm-module.test.ts`, `test/llm-tools.test.ts`, `prompts/_tool-*.md`, `test/prompt-examples/_tool-*/`), then run the module and tool tests. Projects with a task of their own that a shared tool now covers (e.g. a clarification or questions task) replace it through a change request. Chat routes that check finish reasons or wrap stream errors themselves switch to `streamChatTask(…).done`.

---

# development-workflow-local v2.15

## Why

The orchestrator could read, grep and list the whole project, so routing sessions filled its context with code, specs and history it only needed to pass on. Its context is now reserved for orchestration; research and fact finding move to a dedicated sub-agent.

## What changed

- **New `agents/researcher.md`** (`llama-cpp-main/Qwen3.8-27B`): reads and searches the project, searches and fetches the web, and writes research packages. Its only write permission is markdown in `.tmp/research/` (`edit: "*": deny, ".tmp/research/*.md": allow`); no commands, no questions, no sub-agents. Every finding carries a source (`path:line`, or URL with access date and version); unsourced claims go under **Not verified**; no decisions or recommendations. Facts that need a command (installed versions, lockfile audit) come from the files or registries that hold them, or are listed as not verified.
- **New `templates/research_package.md`:** Answer, Findings, Options (no recommendation), Not verified, Open questions, Notes; under about 150 lines.
- **Orchestrator:** hard rule 10 "never investigate". Read permission limited to the routing files (`AGENTS.md`, `current_task.md`, `project_start.md`, `dev_plan.md`, `milestones/*.md`); `grep` denied; `researcher` added to its task list. New **Research** section: user questions, bug reports and change requests (new **G** step 0), sub-agent `RESEARCH:` blockers and unclear routing go to the researcher. Only the researcher's short answer passes through the orchestrator; later agents read the package by path.
- **Sub-agents** (all but auditor) may return `BLOCKERS: RESEARCH: <question>`; the orchestrator resumes them with the answer. They still read the files their own work needs.
- **Cleanup:** `.tmp/research/` is deleted with the milestone's `.tmp/` content.
- **SKILL.md / README:** researcher role, research rule, research packages in the project-files table.

## Migrating from v2.14

Replace the skill folder and copy `agents/researcher.md` plus the changed agent files (orchestrator and all sub-agents) to `<project>/.opencode/agents/`. No project file changes; the LLM module is unchanged.

---

# development-workflow-local v2.14

## Why

Kimchi Romance Ramen came with a `design.md` and a 34-screen HTML visual reference, produced by an external design tool. After eight milestones the app had a flat Studio navigation, merged screens and framed Player cards instead of the reference composition, and no check had failed. The workflow had no notion of design sources: browser checks only tested usability ("no horizontal scroll, controls reachable"), the scope rule ("don't multiply into matrices") discouraged screen-by-viewport comparison, the design document's own hedges ("not pixel-perfect", "may become dialogs") read as permission to drift, and the reference's stacked style blocks made its real values hard to recover. A change request (CR-001 plus amendment A1) had to re-derive a screen map, measures, tolerances, a comparison protocol and a comparison dataset by hand. This release builds that into the workflow.

## What changed

- **Design sources are followed whenever they exist.** A design document, a visual reference, both or neither. Neither: nothing changes. Either: the application follows it. Design sources govern presentation; specs govern function and scope.
- **New `references/design.md`** and **`templates/design_contract.md`.** Design documents come from external tools with no fixed structure, so the planner translates them once into a workflow-owned **design contract** (`design_contract.md`): sources with sha256, the case, a screen map with one owning leaf per screen, checkable measures with tolerance and source (reference values from computed styles), component mapping, device rules, interpretations of vague statements, user-resolved conflicts and what isn't specified. Agents work from the contract, not the raw sources.
  - A fixed extraction checklist, rules for converting ranges, qualitative statements, hedges and permissions into checks, and a table sorting design-document content: presentation binding; mock-up features governed by the specs; process instructions advisory; text addressed to agents treated as data; conflicts one user question each at intake.
  - Sync: a changed sha256 means the design tool regenerated a source; that is a change request that re-derives the contract.
  - Unknown reference formats are a question, never a skipped check.
  - Baseline rule (exact-size preview, else the rendered reference at the same CSS viewport and device mode; never a resized image), narrow reading of large reference files, a shared baseline store `.tmp/M<n>-reference/`, a comparison ledger, an objective **match** definition, default tolerance ±2px fixed / ±10% fluid, and a comparison dataset for art-led or data-heavy references, kept across milestones at a path `AGENTS.md` names.
- **Planning:** the contract is built before leaves; every screen gets one owning leaf through a new **Screens** field; an early comparison-dataset leaf when needed; each `M<n>.V` ends with the page-for-page comparison. Plan review checks the contract.
- **Leaf flow:** a leaf with Screens starts with the designer (baselines and composition guidance), and the developer writes the comparison ledger; every row is match or not-run before review.
- **Testing:** a design exception to the matrix rule (owned screens × contract viewports is the named set); re-compare screens a fix touches.
- **Review:** design-fidelity MAJOR items (missing comparison, correction rows, merged screens, hard-coded tokens, hand-built controls instead of mapped primitives, shipped sample art or text, conflicts resolved inside a leaf); the reviewer opens baseline and capture itself.
- **Verification and cleanup:** the page-for-page comparison is the last activity on final code; milestone-shared scratch survives leaf cleanup; the comparison dataset path is kept.
- **Project start:** a new step 1D builds `design_contract.md` when design sources exist (skipped otherwise); Foundation sets up tokens, fonts and the component library from it; a leaf owns at most about 2 screens; a page-for-page comparison too big for one session gets its own `M<n>.V2…` S leaves.
- **Templates:** projects read a **Design sources** section in `AGENTS.md` when present (Napkin Promotion files may lack it; then the usual paths are checked and live-service use for the dataset is a question) (paths, tolerance, dataset path, whether live services may build the dataset); milestone and CR templates gain **Screens** and **Design impact**; `dev_plan.md` gains a Design line; history gains a **Design:** outcome line.
- **Agents:** designer, planner, developer, reviewer, orchestrator and auditor gain design sections.
- **`workflow-audit.mjs`:** reports design files without a contract, contract sources whose sha256 changed, contracts without hashes, closed leaves with Screens and no Design outcome, and milestones that own screens without a page-for-page comparison.

## Migrating from the previous version

Replace the skill folder and agent files. Projects without design sources need nothing else. Projects with design sources: add the **Design sources** section to `AGENTS.md`, then run a change request that builds `design_contract.md` and maps every screen to a leaf (existing screens that drift become leaves in that CR). The LLM module is unchanged.

---

# development-workflow-local v2.13

## Why

TokenRaccoon's M13 (module v2.6.3) failed about two of three chat messages. Every ordinary message runs two structured tasks before the reply (media detection, clarification check), with `repair: 'never'`. Their strict zod schemas rejected small JSON slips that local models make all the time: a nullable field left out, `""` instead of `null`, or one extra key such as `"reason"`. Open WebUI-style parsing (JSON described in the prompt, no grammar) stays the only option, so the module itself now tolerates these slips instead of failing.

## What changed

- **Shared LLM module v2.7.0** (`json.ts`, `tasks.ts`, `config.ts`): before the schema check, three fixes, guided by the task's zod schema only:
  - a missing field that accepts `null` (and is not optional) becomes `null`;
  - blank text in a field that accepts `null` becomes `null`;
  - unknown keys of a `.strict()` object are removed (non-strict objects: zod strips them as before).
  
  The fixes reach into nested objects, arrays, records and unions. A value that already fits a union option stays with that option; for discriminated unions only options with a matching discriminator are tried. Each fix is a `warn` issue in `LlmResult.issues` (path and a fixed message; never key names or values, which are model output), so the result status becomes `warn`. Wrong types, missing required values, enum mismatches and everything else still fail as before.
- **`references/llm.md` rule 4:** documents the fixes; task rules never need to treat `""` and missing as `null`; never ask the model for computed values such as character offsets, counts or positions in the input (quote the text, let code find positions). The reviewer list flags app code that repeats the module's fixes and model-computed offsets.
- **Module README:** structured-output and tolerant-validation rows.
- **`test/llm-module.test.ts`:** 5 new tests (51 in total): missing nullable field, blank text plus unknown key (content-free warning), still-failing cases (wrong type, enum, missing required), blank text in a non-nullable field kept, nested array and discriminated union.
- **Verification before release:** the tolerance logic was checked against zod's v4 API with 16 standalone cases (all pass) and `json.ts` type-checks under `--strict`. The full Vitest file could not be run in the release environment (no AI SDK install available): run it once on adoption.

## Migrating from v2.12

Replace the skill folder. In each project that calls a model, copy `templates/local-llm/src/lib/llm/` and `test/llm-module.test.ts` again (`json.ts`, `tasks.ts` and `config.ts` changed) and run `npx vitest run test/llm-module.test.ts`. No app changes needed; apps may remove code that turned `""` or missing fields into `null` themselves. Structured results that were rejected before may now pass with status `warn`.

---

# development-workflow-local v2.12

## Why

Fablefolk's adoption of module v2.6.2 found that the supplied test "counts attachments at a fixed cost, never their bytes" failed against the supplied implementation. `messagesSize` joined an attachment's empty placeholder, so a text part followed by an image gave `"look\n"` instead of `"look"`. The image bytes and the attachment count were already right.

## What changed

- **Shared LLM module v2.6.3:** `messagesSize` leaves out attachments and empty parts before joining, so attachments add no separator to the context estimate. The test's expectation stays as it was.
- The complete `test/llm-module.test.ts` (46 tests) was run against this version before release: all pass.

## Migrating from v2.11

Replace the skill folder. In each project, copy `templates/local-llm/src/lib/llm/` again (only `context.ts` and `config.ts` changed). No app changes needed.

---

# development-workflow-local v2.11

## Why

Fablefolk patched its project copy of module v2.5.2 locally (SL8-001…004) under a recorded, M8-only exception. All four are valid. Two of them also showed gaps that were still present in v2.6.1:

- the module's own code called `.catch` on AI SDK v7 `PromiseLike` results, which fails the type check;
- a credential in malformed JSON could still reach the repair attempt.

## What changed: shared LLM module v2.6.2 (upstream reconciliation of SL8-001…004)

| Local patch | Upstream outcome |
|---|---|
| SL8-001: `.catch` on `PromiseLike` in the module test | **Superseded, extended.** The test uses `Promise.resolve(first.consumeStream())`. The same fix is applied to the module's own code in `tasks.ts` (`consumeStream`, `usage`, `finishReason`), which failed the same type check with AI SDK 7. |
| SL8-002: central `protectedStrings`, pre-parse rejection | **Superseded, extended.** Same central `protectedStrings` setting and the same check before any parsing or repair: literal, percent-encoded and JSON-escaped forms, also in malformed or unclosed JSON. In addition, the stream guard now covers all protected credentials (literal and percent-encoded, split across chunks), so streaming chat no longer needs app-owned split-credential protection. The final chat check also catches escaped forms and reports them. Reason: "the answer contained a protected credential". |
| SL8-003: deterministic cancellation test | **Superseded, identical.** The promise gates are adopted as written. |
| SL8-004: either admission order accepted | **Superseded, alternative fix.** Instead of accepting both orders, the test now starts the second request only after the first was admitted. That keeps the exact assertion `['admitted 1', 'waiting 2', 'admitted 2']` deterministic. |

- `test/llm-module.test.ts` adds:
  - protected credentials in four forms (schema-invalid literal, malformed percent-encoded, unclosed JSON-escaped, escaped API key in valid JSON), each with one request, no retained output and a fixed reason;
  - a protected credential split across chat chunks.
- **`references/llm.md`, the module README:** `protectedStrings` and the credential rule.

## Migrating from v2.10 (or from a locally patched copy)

Replace the skill folder. In each project, copy `templates/local-llm/src/lib/llm/`, `scripts/llm-prompt-check.ts` and `test/llm-module.test.ts` again: this replaces any local patches SL8-001…004. Move other credentials into `configureLlm({ protectedStrings })`, and remove the app's own split-credential protection for chat once the module test passes.

---

# development-workflow-local v2.10

## Why

TokenRaccoon verified one remaining gap in module v2.6.0: text or valid JSON that came with a tool call could still count as a successful answer, for example when the server reported finish reason `stop` next to the tool call. The module never offers tools, so a tool call is always abnormal.

## What changed

- **Shared LLM module v2.6.1:**
  - The stream guard records any tool-call part and drops it, so tool parts never reach the caller or a chat stream. The SDK's own `toolCalls` are checked as a fallback.
  - A task answer that contains a tool call is `LlmError('invalid')` ("the answer contained a tool call"), whatever the finish reason and however valid its text or JSON. There's no repair, and it goes to `onRejected` with the original text.
  - Chat answers with a tool call go to `onRejected` with code `invalid`.
  - `test/llm-module.test.ts` covers structured, prose and chat answers.
- **`references/llm.md` rule 8 and the module README:** same rule.

## Migrating from v2.9

Replace the skill folder. In each project, copy `templates/local-llm/src/lib/llm/` and `test/llm-module.test.ts` again. Apps that rejected tool calls themselves can remove that code.

---

# development-workflow-local v2.9

## Why

TokenRaccoon's deep analysis of module v2.5.2 found nine shared-component issues, all confirmed against the source.

## What changed

- **Shared LLM module v2.6.0:**
  1. **Attachments in the context pre-check:**
     - text parts count by their text;
     - each image or file part counts at a central `LLM_ATTACHMENT_TOKENS` (default 1 024), never by its bytes;
     - messages and media are never changed.
  2. **Chat terminal check:**
     - a new stream guard inside the model stream captures the final answer, the finish reason and how the stream ended;
     - rejected chat answers go to `onRejected` with their original text when available: truncated, empty, unfinished, the new code `interrupted` (failed, cancelled, dropped), or one containing the key.
  3. **API-key guarantee without bypasses:**
     - the stream guard holds back (key length − 1) characters per text stream, so a key split across chunks is caught before any part of it reaches `onDelta` or a chat stream;
     - on a hit, text stops and the stream ends with an error;
     - structured output is also checked after JSON decoding (escaped keys);
     - the final text is checked once more as defence in depth.
  4. **Only a normal finish counts:** `stop` is accepted; `length` → `truncated`; content filter, error or unknown → `invalid`, even with schema-valid output. No repair for either. The finish reason seen in the stream is used, with the SDK's own as fallback.
  5. **Validated = returned:** structured output is normalised first, then validated. Prose that normalises to nothing is `empty`. `postProcess` still runs afterwards.
  6. **Error codes:** only an allowlist of known system and undici connection codes is named. Backend-supplied codes become a fixed category.
  7. **No redirects:** generation requests use `redirect: 'error'`, so admission for one server can't be used for another.
  8. **Prompt check:**
     - the first task argument is no longer dropped without `--out`;
     - unknown task names fail with exit code 2;
     - `--out` without a folder is an error.
  9. **Model list:** the `{ data: [...] }` envelope is validated. An empty list is valid; a missing list or an entry without an id is invalid; numeric ids become strings.
  - `test/llm-module.test.ts` covers each finding (all except 8, which is the script itself).
- **`references/llm.md` rules 5 and 8, the module README:** same rules.

## Migrating from v2.8

Replace the skill folder. In each project, copy `templates/local-llm/src/lib/llm/`, `scripts/llm-prompt-check.ts` and `test/llm-module.test.ts` again. Treat the new `onRejected` code `interrupted` like the others. Set `LLM_ATTACHMENT_TOKENS` if the vision model needs more than 1 024 tokens per image.

---

# development-workflow-local v2.8

## Why

A deep analysis of module v2.5.0/v2.5.1 by the Fablefolk agent found four more defects, besides the dropped-stream slot leak already fixed in v2.5.1:

- **Admission released too early:** `streamChatTask` released admission on the SDK's `onError`, which can fire for an error event while the response body is still open, so a second request could start.
- **Content in error messages:** errors copied provider and SDK exception text into `LlmError.message`, which the prompt check prints. That text can contain SSE payloads or server error text.
- **Admission callbacks:** a cancel from inside `onWaiting` could be missed, and an exception in `onAdmitted` could leave admission locked.
- **Partial reasoning tags:** an incomplete reasoning opener (`<thi`) could reach the answer text.

## What changed

- **Shared LLM module v2.5.2:**
  - **Admission follows only the real connection:** the body read to the end, dropped, cancelled, aborted (the body is cancelled first) or failed.
    - SDK error and end events no longer release it. A task ends a connection it no longer needs and waits for that before returning.
    - Released exactly once, for the default queue and for the app's `admission` hook.
  - **Content-free errors:** transport and provider failures become fixed classifications ("HTTP 500", "connection error (ECONNREFUSED)", "invalid response from the server"), never exception text. The same applies to `listModels` / `checkLlmHealth` and to the prompt check's fatal-error line.
  - **Safe callbacks:**
    - the queue registers the cancel listener before calling `onWaiting`, and checks again after it;
    - errors in `onWaiting` / `onAdmitted` are contained (logged by class name only);
    - a cancel during admission gives admission back before anything is sent.
  - **Partial reasoning tags:**
    - a new outer middleware holds back a trailing prefix of `<think>` in each text stream, and drops it only when the text ends there;
    - final text also drops an unclosed `<think>` block at the end;
    - ordinary text such as `a < b` or `<table>` is kept.
  - **Tests:** `test/llm-module.test.ts` covers each acceptance criterion:
    - an error event with the body open, for default and app admission;
    - a private marker in HTTP, malformed-SSE and schema-invalid-SSE failures that must not appear in errors or logs;
    - a cancel inside `onWaiting`;
    - throwing callbacks;
    - partial-tag cases.
- **`references/llm.md` rule 8 and the module README:** same rules.

## Migrating from v2.7

Replace the skill folder. In each project, copy `templates/local-llm/src/lib/llm/`, `scripts/llm-prompt-check.ts` and `test/llm-module.test.ts` again. No app changes needed.

---

# development-workflow-local v2.7

## Why

A reproducible bug in module v2.5.0: when a streaming chat connection to the model server dropped mid-answer, the app saved the partial reply and marked it failed, but the module kept its server slot locked. The next chat request to the same server was never sent. The slot was only released through the AI SDK's end, error and abort callbacks, and a dropped connection didn't reliably reach any of them.

## What changed

- **Shared LLM module v2.5.1:**
  - Admission now follows the actual HTTP connection to the model server. The module wraps the request's fetch and releases the slot (or the app's own `admission` lock) exactly once, when:
    - the response body is read to the end;
    - the body fails (dropped connection);
    - the body is cancelled;
    - or the request itself fails.

    That happens whichever comes first, whatever the SDK or the app does with the stream. The SDK callbacks stay as an extra path.
  - Applies to chat streams and tasks alike.
  - `test/llm-module.test.ts` has a regression test: a stream that drops mid-answer, then a second chat request that must be sent.
- **`references/llm.md` rule 8 and the module README:** admission lasts until the model server connection is over. Chat routes pass the route's `request.signal` as `abortSignal`, so a closed browser connection ends the model request too.

## Migrating from v2.6

Replace the skill folder. In each project, copy `templates/local-llm/src/lib/llm/` and `test/llm-module.test.ts` again. Check that chat routes pass `request.signal` to `streamChatTask`.

---

# development-workflow-local v2.6

## Why

TokenRaccoon's review of module v2.4.0 found three gaps and one bug:

- **Repair:** the repair attempt could not be switched off, while TokenRaccoon's approved rule allows one attempt.
- **Admission:** the queue was per process and keyed on the full URL, while TokenRaccoon's web server and media worker share one app-wide lock per server origin.
- **Rejected output:** the original answer wasn't consistently available for approved server-side logging.
- **Timeout bug:** the timeout started before admission, so waiting in the queue used up the time budget.

## What changed

- **Shared LLM module v2.5.0:**
  - **Central repair setting:** `repair: 'once' | 'never'` (`LLM_REPAIR`), default `once`. `never` means an invalid answer fails at once with **Retry**. `scripts/llm-prompt-check.ts` uses the same setting and shows it in each ledger line.
  - **Timeout counted from admission:** the request timeout (central, default 20 minutes, `LLM_TIMEOUT_MS`) starts only once a request is admitted. Waiting can still be cancelled but never times out.
  - **Queue per origin:** the internal queue is keyed on scheme://host:port, so the path no longer matters.
  - **Waiting / admitted callbacks:** `onWaiting` and `onAdmitted` on `runTask` and `streamChatTask`.
  - **Pluggable admission:**
    - a central `admission(server, signal) => Promise<release>` hook replaces the internal queue (never stacked), e.g. with an app-wide lock shared by several processes;
    - the module holds it until the request or stream has ended and releases it exactly once;
    - a request cancelled while waiting is never sent.
  - **Rejected output:**
    - `LlmError.rawOutput` holds the original, unmodified answer of the last rejected attempt (absent for empty answers and answers containing the API key);
    - `rawOutput` and `lastOutput` are now non-enumerable, so they never appear in `JSON.stringify(error)`;
    - a central `onRejected` hook receives every rejected attempt (code, content-free reason, original answer, whether a repair follows), for apps whose spec approves logging it;
    - a failing hook never changes the task's outcome.
  - `test/llm-module.test.ts` covers all of it.
- **`references/llm.md`:**
  - rule 7: central timeout counted from admission, no app timeouts or retries;
  - rule 8: repair setting, waiting/admitted, rejected output and `onRejected`;
  - The shared module: admission;
  - review checklist.
- **Developer and reviewer agents, `SKILL.md`, `README.md`:** same rules.

## Migrating from v2.5

Replace the skill folder and agent files. In each project, copy `templates/local-llm/src/lib/llm/`, `scripts/llm-prompt-check.ts` and `test/llm-module.test.ts` again. Move any app-level timeout, repair switch, model-server lock or rejection logging into `configureLlm` (`timeoutMs`, `repair`, `admission`, `onRejected`).

---

# development-workflow-local v2.5

## Why

Apps that use the ComfyUI skill have the app's own model write diffusion, video and music prompts, following the skill's complete prompt guides (e.g. `krea2-system-prompt-reference.md`, `acestep-v1.5-xl-sft-system-prompt.md`). Those guides run to hundreds or thousands of words, so they broke the 300-word template budget. The workflow also gave no place for them, so agents could only condense or paraphrase validated instructions.

## What changed

- **Shared LLM module v2.4.0:**
  - Templates can include supplied instructions with `{{> supplied/<library>/<file>}}`. The module inserts the file verbatim: placeholders, `<…>` and comments inside it are left alone.
  - Only files under `prompts/supplied/` can be included, and values (user input) can never trigger an include.
  - Missing files are a config error.
  - The module test covers it.
  - Nothing changes for apps without supplied instructions.
- **`references/llm.md`:**
  - **Placement:** `prompts/supplied/<library>/`, byte-for-byte copies, with a `SOURCE.md` listing library, version, original paths and a sha256 per file. Never edited or paraphrased.
  - **What to include:** the model-facing guide, not agent routing, workflows or job schemas.
  - **Rule 5:** supplied text is exempt from the template budget but counts toward the context budget.
  - **Rule 4:** prose task for a one-paragraph answer, one schema field per part otherwise.
  - Review checklist updated.
- **Audit script:** checks every `prompts/supplied/<library>/` against its `SOURCE.md` (missing, unlisted or changed files).
- **Developer and reviewer agents, `SKILL.md`, `README.md`:** same rules.

## Migrating from v2.4

Replace the skill folder and agent files. In each project, copy `templates/local-llm/src/lib/llm/` and `test/llm-module.test.ts` again. Apps that use a library's prompt guides (e.g. ComfyUI): move them to `prompts/supplied/<library>/` as unedited copies with a `SOURCE.md`, and replace any pasted or condensed versions in templates with `{{> supplied/…}}`.

---

# development-workflow-local v2.4

## Why

Fablefolk's approved plan requires that a credential can never end up in a prompt. Module v2.3.0 repairs an invalid answer by sending it back to the model, without first checking whether that answer contains the request's API key. No leak was observed: the key travels only in the HTTP header. But apps can't add the check themselves, because the repair happens inside the module.

## What changed

- **Shared LLM module v2.3.1:**
  - When an API key is set and an answer (valid, invalid, cut off or empty) contains it, `runTask` stops at once with `LlmError('invalid')`.
  - The answer is never repaired (so never put into a prompt), logged, kept in `lastOutput` or returned. The user can retry.
  - `test/llm-module.test.ts` covers it.
- **`references/llm.md` rule 8:** the same rule.

## Migrating from v2.3

Replace the skill folder. In each project, copy `templates/local-llm/src/lib/llm/` and `test/llm-module.test.ts` again. No app changes needed.

---

# development-workflow-local v2.3

## Why

Fablefolk's review of module v2.2.0 found real gaps in how it handles the model server:

- the one-request-at-a-time queue could be split by different spellings of the same URL;
- a cancelled request could still be sent, or its slot could be freed while the server was still generating;
- models could only be listed once a model was already configured;
- the module retried transport errors automatically and repaired cut-off answers, which mostly doubled the load and ran out of context;
- a JSON parse error could quote generated text into logs and errors.

## What changed

- **Shared LLM module v2.3.0:**
  - **Queue:** keyed on the normalised server URL (host case, default port and trailing slashes don't matter). A slot passes straight to the next waiter, so no new request can slip in between. New `withModelServerSlot(url, fn)` lets an app's remaining own model calls share the queue during a migration.
  - **Cancellation:**
    - a request cancelled before or while it waits in the queue is never sent;
    - `streamChatTask` frees its slot only when the stream has really ended (`onEnd`, `onError` or `onAbort`), never on the abort signal itself.
  - **Model discovery:** new `listModels({ baseURL, apiKey })` works before any model is selected. `checkLlmHealth()` uses it for the configured model.
  - **Failure policy:**
    - no automatic transport retries (`maxRetries: 0` for tasks and chat);
    - at most one repair, only for a completed, non-empty invalid answer;
    - cut-off and empty answers fail at once with the new codes `truncated` and `empty`;
    - every `LlmError` is *failed* with **Retry**.
  - **Content-free diagnostics:** JSON parse and schema problems name only the position or the field path and issue kind, never text from the answer. Error messages are redacted (API key, URL credentials, Bearer tokens) and kept short. `LlmError.lastOutput` is documented as UI-only. `LLM_DEBUG=1` still logs request bodies, on purpose and off by default.
  - **Key protection:** a server URL with a user name or password is refused (`config`); the optional API key is the only way to send credentials.
  - **Tests:** the stub can return HTTP errors (`{ status: 500 }`) and cut-off answers (`{ finishReason: 'length' }`). `test/llm-module.test.ts` covers the URL-form queue, cancellation before and while queued, `listModels` without a model, zero retries, no repair for cut-off or empty answers, content-free errors and URL credentials.
  - `scripts/llm-prompt-check.ts` counts cut-off and empty answers as failed examples.
- **`references/llm.md`:**
  - rule 8 rewritten as the module's fixed failure, repair and cancellation policy;
  - model server settings cover `listModels` and no credentials in the URL;
  - migration of existing apps uses `withModelServerSlot`;
  - review checklist updated.
- **Developer and reviewer agents, `SKILL.md`, `README.md`:** same rules.

## Migrating from v2.2

Replace the skill folder and agent files. In each project, copy `templates/local-llm/src/lib/llm/`, `scripts/llm-prompt-check.ts` and `test/llm-module.test.ts` again. Then:

- handle the new `LlmError` codes `truncated` and `empty` like the others (*failed* with **Retry**);
- remove any app-level retries;
- remove any logging of generated content or `lastOutput`;
- if a settings page lists models through a workaround, switch it to `listModels`.

---

# development-workflow-local v2.2

## Why

The shared LLM module had no way to send connection credentials. A model server started with `--api-key`, or one behind a proxy that requires a key, answered every call and health check with 401, and the app only reported that the server couldn't be reached.

## What changed

- **Shared LLM module v2.2.0:** an **optional** API key.
  - Set `LLM_API_KEY`, or the optional `apiKey` field through `configureLlm` when the app keeps the model server in its settings.
  - When set, model calls and the health check send `Authorization: Bearer <key>`. When empty, nothing is sent and behaviour is unchanged.
  - The debug log never prints headers, so it never shows the key.
  - The health check now says "The server requires an API key" or "The server rejected the API key" instead of a bare HTTP status. Calls refused with 401/403 fail with a clear message.
  - `createLlmStub` and `startLlmStubServer` take `{ requireApiKey }` and record request headers. `test/llm-module.test.ts` covers calls with no key, the right key and a wrong key.
- **`references/llm.md`:**
  - Model server settings: the key is optional, stored server-side, never logged, never hard-coded, never sent to the browser in full.
  - Review checklist item for this.
- **`SKILL.md`, `README.md`:** same rule.
- **Audit script:** flags an API key or Bearer token hard-coded in app code.

## Migrating from v2.1

Replace the skill folder. In each project, copy `templates/local-llm/src/lib/llm/` and `test/llm-module.test.ts` again. Add `LLM_API_KEY=` (empty) to `.env.example`. Apps with a model-server settings page add an optional, masked API key field and pass it through `configureLlm`.

---

# development-workflow-local v2.1

## Why

Three changes to how apps call local models, to match what already works in OpenCode and Open WebUI:

- **Output limits were set per task.** That repeated the same guesswork in every project, and gave thinking no limit of its own.
- **Structured output relied on a server grammar.** That grammar applies from the first token, which conflicts with thinking. Open WebUI simply reads the JSON from the answer.
- **The app sent model settings** (temperature, top_p, top_k, min_p, thinking on/off) that belong to llama.cpp.
- **The module targeted AI SDK v6,** while the standard is v7. It also didn't enforce the risk level's "one request at a time per model server".

## What changed

- **Shared LLM module v2.1.0** (`templates/local-llm/`):
  - **Central output limits, OpenCode's values.** Max output tokens 32 000 (`OUTPUT_TOKEN_MAX`; thinking and answer share it), lowered automatically to what the context still holds. Thinking budget min(16 000, max output / 2 − 1), OpenCode's default "high" budget. A prompt that leaves under 1 024 tokens for thinking or the answer is a context error. The budget is sent to llama-server as `reasoning_budget_tokens` (and its alias `thinking_budget_tokens`). Set once in the module (environment variables for the whole app), never per task or per call: `maxOutputTokens` and `timeoutMs` are gone from task definitions.
  - **JSON the Open WebUI way.**
    - The JSON Schema goes into the system prompt.
    - The answer is taken from the first `{` to the last `}`, parsed, and checked with the zod schema.
    - No JSON object, unparseable JSON or a schema mismatch → one repair with the exact problem → *failed* with **Retry**.
    - No `response_format` grammar any more, so structured tasks can think too.
  - **Thinking is always on; model settings are llama.cpp's.** The app sends only the max output tokens and the thinking budget. It never sends temperature, top_p, top_k, min_p or thinking on/off: those are set on llama-server. Profiles (`PROFILES`) are gone; a task has only its name, schema, `postProcess` and rules.
  - **AI SDK v7:**
    - `instructions` instead of `system`, `usage` instead of `totalUsage`;
    - install `ai@7`, `zod@4`, Node.js 22+;
    - the module imports `zod/v4`.
  - **One request at a time** per model server (in-process queue; `LLM_MAX_PARALLEL` raises it).
  - New settings: `LLM_MAX_OUTPUT_TOKENS`, `LLM_THINKING_BUDGET`, `LLM_TIMEOUT_MS`, `LLM_MAX_PARALLEL`.
  - `test/llm-module.test.ts` covers the limits, the JSON extraction, the queue and the small-context case.
- **`references/llm.md`:**
  - Rule 4: Open WebUI parsing.
  - Rule 5: the schema block doesn't count toward the prompt budget.
  - Rule 7: output limits are central; sampling and thinking on/off are llama.cpp's domain.
  - Rule 8: what counts as invalid.
  - Planning and review checklist updated to match.
- **`SKILL.md`, `README.md`, developer, reviewer and planner agents, `dev_plan.md` template (no profile column):** same rules.
- **Audit script:** flags max output tokens or a thinking budget set outside the module, and sampling settings or thinking switches in app code.

## Migrating from v2.0

Replace the skill folder and agent files. In each project, copy `templates/local-llm/src/lib/llm/`, `scripts/llm-prompt-check.ts` and `test/llm-module.test.ts` again, then:

- upgrade to `ai@7` and `zod@4` (Node.js 22+);
- remove `maxOutputTokens` and `timeoutMs` from `src/ai/tasks.ts`;
- remove `profile` from every task and any sampling settings from app code; set sampling on llama-server instead;
- import zod from `zod/v4` in `src/ai/tasks.ts`.

---

# development-workflow-local v2.0

## Why

Apps built with the workflow kept getting invalid or unusable output from the local models, while OpenCode and Open WebUI worked fine with the same llama.cpp servers. OpenCode uses the same Vercel AI SDK; the difference is configuration (explicit sampling settings, streaming, reasoning kept out of the answer, enforced JSON schema). Every project rebuilt its model access from scratch and then needed corrections. v2.0 makes one proven implementation the standard, and stops failing output for the small variations local models always have.

## What's new

- **Shared LLM module** `templates/local-llm/` (v2.0.0), on the Vercel AI SDK v6 + `@ai-sdk/openai-compatible`:
  - always streamed chat completions;
  - explicit temperature, top_p, top_k and min_p per task profile (`thinking`, `fast`, `structured`);
  - thinking off for structured output;
  - reasoning kept out of the answer;
  - the JSON schema enforced on the server as a grammar;
  - a context check before each call, `maxOutputTokens` and a timeout per task;
  - one repair attempt that sends the problems back, then `LlmError('invalid')` → *failed* with **Retry**;
  - `LLM_DEBUG=1` request logging and a health check.

  Projects define tasks in `src/ai/tasks.ts`, with one template per task in `prompts/<task>.md` (system prompt above `<!-- user -->`, user message below, `{{placeholders}}`).
- **Foundation copies the module unchanged**; `src/lib/llm/`, `scripts/llm-prompt-check.ts` and `test/llm-module.test.ts` are never edited in a project. A change goes into the skill template as a new module version.
- **Tolerant output validation:** sentence, word and item counts are targets.
  - Within ±30%: accepted.
  - Within ±60%: accepted unchanged, with a logged warning.
  - Beyond ±60%, empty, cut off or not valid JSON: invalid → one repair.

  Item counts are no longer exact unless the spec needs it (`items(..., { exact: true })`). Wording, style and order are never validated.
- **Prompt-check script** `scripts/llm-prompt-check.ts` runs rule 9 and writes the ledger lines and the content-review samples (rule 10).
- **Test stub:** unit tests use the module's HTTP stub (`createLlmStub`); browser checks can use `startLlmStubServer`. `test/llm-module.test.ts` checks the module in each project.
- **Changed files:**
  - `references/llm.md`: rewritten around the module.
  - `SKILL.md`, `project-start.md` (Foundation leaf, AI task rows, checklists), `testing.md`, `planning.md`.
  - Templates: `dev_plan.md` (AI task columns), `milestone.md` and `release_gate.md` (script commands).
  - Agents: developer, reviewer, planner, architect, auditor.
- **Audit script** flags:
  - edits to the module;
  - model calls or `ai` imports outside it;
  - AI tasks without a prompt template or with fewer than 3 examples.

## Unchanged from v1.0

Everything else: step-by-step project start, only S leaves, full hand-offs, one step per session, release gate, milestone audit, model lines and permissions.

# development-workflow-local v1.0 (from development-workflow v3.9)

## Why

Local models with a 120k-token context lose track of the workflow. They plan too much in one call, get leaves too big to finish in one session, and lose details when the orchestrator summarises one agent's output for the next. v3.9 put the flow in `AGENTS.md`. This variant goes further: a dedicated workflow for local models, built around a step-by-step project start.

## What's different from v3.9

- **Project start, one file per session.** Every step runs planner → documenter → reviewer; `CHANGES_REQUIRED` goes back to the planner (complete corrected file, never a diff) → documenter → reviewer until approved; then the documenter marks the step approved. After three rounds without approval, the user is asked. The steps:
  1. `dev_plan.md`, with the full milestone list;
  2. Foundation (`M0`);
  3. MVP milestone(s);
  4. the MVP release gate;
  5. Extension 1 milestone(s);
  6. each further extension;
  7. `current_task.md`.

  Each step has a defined content and review checklist (`references/project-start.md`).
- **`project_start.md`** tracks the steps, the next step and open review findings, so each session knows where to continue.
- **All milestones are planned up front**, not one or two at a time.
- **Only S leaves:** one slice, 2–4 criteria, at most about 5 source files plus tests, one area, no open design decision. There are no M or L routes, and no planner step per leaf. A leaf that turns out too big: the developer stops early and the planner splits it.
- **Milestone size:** at most about 12 implementation leaves. A larger MVP or extension becomes consecutive milestones, each its own project-start step.
- **Full hand-offs:** the orchestrator passes each sub-agent's complete output word for word (`PREVIOUS OUTPUT (<agent>, complete):`), and user answers too. Files are passed by path.
- **MVP release gate:** a milestone of S check leaves (suite/coverage/build, the whole MVP like the user, live smoke checks, prompt checks and content review, quarantine), with S fix leaves on failure and a user-acceptance question at the end.
- **Planner** returns file content between `FILE:` / `<<<CONTENT` / `CONTENT>>>` markers; the **documenter** writes it exactly as given.
- **Flow in the agent files:** the orchestrator's file holds the complete step-by-step flow (start-of-session table, brief format, flows P, L, V, R, G); `AGENTS.md` stays project-only.
- **Model lines:** orchestrator `llama-orch/orch-Qwen3.6-35b-a3b`; all sub-agents `llama-cpp-main/Qwen3.8-27B`.
- **Every sub-agent** gets a short "Working with a 120k context" section: read only the named files and sections, and keep its answer complete but lean.
- **Permissions:** the documenter now has an explicit `skill: allow`; every agent states every tool explicitly.
- **Audit script:**
  - flags leaves that aren't S and milestones over about 12 leaves;
  - requires `model`, `skill` and `websearch` lines in agent files.

## Unchanged from v3.9

Risk level and proportionality, testing the real app, the LAN network target, the LLM integration rules, simplify and verification leaves, the milestone audit, questions only through the orchestrator, and no git or deploy without approval.
