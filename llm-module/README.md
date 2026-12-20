# llm-module (v2.10.0)

The shared LLM module as a skill of its own. Apps copy it unchanged and get one tested way to call their language model: a local llama.cpp server or any other OpenAI-compatible server. It covers streaming, central output limits, reasoning kept out of the answer, schemas with tolerant validation, at most one repair, one request at a time per server, cancelling, content-free errors, prompt checks against the live model, and ready-made tools.

`development-workflow`, `development-workflow-local` and the comfyui app module all build on it.

## Install

Copy this folder to a skills folder as `llm-module/`, next to the other skills:

- OpenCode: `~/.config/opencode/skills/llm-module/` or `<project>/.opencode/skills/llm-module/`
- Claude Code: `~/.claude/skills/llm-module/` or `<project>/.claude/skills/llm-module/`

Projects that follow `development-workflow` or `development-workflow-local` need it as soon as the app calls a model.

## Files

- `SKILL.md`: what the module guarantees, the core rules, compatibility
- `references/llm.md`: the module's guarantees in detail, the shared tools, rules 1–11 for AI tasks and prompts, tests
- `templates/app-ts/`: what a project copies. Its `README.md` has the copy steps, configuration, how to add a task, the shared tools and the API
- `scripts/build-manifest.mjs`: for skill maintainers. It rewrites `templates/app-ts/src/lib/llm/MANIFEST.json`, and `--check` fails when the manifest is stale or the version numbers disagree
- `CHANGES.md`: what changed per version and how to migrate
