# Design — llm-module skill v2.9.0 (shared LLM module v2.9.0)

**Status:** Implemented in llm-module 2.9.0 / development-workflow 3.28 / development-workflow-local 2.19 / comfyui 6.1 / napkin-promotion 1.6 (2026-12-08). Implementation notes, deviations and verification results in section 14.
**Applies to:**
- new skill `llm-module/` (v2.9.0; skill and module share one version);
- `development-workflow/` (becomes v3.28) and `development-workflow-local/` (becomes v2.19): the module copy is removed and the rules are reduced to workflow rules;
- `comfyui/` (becomes v6.1): documentation only, the app modules are unchanged;
- `napkin-promotion` (becomes v1.6): the `AGENTS.md` and start-prompt templates;
- the root `README.md`.

**Origin:** an external review (2026-12-08) named duplicated files as a weak point. The biggest unguarded duplicate is the shared LLM module: 62 files in `development-workflow/…/templates/local-llm/` and the same 62 in `development-workflow-local/…/templates/local-llm/`. The two copies differ only in three header comments today. Nothing checks that they stay equal, so a fix can land in one workflow and not the other. The comfyui app module already depends on this module ("LLM module ≥ 2.8.0") without either workflow owning that contract.

---

## 1. Decisions already made (owner, 2026-12-08)

1. The shared LLM module moves into its **own skill**, which becomes the single source for both workflows and for comfyui.
2. **Name:** `llm-module`.
3. **Version:** 2.9.0. The skill version follows the module version, so there is one version line (owner, revised the same day from 1.0).
4. **Template folder:** `templates/app-ts/`, matching comfyui.
5. **Projects on 2.8.0:** the audit keeps verifying them with frozen 2.8.0 manifests (section 8).
6. **Version bumps:** development-workflow 3.28, development-workflow-local 2.19, comfyui 6.1, napkin-promotion 1.6.

## 2. Problems this design must solve (requirements)

| ID | Problem | Requirement |
|---|---|---|
| R1 | Two copies of the module, no sync check | Exactly one copy in the repository. |
| R2 | Two copies of the LLM rules (`references/llm.md`, differing in 2 lines) | One copy of the rules. The workflows keep only what is workflow-specific. |
| R3 | The audit compares a project's module against the template next to the audit script | The audit works without the module template next to it. |
| R4 | Projects already on module 2.8.0 (both header variants) | They keep passing the audit with no recopy. |
| R5 | The module is usable only through a workflow | An app that does not use either workflow can adopt it from the skill alone. |
| R6 | Skill text must stay tool-neutral (`CLAUDE.md`) | No tool-specific copy or lookup steps in `SKILL.md` or the references. |

## 3. Principles

1. **One owner per shared component.** The llm-module skill owns the module, its prompts and examples, its tests, its prompt-check script and the LLM rules. The workflows own *when* a project copies it and *how* the work is planned, reviewed and audited. This is the same split comfyui already uses.
2. **The manifest travels with the copy.** As in comfyui 6.0, the module ships `MANIFEST.json` (path → sha256 for every skill-owned file). The audit checks the project copy against its own manifest and never needs the skill's path (R3).
3. **No behaviour change.** Module 2.9.0 has the same API and behaviour as 2.8.0. Only the header comments, the manifest and the documentation location change. Projects on 2.8.0 don't need to recopy (R4).
4. **Stable rule numbers.** The LLM rules keep their file name (`references/llm.md`) and their numbering (rules 1–11) in the new skill. The many existing references such as "llm.md rule 11" in agents, audit messages and the comfyui module stay correct.
5. **Dependency direction:** workflows → llm-module, and comfyui app-ts → llm-module. llm-module depends on nothing in this repository.

## 4. Layout of the new skill

Flat, like comfyui:

```
llm-module/
  SKILL.md                 when to use it, copy steps, the rules in short, pointers
  VERSION                  2.9.0
  CHANGES.md               starts at 2.9.0; points to the workflows' CHANGES.md for 2.0.0–2.8.0
  README.md                install and use, for people
  references/
    llm.md                 rules 1–11, the shared module, shared tools, tests (moved, section 6)
  templates/
    app-ts/                what a project copies (moved from development-workflow/…/templates/local-llm/)
      README.md            the current module README: copy table, env, API, adding a task, shared tools
      src/lib/llm/         module code + MANIFEST.json (new)
      src/ai/tasks.ts      project starting file (not in the manifest)
      prompts/             _selfcheck-*.md (starting files), _tool-*.md (skill-owned)
      test/                llm-module.test.ts, llm-tools.test.ts, prompt-examples/
      scripts/llm-prompt-check.ts
  scripts/
    build-manifest.mjs     skill-internal: rewrites MANIFEST.json; --check exits 1 when it is stale
```

- **Name:** `llm-module` (decision 2). It fits both local servers and hosted OpenAI-compatible servers that need a key.
- **`templates/app-ts/`** rather than `templates/local-llm/`: it matches comfyui's naming and leaves room for a later `app-py` without another rename.
- **Version** (decision 3): the skill version is the module version, **2.9.0**, continuing the module's history. `VERSION`, `metadata.version`, `LLM_MODULE_VERSION` and `MANIFEST.json` always carry the same number, and `build-manifest.mjs --check` fails when they differ. Compatibility pins such as comfyui's "LLM module ≥ 2.8.0" therefore read the same against the skill or the module.

### 4.1 Module 2.9.0 changes

| File | Change |
|---|---|
| `src/lib/llm/config.ts`, `src/lib/llm/index.ts` | Header comment: `Shared LLM module (llm-module skill). DO NOT EDIT in a project`. `LLM_MODULE_VERSION = '2.9.0'`. |
| `src/ai/tasks.ts` | Neutral self-check comment (the two variants say "when the module is installed" and "at Foundation"): "when the module is installed". |
| `src/lib/llm/MANIFEST.json` | New. `{ "module": "llm-module-app-ts", "version": "2.9.0", "files": { … } }`. Paths are relative to the project root. It lists the skill-owned set the audit checks today: `src/lib/llm/**` (manifest excluded), `scripts/llm-prompt-check.ts`, `test/llm-*.test.ts`, `prompts/_tool-*.md`, `test/prompt-examples/_tool-*/**`. Starting files (`src/ai/tasks.ts`, `_selfcheck-*`) are not listed. |
| `templates/app-ts/README.md` | "apps built with `development-workflow`" becomes "apps"; links point to `references/llm.md` of this skill. No API text changes. |

No other module file changes.

## 5. `SKILL.md` of llm-module (outline)

- **Front matter:** `name: llm-module`, a description ("Shared module for an app's own calls to an OpenAI-compatible model server, such as llama.cpp: one client, tasks with tolerant validation, prompt checks and ready-made tools. Copied unchanged into TypeScript apps. Use when an app calls a language model, or when writing, checking or reviewing an app's prompts.") and `metadata.version: "2.9.0"`.
- **Sections:** what the module guarantees (from today's `llm.md` → *The shared module*); copy once and never edit (pointer to `templates/app-ts/README.md` → What gets copied); all model calls go through it; the rules in one line each, with pointers to `references/llm.md`; how a module change is made (a new skill version, then a fresh copy); compatibility (comfyui app module 6.x needs ≥ 2.8.0).
- Tool-neutral throughout (R6). The copy steps are plain file copies, as in comfyui.

## 6. Splitting `references/llm.md`

Today's file (150 lines, identical in both workflows except 2 lines about *when* the copy happens):

| Today's section | Goes to |
|---|---|
| *The shared module* (lines 5–32) | llm-module `references/llm.md`. The "first milestone / Foundation copies it" lines become "an app copies it before its first model call". |
| *Shared tools* | llm-module |
| *Rules* (1–11) | llm-module, numbering unchanged |
| *Tests* | llm-module |
| *Planning* | stays in both workflows |
| *Review checklist* | stays in both workflows: these are review severities for the workflow's reviewer and auditor. Each item that cites a rule names the llm-module skill's `references/llm.md`. |

Each workflow's `references/llm.md` becomes a short workflow file of about 35 lines:
1. one paragraph: "The app's model calls follow the **llm-module** skill (its `SKILL.md` and `references/llm.md`). Rule numbers below refer to that file.";
2. when the copy happens (development-workflow: the first milestone, or the first leaf that needs a model; development-workflow-local: Foundation);
3. *Planning*;
4. *Review checklist*.

The file name stays `references/llm.md` in the workflows, so the 36 files that cite it keep working. Only citations of a specific rule need the skill named; phase 0 lists them.

## 7. Workflow changes (v3.28 and v2.19; identical rule text in both)

- **Delete** `templates/local-llm/` from both skills (124 files).
- **`SKILL.md`:** the "One shared module" bullet names the llm-module skill as the source. The project-files table row for `src/lib/llm/` reads "Copied from the llm-module skill's `templates/app-ts/`; never edited". A requirement line: "Apps that call a model need the llm-module skill installed next to this one."
- **`references/llm.md`:** reduced as in section 6.
- **`references/comfyui.md`:** the compatibility pin names the llm-module skill.
- **Templates:** `dev_plan.md` (both), `milestone.md` (both), `release_gate.md` and `project-start.md` (-local): "the skill's `templates/local-llm/`" becomes "the llm-module skill's `templates/app-ts/`".
- **Agents** (developer, reviewer, auditor, architect, planner, in both skills): the same path change. The developer's copy step reads the llm-module `templates/app-ts/README.md`.
- **`AGENTS.md` and `AGENTS.local-ai.md`** (development-workflow): the same path change.
- **`scripts/workflow-audit.mjs`** (section 8).
- **`README.md`** of each workflow: the `templates/local-llm/` line is removed, and the llm-module skill becomes an install requirement for apps that call a model.
- **`CHANGES.md`** of each workflow: one entry with the migration note (section 9).

## 8. Audit

Replace today's template comparison (`templateRoot = <skill>/templates/local-llm`) with a manifest check, the same way the comfyui check works:

1. **`src/lib/llm/MANIFEST.json` present:** compare every listed file's sha256 (CRLF normalised, as today) with the project's file. A file that is missing or changed gives `llm-module-edited`, with today's wording. Any file under `src/lib/llm/` that is not listed (except `MANIFEST.json`) is an extra file.
2. **No manifest, module present (a 2.8.0 project):** compare against frozen 2.8.0 manifests that ship with the audit (`scripts/llm-module-legacy.json`, about 70 hashes per header variant, both variants). A match on either variant passes. Otherwise the result is `llm-module-edited` with "(module copied before 2.9.0: compared with 2.8.0)". Earlier versions are not covered. That matches today, where any project not on the latest template already fails the audit.
3. **The other LLM checks** (direct calls, limit settings, hard-coded keys, sampling settings, prompt budget, supplied instructions) are unchanged. They never used the template.
4. **The two audit scripts** stay separate files (they already differ in their example path and one checked rule). The LLM block is identical in both, and phase 3 copies it verbatim.

`llm-module-legacy.json` is generated once from the 2.8.0 copies before they are deleted (phase 1), and never changes afterwards.

## 9. Existing projects and migration

- **Projects on module 2.8.0:** no action. The audit passes them through the legacy manifests (R4). The next change request that touches LLM code may recopy 2.9.0; that is optional.
- **Projects on older modules** (e.g. Kimchi Romance Ramen on 2.7.0): unchanged situation. They already have to recopy, and the comfyui migration CR already plans a recopy.
- **Installation:** wherever the workflows are installed, install `llm-module` next to them (same skills folder). The workflow and root READMEs say so.
- **Agents finding the skill:** the same way the workflows already reach the comfyui skill's app module. The skill is loaded by name, and its folder holds `templates/app-ts/`.

## 10. Owner decisions (2026-12-08)

All open points were decided; they are recorded as decisions 2–6 in section 1. The owner chose `llm-module` over the proposed `local-llm`, and first chose skill version 1.0, then revised it the same day to 2.9.0 so the skill and module share one version. The other three followed the recommendation.

## 11. Implementation plan (separate sessions; one phase per review)

| Phase | Work | Done when |
|---|---|---|
| 0. Verify | Diff the two module copies again and record the result here (expected: three header comments). List every file and line that names `templates/local-llm`, the shared module or an `llm.md` rule (`grep`), as the phase 3–4 checklist. | The diff matches §4.1. The checklist is in section 12. |
| 1. Skill | `git mv` development-workflow's copy to `llm-module/templates/app-ts/`. Apply §4.1. Write `build-manifest.mjs` (+ `--check`, which also checks that `VERSION`, `metadata.version`, `LLM_MODULE_VERSION` and the manifest agree), `SKILL.md`, `README.md`, `VERSION`, `CHANGES.md`. Generate `llm-module-legacy.json` from both 2.8.0 copies before phase 3 deletes them. | `build-manifest.mjs --check` passes. The module tests pass in a scratch consumer app. |
| 2. Rules | Move the §6 sections into `llm-module/references/llm.md`. Write the short workflow `llm.md` for both skills. | No rule text is lost: every rule and checklist item of the old file is in exactly one new place. |
| 3. Workflows | Section 7 in both skills, including the audit (section 8) and the deletion of both `templates/local-llm/` copies. Versions and `CHANGES.md`. | The phase 0 checklist is done for both workflows. Audit tests (phase 5) pass. Both skills carry identical rule text. |
| 4. Others | comfyui 6.1: `SKILL.md`, `templates/app-ts/README.md` and `CHANGES.md` name the llm-module skill (module files unchanged, so `sync-templates.mjs --check` still passes). napkin-promotion 1.6: `templates/agents.md` (copy line and skills list), `templates/start-prompt.md`, `references/02-questions.md`, `04-blueprint.md` and `writing-rules.md` where they name the development-workflow module. Root `README.md`: new skill row, flow diagram, layout row, install note. | `grep -r 'templates/local-llm'` outside `designs/` and `CHANGES.md` finds nothing. |
| 5. Verify | A scratch consumer project (section 12) and an independent review | Section 12 passes. Reviewer APPROVED. |

## 12. Verification

In a throwaway TypeScript app outside the repository, following only the skills' own instructions, as an integrator would:

1. Copy the module from `llm-module/templates/app-ts/` per its README. Run `npx vitest run test/llm-module.test.ts test/llm-tools.test.ts`.
2. Run `npx tsx scripts/llm-prompt-check.ts --all` against a live model server. **Ask the owner which server URL and model id to use** before this step. A server that is down is "not run", not a pass.
3. Copy comfyui `templates/app-ts` on top. Its module and prompt tests pass against module 2.9.0.
4. The audit, both workflow scripts:
   - a clean 2.9.0 copy passes;
   - one edited module file, one deleted file and one extra file under `src/lib/llm/` are each flagged;
   - a 2.8.0 copy with the development-workflow header and one with the development-workflow-local header both pass;
   - a 2.8.0 copy with one edited file is flagged;
   - the audit gives the same results when run from an install where `templates/local-llm/` no longer exists.
5. `build-manifest.mjs --check` and comfyui's `sync-templates.mjs --check` both pass.

## 13. Out of scope

- The other identical files across the two workflows (`references/comfyui.md`, `design.md`, `lan.md`, `testing.md`, and the near-identical `change-requests.md` and `planning.md`). A follow-up design can give them one source with a sync script, once this split has settled.
- comfyui's internal copies (workflow JSON and fixtures). `sync-templates.mjs --check` already guards them.
- A Python LLM module.
- Any API or behaviour change to the module.

## 14. Implementation notes (2026-12-08)

All phases ran in one session, at the owner's request ("execute the design fully, commit at the end").

### 14.1 Phase 0 results

- **Diff of the two module copies:** exactly as §4.1. The header comments of `config.ts` and `index.ts` and the self-check comment in `src/ai/tasks.ts` differ. The module `README.md` also differed in four lines (workflow name and when the copy happens); phase 1 rewrote those lines anyway. Both copies had the same 62 files.
- **Reference checklist (phases 3–4):** files naming `templates/local-llm`, the shared module or an `llm.md` rule, outside `designs/` and `CHANGES.md`:
  - development-workflow: `SKILL.md`, `README.md`, `AGENTS.md`, `AGENTS.local-ai.md`; agents `architect`, `auditor`, `developer`, `planner`, `reviewer`; references `comfyui`, `design`, `llm`, `planning`, `testing`; templates `dev_plan`, `milestone`; `scripts/workflow-audit.mjs`;
  - development-workflow-local: the same, plus `references/project-start.md` and `templates/release_gate.md`;
  - comfyui: `SKILL.md`, `templates/app-ts/README.md` (module files such as `prompt-tasks.ts`, `checks.ts` and `checks.py` cite `llm.md` rules in comments; they stay unchanged, because the rule numbers are unchanged);
  - napkin-promotion: `templates/agents.md`, `templates/start-prompt.md`, `references/02-questions.md`, `04-blueprint.md`, `writing-rules.md`.

### 14.2 Deviations

1. **comfyui 6.1 and the module version.** `sync-templates.mjs` derived the module version (manifests, `SOURCE.md`) from `VERSION`, so a skill bump to 6.1 would have changed module files. The script now reads `COMFY_MODULE_VERSION` (which must match in app-ts and app-py). The skill is 6.1; the modules stay 6.0.0 and byte-identical, and `--check` passes.
2. **Rules 9–11** name the output folder `.tmp/<run>/` and "whoever changed the task" instead of `.tmp/<leaf>/` and "the developer", so the llm-module rules read the same without a workflow. The workflow `llm.md` maps `<run>` to the leaf id and keeps the milestone-verification step.
3. **Module README:** a copy script block was added (as in comfyui), plus a separate update block that recopies only the skill-owned files.
4. **Audit hardening (from the review):** a missing or unreadable `scripts/llm-module-legacy.json` (for a pre-2.9.0 copy), or an unreadable `MANIFEST.json`, now gives `llm-module-edited` instead of passing silently.
5. **Agent and template wording:** every citation of a specific rule names the llm-module skill ("the llm-module skill's `references/llm.md` rule 11"), not only the workflow `llm.md`.

### 14.3 Verification (§12)

- **Scratch consumer app** (TypeScript, Node 26, AI SDK 7, zod 4), module copied only by the README's copy block:
  - `vitest` module and tool tests: 108/108 passed;
  - strict `tsc`: clean.
- **comfyui app-ts on top:** 307/307 tests passed and strict `tsc` was clean. The first run had 2 failures only because `sharp` was not installed, which comfyui's README requires for greenscreen.
- **Audit:** both workflow scripts were run from install copies with no module template, 12 scenarios each, 24/24 as expected:
  - pass: clean 2.9.0; CRLF line ends; 2.8.0 copies with either header;
  - flagged: edited, deleted and extra files; unreadable manifest; edited 2.8.0 copies; a 2.8.0 copy with an extra file; a 2.8.0 copy with the legacy hashes missing.
- **Scripts:** `build-manifest.mjs --check` and `sync-templates.mjs --check` pass, and comfyui's golden tests pass. `build-manifest.mjs --check` fails as intended on a stale manifest and on version drift.
- **Live prompt check:** `llm-prompt-check.ts --all` in a scratch consumer app against a llama.cpp server (gemma4-vain-26b, 65536 context per request) on 2026-12-08: 9 tasks (2 selfcheck tasks and the 7 shared tools), 24 examples: 22 first try, 2 after one repair (`_tool-ask-questions` unparsable JSON, `_tool-follow-ups` wrong type), 0 failed. Content review per rule 10: all samples grounded, consistent and fit for use; `_tool-compact` keeps every figure of a long numeric log instead of condensing it (faithful, but long). The prompts are unchanged from 2.8.0, so this confirms the copy and the version changes only.
- **Independent review:** CHANGES REQUESTED, with 2 MAJOR and 9 MINOR findings:
  - MAJOR: the comfyui compatibility pin in the workflows did not name the llm-module skill; `references/design.md` pointed to a "Shared tools" section that has moved;
  - MINOR: silent audit fallbacks, an unset metric, a version comment, three module-README points, duplicated lines, a stale napkin README note, and phase 0 not recorded here.

  All were fixed, and the audit scenarios were rerun after the fixes.
