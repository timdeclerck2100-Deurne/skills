# development-workflow-local (v3.30)

Development workflow for local AI models with a 120k-token context, based on `development-workflow` v3.9. For new projects started from Napkin Promotion's files (`start-prompt.md`, MVP spec, extension specs, `AGENTS.md`).

What's different from `development-workflow`:

- **Step-by-step project start:** `dev_plan.md`, Foundation, each MVP milestone, the MVP release gate, each extension milestone and `current_task.md` are created one file per session, each through planner → documenter → reviewer, back to the planner until approved, then the documenter marks the step approved.
- **Only small leaves** (S): one slice, 2–4 criteria, at most about 5 source files; at most about 12 implementation leaves per milestone, so the MVP or an extension may span several milestones.
- **Full hand-offs:** the orchestrator passes each sub-agent's complete output to the next, word for word, never a summary.
- **An MVP release gate** milestone between the MVP and the extensions.
- **The flow is written out in the agent files:** the orchestrator's file holds the whole step-by-step flow; each sub-agent's file holds its own steps. `AGENTS.md` stays project-only.
- **Model lines:** orchestrator `llama-orch/orch-Qwen3.6-35b-a3b`; every sub-agent `llama-cpp-main/Qwen3.8-27B`.
- **A researcher for all fact finding:** the orchestrator reads only its routing files and sends every research question to the researcher, which writes a sourced research package to `.tmp/research/` (its only write permission) and returns a short answer.
- **One shared LLM module** (from the `llm-module` skill: central timeout and repair settings, pluggable admission, supplied instructions such as ComfyUI prompt guides, AI SDK v7, optional API key, no automatic retries, OpenCode's output limits and thinking budget, Open WebUI-style JSON parsing with schema-guided tolerance for small JSON slips, one request at a time) for the apps' own model calls, copied in Foundation from the `llm-module` skill and never edited in a project, with tolerant output validation (accepted ±30%, warning ±60%).

## Install

- Skill: copy this folder to `<project>/.opencode/skills/development-workflow-local/` (or `~/.config/opencode/skills/development-workflow-local/`). It has its own name, so it sits next to `development-workflow` in a shared skills folder.
- LLM module: apps that call a language model also need the `llm-module` skill in the same skills folder.
- Agents: copy the bundle's `agents/*.md` to `<project>/.opencode/agents/`. **Per project only:** they use the same names as the `development-workflow` agents, so don't put both sets in `~/.config/opencode/agents/`.
- Put Napkin Promotion's `AGENTS.md`, `start-prompt.md` and specs in the project root. In `AGENTS.md`, the first paragraph should name `development-workflow-local` instead of `development-workflow`. No flow needs to be merged into `AGENTS.md`.
- Start: open OpenCode with the orchestrator and give it the start prompt. Each session ends after one approved file; start a new session ("continue") for the next.

## Vision

All agents are told to look at images, so every model they run on must accept them. In OpenCode that is a setting of the **model**, not of the agent file. For a model you define yourself in `opencode.json`, OpenCode assumes text only and replaces every image with "this model does not support image input" until you declare it. Add these keys to your existing model entries:

```json
{
  "provider": {
    "llama-cpp-main": {
      "models": {
        "Qwen3.8-27B": {
          "attachment": true,
          "modalities": { "input": ["text", "image"], "output": ["text"] }
        }
      }
    },
    "llama-orch": {
      "models": {
        "orch-Qwen3.6-35b-a3b": {
          "attachment": true,
          "modalities": { "input": ["text", "image"], "output": ["text"] }
        }
      }
    }
  }
}
```

A llama.cpp server also needs the model's vision projector (`--mmproj <file>`). To check: ask an agent to open a PNG in the project and describe it.

## Files

- `SKILL.md`: the rules and the overview
- `references/project-start.md`: each project-start step's content and review checklist
- `references/planning.md`: small leaves, designing to the risk level, testing strategy, leaf splits
- `references/design.md`: design sources (design document, visual reference): the design contract, screen map, measures, baselines, comparison and review
- `references/llm.md`: how this workflow uses the llm-module skill (Foundation copies the module, checks per milestone, planning, review checklist); the module and the LLM rules are in the llm-module skill
- `references/comfyui.md`: apps that use ComfyUI: the comfyui skill's app module copied unchanged, prompt tasks, prompt-ID persistence, review checklist
- `references/testing.md`, `lan.md`, `change-requests.md`: as in v3.9 (change requests produce only S leaves); testing uses the module's HTTP stub and prompt-check script
- `scripts/workflow-audit.mjs`: milestone audit; also flags non-S leaves, milestones over about 12 leaves, agent files without a `model:` line, and (v2.0) edits to the shared LLM module (against its `MANIFEST.json`, or the frozen 2.8.0 hashes in `scripts/llm-module-legacy.json` for older copies), model calls outside it, and AI tasks without a prompt template or example set
- `templates/`: `project_start.md`, `dev_plan.md`, `milestone.md`, `release_gate.md`, `current_task.md`, `history.md`, `change_request.md`, `design_contract.md`, `research_package.md`
