# Napkin Promotion — changes

## 1.8: update existing specs

### Why

Asking in a new session to "update the specifications with …" led to a change request instead of changed specs. The generated `AGENTS.md` sent every request to the development workflow and said that agents never edit the specs, and this skill had no mode for changing specs in a repository.

### What changed

- **`templates/agents.md`:** a new *Specification phase* section. While it's there, requests for additions or changes update the specs and the development workflow isn't loaded. The workflow removes the section when the project starts. Agents may edit the specs when the user asks for a spec change.
- **`templates/start-prompt.md`:** starting the project begins with removing that section.
- **Update mode** (`references/07-update.md`): propose the changes per file, including knock-on changes in other specs, write them after approval, then check that nothing else changed.
- **`scripts/napkin.mjs`:** `scan-specs` and `verify-specs` take `--changed a.md,b.md`. Existing calls work as before.
- **Skill description:** names updating existing specifications, so agents find the skill without the user naming it.

### Migrating

Replace the `napkin-promotion` folder. Needs development-workflow or development-workflow-local 3.32 or newer.

For a project that hasn't been started yet, copy the *Specification phase* section from `templates/agents.md` into its `AGENTS.md`, directly after the opening paragraph. In any existing `AGENTS.md` you can replace "User-owned; agents read them but never edit them:" with:

> User-owned; agents edit them only when the user asks for a spec change:

## 1.7: agents may fill in the Foundation placeholders

### Why

A generated `AGENTS.md` leaves values such as the test instance command as "filled in during Foundation" for the agents. The same file said "Only the user edits this file", so no agent was allowed to fill them in.

### What changed

- **`templates/agents.md`:** the opening paragraph lets the documenter replace such a placeholder with a value the developer has run. Placeholders marked "filled in by the user" stay with the user.

### Migrating

Replace the `napkin-promotion` folder. In the `AGENTS.md` of an existing project, replace "Only the user edits this file." with:

> Only the user edits this file, with one exception: the documenter replaces a `<set when known: …>` or "filled in during Foundation" placeholder with a value the developer has run.

Needs development-workflow or development-workflow-local 3.31 or newer.

## 1.6: the shared LLM module is its own skill

### Why

The shared LLM module moved out of the development workflows into the **llm-module** skill (2.9.0). Generated packages pointed to the old `templates/local-llm/` folder.

### What changed

- **`templates/agents.md`:** the AI section says to follow the llm-module skill plus the workflow's `references/llm.md`, and to copy the module from the llm-module skill's `templates/app-ts/`. The project skills list adds `llm-module` for apps that use AI.
- **`templates/start-prompt.md`:** Foundation copies the module from the llm-module skill.
- **`references/02-questions.md`, `04-blueprint.md`, `writing-rules.md`:** "the development-workflow's shared LLM module" is now "the llm-module skill's shared LLM module".

## Extend mode: one new extension spec for an existing plan

### Why

Adding an extension to an app that already has specs meant running the whole five-step flow. That flow creates a new project and a full package, and it doesn't read the existing specs.

### What changed

- **New `references/06-extend.md`:** `/napkin-promotion extend <spec-folder>`.
  - Reads the MVP spec, the existing extension specs and `AGENTS.md`, read-only.
  - Asks 2–5 questions about the new extension only.
  - Proposes the extension and checks it against the existing specs: no overlaps, deferred items flagged, consistent terms.
  - After the user confirms, writes exactly one file, `NN-extension-<slug>.md`, from the existing extension template.
  - Creates no Napkin project, drafts or backups. Never edits, renames or deletes an existing file.
  - The `AGENTS.md` and `start-prompt.md` lines are shown in the chat only, for the user to add.
- **Helper:** two read-only commands.
  - `scan-specs <dir> [--title "<Title>"]` finds the MVP and extension specs, the app name, the next file and extension numbers and the target file name (never an existing one), and prints a fingerprint of the folder.
  - `verify-specs <dir> <fingerprint> --new <file>` confirms that only the new file was added and nothing else in the folder changed.
- **`SKILL.md`:** extend mode in the description, the flow section, the helper table and session start.
- **README:** how to start extend mode.

### Migrating

Replace the `napkin-promotion` folder. Nothing else is needed.

## Planning packages for development-workflow v3.11 and the shared LLM module

### Why

The development-workflow now gives every app one shared module for its local-AI calls (v3.10–v3.11). That module:

- follows OpenCode's output limits and thinking budget;
- reads JSON the Open WebUI way;
- leaves sampling to llama.cpp;
- validates counts with tolerance bands.

Napkin still generated packages for workflow v3.8, with a Foundation that built its own model gateway and no LLM section in `AGENTS.md`.

### What changed

- **Workflow version:** the default is now `3.11`. Projects home settings that already hold a version keep it: run `napkin workflow-version 3.11` once.
- **`templates/agents.md`:**
  - new `## LLM integration` section (after *Network target*, as in the workflow's own `AGENTS.md`), filled in for AI apps with the shared module, its files, the prompt-check command and placeholders for the model server and model; for apps without AI it says "Not used";
  - *Project skills*: ai-sdk is the reference for the SDK the module is built on, and app code calls the model only through `src/lib/llm/`;
  - *Environment*: llama-server build b9982+ with `--jinja`;
  - *Testing*: the module's model stubs.

  `napkin check-doc` now requires the new heading.
- **`templates/start-prompt.md`:** Foundation copies the shared LLM module and passes its module test and self-check, instead of building a server-side gateway.
- **`references/writing-rules.md`:**
  - sentence, word and item counts are targets: ±30% accepted, ±60% with a warning, exact item counts only when really needed;
  - specs never set model settings, max output tokens or thinking budgets;
  - a failed AI step is *failed* with **Retry**.
- **`references/04-blueprint.md`, `02-questions.md`:**
  - the AI stack line names the shared module;
  - never ask about model settings.
- **README:** settings example uses `3.11`.

### Migrating

Replace the `napkin-promotion` folder and run `napkin workflow-version 3.11` once. Packages generated earlier: regenerate `AGENTS.md` and `start-prompt.md` (or mark them current and edit by hand).
