# ComfyUI integration

Applies when the app itself generates images, edits images, makes video clips or music through a ComfyUI server. Every app uses the same, proven access: the comfyui skill's app module (comfyui skill 6.x). It builds the graphs, talks to the server, waits, validates the files and writes the model prompts, so the app only decides *what* to make and *when*. Compatibility: **comfyui app module 6.x needs the llm-module skill's module ≥ 2.8.0** (supplied includes and `runExample`); the prompt tasks run on that shared LLM module (`references/llm.md`).

## The shared module

- **The first leaf that needs ComfyUI copies it unchanged:** the comfyui skill's `templates/app-ts` (TypeScript: `src/lib/comfyui/`, `prompts/_comfy-*.md`, `prompts/supplied/comfyui/`, its tests) or `templates/app-py` (Python: `comfyui_app/` and its tests), exactly as its README says. The module's `MANIFEST.json` travels with the copy and lists every skill-owned file with its sha256; the audit compares against it.
- **Module files, `_comfy-*` prompts and their examples are never edited in a project.** A needed change is a question for the user; the change goes into the comfyui skill as a new version and is copied again. No copies, variants or wrappers with their own logic.
- **All ComfyUI calls go through the module.** No hand-built graphs or workflow JSON in the app, no direct `fetch`/`urllib`/websocket to the ComfyUI server, no own polling or output handling. Use `runJob` / `cancelJob` and the builders, capabilities and output checks the module exports.
- **Persist `onPromptId` before waiting.** `runJob` reports the prompt ID through `onPromptId`; the app saves it with the job (so a restart can resume or cancel it) before `runJob` waits for the result.
- **Retry attempts come from the risk level in `AGENTS.md`** and are passed as `RunOptions.retry.attempts` (`1` = none). Never decided per call, never a retry loop of the app's own.
- **Background policy is set in code from `AGENTS.md`:** `background: 'none' | 'greenscreen'` on the job. It never appears in a prompt.
- **A failed job is shown as failed with Retry.** The app doesn't repair outputs, swap models or fall back to something else.

## Prompt tasks (TypeScript)

- The module's prompts come from the LLM module's tasks: take the ones the app uses from `COMFY_PROMPT_TASKS` (or all via `COMFY_PROMPT_TASK_LIST`) and add them to `TASKS` in `src/ai/tasks.ts`, so the prompt check covers them unchanged.
- Apps call the module's prompt functions (`writeImagePrompt`, `writeEditPrompt`, `writeVideoPrompt`, `writeMusicPrompt`) with labelled facts: they write a one-line `purpose` and choose per request which subjects appear (`subjects[]` with a `label` and the `facts` that matter, plus `setting`, `scene`, the user's `direction`) and the `avoidTerms` (words that must not appear, never sent to the model). No IDs, file paths, service addresses or project policy in the facts.
- **LLM failure → the step is failed with Retry.** No template-built or canned fallback prompt.
- **Review and manual prompts** (a prompt the user edits, or one that comes from somewhere else) go through `validateSubmittedPrompt` before `runJob`.
- `_comfy-*` prompts and examples are skill-owned like `_tool-*` (`references/llm.md`). The rules for prompts written for the model (rule 11) are already met by them; the project adds nothing to them.

## Planning

A leaf that makes media names, in its entry: the task types (image, edit, video, music), the prompt tasks it adds to `TASKS`, where the prompt ID is persisted, the background policy and the retry attempts (with the risk level they come from), and what the app writes for `purpose` and which subjects it selects per request. The first such leaf copies the module (see above); later leaves only use it.

## Review checklist

The reviewer treats each of these as a MAJOR finding:

- an edited module file, `_comfy-*` prompt or example, or a module file missing or changed (the audit compares with `MANIFEST.json`);
- a workflow graph built or patched by hand;
- a ComfyUI call (`fetch`, `urllib`, websocket) outside the module;
- a prompt ID not persisted (through `onPromptId`) before the app waits;
- retry attempts not taken from the risk level, or a retry loop of the app's own;
- background policy (greenscreen, transparency) stated in a prompt or decided per call instead of in code from `AGENTS.md`;
- a prompt submitted to `runJob` (review or manual) without `validateSubmittedPrompt`;
- a prompt task the app uses missing from `TASKS`, or a fallback prompt after an LLM failure;
- facts sent to the prompt functions that are IDs, whole records or project policy, or a missing `purpose`/subject selection per request.
