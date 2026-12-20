---
name: llm-module
description: Shared module (v2.10.0) for an app's own calls to an OpenAI-compatible model server such as llama.cpp - one client, tasks with schemas and tolerant validation, one repair, prompt checks against the live model, and ready-made tools (questions card, titles, compaction, follow-ups, routing, field extraction, memory). Copied unchanged into TypeScript apps. Use when an app calls a language model, or when writing, checking or reviewing an app's prompts and AI tasks.
compatibility: TypeScript apps on Node.js 22+ with the Vercel AI SDK v7; an OpenAI-compatible model server
metadata:
  version: "2.10.0"
---

# LLM module v2.10.0

One proven way for an app to call its language model. Apps copy the module unchanged and write only their own tasks, prompts and examples. The module handles everything else: streaming, output limits, reasoning, JSON reading, validation, repair, one request at a time per server, cancelling and content-free errors.

The skill version and the module version are the same number (`VERSION`, `LLM_MODULE_VERSION`, `MANIFEST.json`).

## Files

| File | Read it when |
|---|---|
| `templates/app-ts/README.md` | Copying the module into a project, configuring it, adding a task, using a shared tool, the API |
| `references/llm.md` | Designing, writing, checking or reviewing AI tasks and prompts: the module's guarantees, the shared tools, rules 1–11, tests |
| `CHANGES.md` | Updating a project from an older module version |

Read only the file the current step needs.

## Core rules

- **Copy once, never edit.** A project copies `templates/app-ts/` as its README says, before its first model call. `src/lib/llm/`, `scripts/llm-prompt-check.ts`, the module and tool tests and the `_tool-*` prompts and examples are never edited in a project. `src/lib/llm/MANIFEST.json` lists their sha256, so an audit can verify the copy. A needed change is a question for the user and a new version of this skill, copied again.
- **All model calls go through it:** `runTask`, `streamChatTask`, the shared tools and `checkLlmHealth`. No other file imports `ai` or `@ai-sdk/*`, creates a model client or calls `/v1/chat/completions`.
- **The project owns only** `src/ai/tasks.ts`, its templates in `prompts/`, its example sets in `test/prompt-examples/`, and the feature code that builds each task's input facts and uses the result.
- **Rules 1–11** (`references/llm.md`), in short:
  1. code does what code can do, and counts are targets with tolerance bands;
  2. one task per call;
  3. send only what the task needs: confirmed decisions, not discussion, and one version of each fact;
  4. the schema carries the structure;
  5. a prompt budget of about 300 words;
  6. prompts are readable template files;
  7. generation settings are central or llama.cpp's;
  8. simple failure handling: no retries, at most one repair;
  9. check prompts against the real model;
  10. review the content, not only the validity;
  11. write the prompt for the model: a label is not a filter, and what stays and what changes are separate inputs.
- **Use a shared tool** instead of a task of your own when one fits its purpose.
- **Tests** stub the HTTP boundary with `createLlmStub`. They never mock the `ai` package or the module.

## Compatibility

- **comfyui app module 6.x** needs module 2.8.0 or newer: supplied includes (`{{> supplied/…}}`) and `LlmTask.runExample`.
- **`development-workflow` and `development-workflow-local`** name the step that copies the module, and check the copy in their audit.

## Releasing a new version (skill maintainers)

Change `templates/app-ts/`, raise the version in `VERSION`, in this file's `metadata.version` and title, and in `LLM_MODULE_VERSION`, then run `node scripts/build-manifest.mjs`. `node scripts/build-manifest.mjs --check` must pass before release. Record the change and its migration steps in `CHANGES.md`.
