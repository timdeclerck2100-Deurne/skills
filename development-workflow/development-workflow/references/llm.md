# LLM integration

Applies when the app itself calls a language model while the user works with it. The app's model calls follow the **llm-module** skill: its `SKILL.md`, its `references/llm.md` (the shared module, the shared tools, rules 1–11 and tests) and its `templates/app-ts/README.md` (copy steps and API). Rule numbers in this file refer to that `references/llm.md`. Apps that call a model need the llm-module skill installed next to this one.

This file adds what the workflow decides: when the module is copied, where the checks run, how the work is planned and what the reviewer treats as MAJOR.

## In this workflow

- **The first milestone (M0, or the first leaf that needs a model)** copies the module unchanged from the llm-module skill's `templates/app-ts/`, as its README says. No feature leaf builds model access of its own.
- **`<run>` is the leaf id.** Rules 9–11 write to `.tmp/<leaf>/` (ledger, `samples/`, `prompts/`).
- **At milestone verification** the developer runs the prompt check (rule 9) for each task the milestone added or changed, reviews the samples (rule 10) and saves the rendered prompts (rule 11).
- **A needed module change** is a `QUESTION:` for the user and a new llm-module skill version, copied again; never an edit in the project.
- The audit (`scripts/workflow-audit.mjs`) checks the copy against `src/lib/llm/MANIFEST.json`. Projects copied before module 2.9.0 have no manifest and are checked against the frozen 2.8.0 hashes in `scripts/llm-module-legacy.json`.

## Planning

- A step a shared tool covers names the tool in the AI-task table instead of a new task (input facts and what the app does with the result; the tool's own targets are fixed).
- The plan (`dev_plan.md` → AI tasks) lists per task: its input (which saved facts), its output (schema or prose), its targets with the accepted range, and what `postProcess` does in code. Output limits and model settings are never planned per task. That table is where rules 1–5 are applied, before code exists.
- Spec requirements about AI output are split in the plan into "asked in the prompt" and "enforced in code". Most belong in code. Only the first kind may appear in a template (rule 11); a CR or plan never asks a template to "state" a project policy, a code check or a precedence rule.
- Targets are written as "summary: target 3 sentences, accepted 2–4"; exact item counts only with the spec line that needs them.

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
