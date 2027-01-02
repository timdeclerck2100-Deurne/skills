# Skills

Agent skills for planning and building apps with AI coding agents, including agents that run on local models. Every skill is a folder with a `SKILL.md` that follows the Agent Skills layout. They work in **OpenCode** and **Claude Code**, and in other tools that read that layout.

| Skill | Version | What it does |
|---|---|---|
| [napkin-sparring](napkin-sparring/) | 1.0 | Sparring partner for a raw app idea. Challenges assumptions, asks sharp questions and, when you ask, writes a condensed *napkin* of the refined idea. |
| [napkin-promotion](napkin-promotion-skill/) | 1.8 | Turns a napkin into a ready-to-build planning package: `AGENTS.md`, a start prompt, an MVP spec and one spec per extension. Has an extend mode that adds one extension spec to an existing set, and an update mode for existing specs. |
| [development-workflow](development-workflow/) | 3.32 | Milestone-driven development with `dev_plan.md`, milestone files, `current_task.md` and history files, sub-agent steps scaled to the size of the work, a simplicity-first review and fast, focused testing. |
| [development-workflow-local](development-workflow-local/) | 3.32 | Variant of development-workflow (based on 3.9) for local models with a 120k-token context: a step-by-step project start, small leaves only and full (never summarised) hand-offs between sub-agents. |
| [llm-module](llm-module/) | 2.9.2 | The shared LLM module that apps copy unchanged for their own calls to an OpenAI-compatible model server such as llama.cpp, plus the rules for AI tasks and prompts and ready-made tools (questions card, titles, compaction, routing, …). |
| [comfyui](comfyui/) | 6.1 | Images, image edits (one to three input images), LTX-2.3 image-to-video and YuE2 music through a local ComfyUI server. Includes an app module (TypeScript and Python) for apps that call ComfyUI themselves. |

## How they fit together

```
idea ──► napkin-sparring ──► napkin ──► napkin-promotion ──► AGENTS.md + start prompt + specs
                                                                       │
                                     development-workflow (cloud or large-context models)
                                     development-workflow-local (local 120k-context models)
                                                                       │
                                     llm-module (the app's own model calls)
                                     comfyui (media generation, app module)
```

1. **Spar** about the idea with `napkin-sparring` until it holds up. Then say *"let's write a napkin on what we have learned"*. The napkin is saved as `<slug>-napkin.md`.
2. **Promote** the napkin with `napkin-promotion`. You go through five steps (Idea, Questions, Name & Pitch, Type/Stack/Scope, Documents) and get the planning package. Until the project starts, asking for an addition or change updates the specs.
3. **Build** with `development-workflow` or `development-workflow-local`. Put the package in the project root and give the orchestrator agent the start prompt.
4. **Call a model from the app** through `llm-module`: the app copies its module once and writes only its own tasks and prompts. Both development workflows say when the copy happens and audit it.
5. **Generate media** with `comfyui`, either directly or inside the app through its app module. Both development workflows explain how a project adopts the module (`references/comfyui.md`).

Each skill also works on its own.

## Repository layout

| Path | Contents |
|---|---|
| `napkin-sparring/napkin-sparring/` | The skill: `SKILL.md`, `references/` (sparring playbook, napkin format) |
| `napkin-sparring/tokenraccoon-napkin-sparring-system-prompt.md` | The same sparring approach as a standalone system prompt for a chat client |
| `napkin-promotion-skill/napkin-promotion/` | The skill: `SKILL.md`, one reference file per step, `templates/`, and the `scripts/napkin.mjs` helper CLI |
| `development-workflow/development-workflow/` | The skill: `SKILL.md`, `references/`, `templates/`, `scripts/workflow-audit.mjs` |
| `development-workflow/agents/` | Agent definitions (orchestrator, planner, architect, developer, reviewer, auditor, …) |
| `templates/project_agents.md` in both development workflows, `development-workflow/AGENTS.local-ai.md` | Project `AGENTS.md` templates |
| `development-workflow-local/development-workflow-local/` | The skill, laid out like development-workflow, plus extra templates for the project start and release gate |
| `development-workflow-local/agents/` | Agent definitions, which include a researcher and pin the models in `model:` lines |
| `llm-module/` | The skill: `SKILL.md`, `references/llm.md` (rules for AI tasks and prompts), `templates/app-ts/` (the module projects copy, with its `MANIFEST.json`), `scripts/build-manifest.mjs` |
| `comfyui/` | The skill: `SKILL.md`, numbered procedure files, prompt guides for each model, ComfyUI workflow JSON files, Python examples |
| `comfyui/templates/app-ts/`, `app-py/` | The app module that projects copy unchanged |
| `comfyui/tests/` | Golden tests for the Python examples |

Each bundle has a `CHANGES.md` with its version history and migration notes. Most bundles also have a `README.md` with details.

## Install

Copy the **inner** skill folder, the one that holds `SKILL.md`, into a skills folder. The folder name must match the skill's `name:`.

| Tool | All projects | One project |
|---|---|---|
| OpenCode | `~/.config/opencode/skills/<name>/` | `<project>/.opencode/skills/<name>/` |
| Claude Code | `~/.claude/skills/<name>/` | `<project>/.claude/skills/<name>/` |

Some skills need more than that copy:

- **development-workflow**: copy `development-workflow/agents/*.md` to `~/.config/opencode/agents/` or `<project>/.opencode/agents/`. Copy `development-workflow/development-workflow/templates/project_agents.md` to the project root as `AGENTS.md` and fill it in, or leave it out: the agents then create it from the plan, specs and code. For local models, copy `AGENTS.local-ai.md` there as `AGENTS.md` instead.
- **development-workflow-local**: copy `development-workflow-local/agents/*.md` to `<project>/.opencode/agents/` **only**. These agents use the same names as the development-workflow agents, so the two sets must not share a folder.
- **llm-module**: install it next to the development workflows when an app calls a language model. The module needs Node.js 22 or newer and the Vercel AI SDK v7.
- **napkin-promotion**: needs Node 18 or newer. Projects are stored in `~/napkin-projects/`. Set `NAPKIN_HOME` to use another folder.
- **comfyui**: needs Python 3, network access to a ComfyUI server, and the models and custom nodes that its workflows use, installed in ComfyUI; [comfyui/comfyui-requirements.txt](comfyui/comfyui-requirements.txt) lists them per workflow. The app module needs Node.js 22 or newer (TypeScript) or Python 3 (Python). For OpenCode, see [comfyui/INSTALL-OPENCODE.md](comfyui/INSTALL-OPENCODE.md).

The README inside each bundle gives the full install and usage steps.

## Usage examples

- Claude Code: `/napkin-sparring I want something that reminds me to water my balcony herbs`
- Claude Code: `/napkin-promotion ./balcony-herbs-napkin.md`
- OpenCode: `Use the napkin-promotion skill: <your idea>`
- OpenCode with the orchestrator agent: paste the generated `start-prompt.md` to start a project. Later, ask it for bug fixes or change requests.

## License

[Apache License 2.0](LICENSE). The models that the comfyui workflows load (Flux 2 Klein, Krea2, LTX-2.3, YuE2 and the LoRAs) have their own licences, which this licence does not change.
