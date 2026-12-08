# v6.0 → v6.1

## Why

The shared LLM module that the TypeScript prompt tasks build on moved out of the development workflows into its own skill, **llm-module** (2.9.0).

## What changed

- **Documentation only:** `SKILL.md` and `templates/app-ts/README.md` name the llm-module skill as the source of the shared LLM module (still 2.8.0 or newer) and of the `references/llm.md` rules they cite.
- **The app modules are unchanged and stay at module version 6.0.0** (`COMFY_MODULE_VERSION`, both `MANIFEST.json` files, `SOURCE.md`). `scripts/sync-templates.mjs` now reads the module version from `COMFY_MODULE_VERSION`, which must match in app-ts and app-py, instead of from `VERSION`, so a documentation-only skill release changes no module file.

## Migrating from v6.0

Replace the skill folder. Projects keep their module copy; install the `llm-module` skill if the project follows a development workflow.

---

# v5.2 → v6.0

## Why

Every app that used ComfyUI had problems writing ComfyUI prompts, and rebuilt the same client code with new bugs. Kimchi Romance Ramen CR-004 is the latest example: leaked non-visual facts, greenscreen/LTX/`image 2` noise in image prompts, and override lists cancelling agent guides. The skill now ships the proven parts once, tested, the way the shared LLM module did for model access.

## What changed

- **App module, TypeScript (`templates/app-ts`)**, copied unchanged and never edited in a project:
  - client, six workflow builders (one per atomic task), `checkCapabilities`, stateless `runJob` and `cancelJob`, `background.ts` (greenscreen clause + ClearFrame port), stub server for tests;
  - each module carries a `MANIFEST.json` (path → sha256) that the development-workflow audit checks.
- **App module, Python (`templates/app-py`)**: the same without LLM calls and without WebSocket progress; stdlib only, Python 3.10+; shared test fixtures with the TypeScript module.
- **Prompt tasks (TypeScript only)**: `writeImagePrompt`, `writeEditPrompt`, `writeVideoPrompt`, `writeMusicPrompt`, with six skill-owned `_comfy-*` templates, schemas, three to four examples each, and `COMFY_PROMPT_TASKS` for the app's `TASKS`. They obey the shared LLM rules (rule 11: one guide per task, labelled inputs chosen by the app, no policy in prompts). **The minimum LLM module is 2.8.0** (supplied includes and `runExample`).
- **Greenscreen prompts**: with `background: 'greenscreen'`, `writeImagePrompt` and `writeEditPrompt` leave `setting` and `scene` out and add the framing line `SUBJECT_ALONE` ("the subject alone; describe no surroundings"); greenscreen is never named to the model. `Length` inputs carry budgets computed in code (`videoLength`, `musicLength`, exported).
- **Count bands**: word and item counts are accepted from target −30% to +100% (100 words → 70–200), warn beyond that, and fail only below −60% or above +200% (owner decision; wider than the LLM module's ±30/±60).
- **New model-facing guides**: `model-prompt-krea2-image.md` (Krea2 new image) and `model-prompt-yue2-song.md` (songs with vocals). They complete the set of six.
- **Deterministic checks** (`checks.ts` / `checks.py`) with `validateSubmittedPrompt` for edited or hand-written prompts: hard checks (edit roles, video input references, instrumental and song structure) and warnings (counts, Markdown, filler, out-of-task wording, `avoidTerms`).
- **Runners refactored**: the `*.example.py` runners are thin wrappers over `templates/app-py/comfyui_app` with the same job fields and graphs (golden-checked in `tests/`). `comfyui_api.example.py` and `clearframe.example.py` re-export the old names. `task_guard.example.py`, workflows and `task-routing.json` are unchanged.
- **`clearframe.example.ts` is deprecated**, kept unchanged for one major version: use `background.ts` (`removeGreenScreen`) from the app module.
- **Sync script** `scripts/sync-templates.mjs` (skill-internal): copies the workflows and guides into the templates and rewrites the manifests; `--check` fails when a copy is out of date. Run before every release.
- **`SKILL.md` 6.0**: new "App module" section with the decision table, the extended table of model-facing guides, the updated shared components.
- **Agent guides**: each `00-write-*.md` has one added line pointing applications to the app module. `09` and `11` mention `background.ts` next to the ClearFrame file.

## Migrating

Agents operating ComfyUI directly: replace the skill folder; the runners behave as before (errors are now `ComfyError` instead of bare `urllib` errors; LTX frame counts round half up). Applications that built their own ComfyUI client or prompt tasks move later, each through its own change request: see `templates/app-ts/README.md` → Migrating an existing app (steps, old-code mapping, Kimchi Romance Ramen notes) and `templates/app-py/README.md` → Migration notes. A TypeScript app on LLM module 2.7.0 or older copies LLM module 2.8.0 first.
