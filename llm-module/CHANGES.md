# Changes

Module versions 2.0.0–2.8.0 were released inside `development-workflow` (v3.x) and `development-workflow-local` (v2.x); their history is in those skills' `CHANGES.md` ("Shared LLM module v…" entries).

---

# 2.8.0 → 2.9.0 (first release as its own skill)

## Why

The module lived in two identical copies, one in each development workflow, with nothing checking that they stayed equal. The comfyui app module also depends on it. It now has one home, and the skill version and module version are the same number.

## What changed

- **New skill `llm-module`:** `SKILL.md`, `references/llm.md` (the shared module, shared tools, rules 1–11 and tests, moved from the workflows' `references/llm.md` with the same rule numbers), `templates/app-ts/` (the module, moved from the workflows' `templates/local-llm/`), `scripts/build-manifest.mjs`.
- **`src/lib/llm/MANIFEST.json` (new):** the sha256 of every skill-owned file (`src/lib/llm/**`, `scripts/llm-prompt-check.ts`, `test/llm-*.test.ts`, `prompts/_tool-*.md`, `test/prompt-examples/_tool-*/`), so an audit can verify a project copy without the skill's path. Hashes are taken over the text with CRLF as LF and trailing whitespace trimmed.
- **Header comments** in `config.ts` and `index.ts` name the llm-module skill; `LLM_MODULE_VERSION = '2.9.0'`.
- **Rules 9–11** name the output folder `.tmp/<run>/` instead of `.tmp/<leaf>/`, so they read the same with or without a workflow. The development workflows map `<run>` to the leaf id.
- **No API or behaviour change.**

## Migrating from 2.8.0

Nothing is required. The development-workflow audit accepts 2.8.0 copies from either workflow through frozen 2.8.0 hashes. To move to 2.9.0, copy `templates/app-ts/` again as its README says (every line except `src/ai/tasks.ts`), then run `npx vitest run test/llm-module.test.ts test/llm-tools.test.ts`.
