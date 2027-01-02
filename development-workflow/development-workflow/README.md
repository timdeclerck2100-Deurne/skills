# development-workflow (v3.32)

OpenCode skill for milestone-driven development: `dev_plan.md`, `milestones/M*.md`, a lean `current_task.md`, append-only `history/M*.md`, one leaf per session by default, size-scaled sub-agent steps, a proportionate simplicity-first review, fast focused testing and a fixed milestone verification checklist.

## Install

- All projects: copy this folder to `~/.config/opencode/skills/development-workflow/`
- One project: `<project>/.opencode/skills/development-workflow/`
- **Apps that call a language model:** also install the `llm-module` skill in the same skills folder. It holds the shared LLM module that projects copy.
- Copy the bundle's `agents/*.md` to `~/.config/opencode/agents/` or `<project>/.opencode/agents/`
- Copy `templates/project_agents.md` to the project root as `AGENTS.md` and fill in the risk level, commands and rules. Without the file, the agents create it after the plan files exist (`references/agents-md.md`).
- **Local models:** copy `AGENTS.local-ai.md` to the project root as `AGENTS.md` instead. It has the same project sections plus the whole sub-agent flow written out step by step, because some local models follow the flow better from `AGENTS.md` than from the skill alone. Fill it in the same way.

## Files

- `SKILL.md` — the whole process
- `references/planning.md` — planning and leaf sizing
- `references/testing.md` — test levels, speed, flaky handling, real-app checks
- `references/lan.md` — plain-HTTP LAN serving, secure-context APIs, lint rule and LAN test
- `references/llm.md` — how this workflow uses the llm-module skill: when the module is copied, where the checks run, planning and the review checklist. The module and the LLM rules themselves are in the llm-module skill.
- `references/comfyui.md` — apps that use ComfyUI: the comfyui skill's app module copied unchanged, prompt tasks, prompt-ID persistence, review checklist
- `scripts/workflow-audit.mjs` — read-only milestone audit used by the auditor agent (`node <skill-dir>/scripts/workflow-audit.mjs <milestone-id>` from the project root); also flags edits to the shared LLM module (against its `MANIFEST.json`, or the frozen 2.8.0 hashes in `scripts/llm-module-legacy.json` for older copies), model calls outside it, and AI tasks without a prompt template or examples
- `references/change-requests.md` — bugs and change requests
- `references/spec-updates.md` — changing the specs on the user's request, and ending the specification phase
- `references/design.md` — design sources (design document, visual reference): the design contract, screen map, measures, baselines, comparison and review
- `references/agents-md.md` — creating a missing `AGENTS.md` from the plan, specs and code
- `templates/project_agents.md` — the project's `AGENTS.md`
- `templates/design_contract.md` — the design contract skeleton
- `templates/` — starting files for a project

See `CHANGES.md` in the bundle root for what changed from v2, v3, v3.5 and later versions (latest: v3.32), and how to migrate.
