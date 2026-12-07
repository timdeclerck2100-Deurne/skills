# development-workflow (v3.27)

OpenCode skill for milestone-driven development: `dev_plan.md`, `milestones/M*.md`, a lean `current_task.md`, append-only `history/M*.md`, one leaf per session by default, size-scaled sub-agent steps, a proportionate simplicity-first review, fast focused testing and a fixed milestone verification checklist.

## Install

- All projects: copy this folder to `~/.config/opencode/skills/development-workflow/`
- One project: `<project>/.opencode/skills/development-workflow/`
- Copy the bundle's `agents/*.md` to `~/.config/opencode/agents/` or `<project>/.opencode/agents/`
- Copy `AGENTS.md` to the project root and fill in the risk level, commands and rules.
- **Local models:** copy `AGENTS.local-ai.md` to the project root as `AGENTS.md` instead. It has the same project sections plus the whole sub-agent flow written out step by step, because some local models follow the flow better from `AGENTS.md` than from the skill alone. Fill it in the same way.

## Files

- `SKILL.md` — the whole process
- `references/planning.md` — planning and leaf sizing
- `references/testing.md` — test levels, speed, flaky handling, real-app checks
- `references/lan.md` — plain-HTTP LAN serving, secure-context APIs, lint rule and LAN test
- `references/llm.md` — the app's own language-model calls: the shared module, short prompts, code-side and tolerant validation, prompt checks, content review
- `references/comfyui.md` — apps that use ComfyUI: the comfyui skill's app module copied unchanged, prompt tasks, prompt-ID persistence, review checklist
- `templates/local-llm/` — the shared LLM module every app copies (see its README)
- `scripts/workflow-audit.mjs` — read-only milestone audit used by the auditor agent (`node <skill-dir>/scripts/workflow-audit.mjs <milestone-id>` from the project root); also flags edits to the shared LLM module, model calls outside it, and AI tasks without a prompt template or examples
- `references/change-requests.md` — bugs and change requests
- `references/design.md` — design sources (design document, visual reference): the design contract, screen map, measures, baselines, comparison and review
- `templates/design_contract.md` — the design contract skeleton
- `templates/` — starting files for a project

See `CHANGES.md` in the bundle root for what changed from v2, v3, v3.5 and later versions (latest: v3.27), and how to migrate.
