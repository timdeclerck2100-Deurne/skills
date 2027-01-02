# AGENTS.md

This project uses the `development-workflow-local` skill (v3.32). Load it before planning, implementing, fixing, refactoring or handling a change request. A request to change the specs changes the specs (the skill's `references/spec-updates.md`), not the app. The skill holds the process; this file holds only rules specific to this project, and wins when the two disagree. Only the user edits this file, with one exception: the documenter replaces a `<set when known: …>` placeholder with a value the developer has run.

## Risk level

Single user, trusted local network. A crash, restart or backend outage may fail a running job; the user retries it. Never lose data the user saved or that completed. Duplicate backend work after a crash is acceptable. No cross-process coordination, exactly-once delivery, leases, fencing or recovery protocols unless the spec explicitly requires them.

<Adjust only if this project really needs stronger guarantees, and name them exactly.>

## Network target

<Only if the project is an app used over a network.> Plain HTTP on a trusted LAN: the app works from any device on the network at `http://<LAN-IP>:<port>`, in dev and built mode, with no configuration step. No HTTPS requirement, no loopback-only defaults, no secure-context-only browser APIs without the project's `lan-safe` helper. Follow the skill's `references/lan.md`; its lint rule and LAN integration test are part of the project.

## LLM integration

<Only if the app calls a language model.> Follow the llm-module skill and this skill's `references/llm.md`. All model calls go through the shared module `src/lib/llm/`, copied unchanged from the llm-module skill's `templates/app-ts/` and never edited here. The module's shared tools (`askQuestions`, `compactConversation`, `routeIntent`, …) are used where they fit, never rebuilt as project tasks; titles and follow-up suggestions only when the spec asks, `rememberFacts` only with spec approval. AI tasks and their settings: `src/ai/tasks.ts`; prompt templates: `prompts/<task>.md`; supplied instructions (only if a skill library such as ComfyUI provides prompt guides for the app's model calls): `prompts/supplied/<library>/`, verbatim, listed in its `SOURCE.md`; example inputs for prompt checks: `test/prompt-examples/<task>/`; prompt checks: `npx tsx scripts/llm-prompt-check.ts <tasks> --out .tmp/M<n>.V`, content-review samples in `.tmp/M<n>.V/samples/`. Model server: <URL>, model: <id>, API key: <only if the server requires one: `LLM_API_KEY` / the app's settings — else "none">, set in <.env / the app's settings>; no model-specific code. Max output tokens, the thinking budget, the timeout and the repair policy are set only centrally in the module (`LLM_*` settings / `configureLlm`), never per task. Thinking is always on; sampling (temperature, top_p, top_k, min_p) is set on llama-server, never in the app. Sentence, word and item counts are targets: within ±30% accepted, within ±60% accepted with a warning, beyond that invalid.

## ComfyUI integration

<Only if the app uses ComfyUI.> Follow the skill's `references/comfyui.md`. All ComfyUI calls go through the comfyui skill's app module, copied unchanged and never edited here. Retry attempts per job: <N, from the risk level; 1 = none>. Background policy: <none | greenscreen>.

## Design sources

<Fill in when the project has a design document and/or visual reference; otherwise "None". When either exists, the application follows it (the skill's `references/design.md`).>

- Design document: <path, e.g. `design.md` | none>
- Visual reference: <path, e.g. `design-reference/` (index file, previews) | none>
- Comparison tolerance: <default: ±2px fixed sizes, ±10% fluid widths and proportions | project values>
- Comparison dataset: <none | created through the app's own flows in the leaf the plan names; kept at <path, e.g. `.tmp/design-dataset/`> across milestones>
- Live services for the comparison dataset: <not allowed | allowed once to create the dataset with <services>>

## Project sources

<Only if the project has specs.> User-owned; agents edit them only when the user asks for a spec change:

- `<spec file>` — <what it covers>

## Project skills

<Only if the project uses skills besides this workflow.>

- `<skill>` — <the work it is loaded for>

## Environment

- Stack: <one line per layer>
- Live services: <name, what it's for and the setting that holds its address; never a key or password | none>

## Execution scope

- One executable leaf per session, then stop. Only the user can widen that (replace the leaf, or name several leaves, a milestone or the whole plan for this session).
- Only the orchestrator invokes sub-agents, one at a time. The orchestrator never edits files or runs commands; it only delegates. The documenter writes `current_task.md`, history and plan files.
- No git commit, tag, push, release or deploy without explicit user approval for that action.
- Ask the user questions with the questions tool: one decision per question, in plain language.

## Testing

<Keep only the lines that fit the project. A project without an app or tests keeps the first line only.>

- How a result is checked: <what the agents run, open or look at, e.g. "tests and browser checks, as below", or for a Blender project "run the script in Blender in the background without errors, then look at a test render">.
- Test instance (real app, own data and port): `<set when known: e.g. DATA_DIR=.tmp/test-data PORT=5199 npm run dev>`; built: `<set when known: e.g. npm run build && DATA_DIR=.tmp/test-data PORT=5199 npm start>`. Browser and smoke checks use only this; no copies, harnesses or replaced APIs.
- Test suite: `test/`, Vitest in jsdom/node. Integration tests (real processes, built app, real disk): `test/integration/`, run at milestone verification only. Full suite: `npm run test`.
- Targets: focused run under a minute, full suite a few minutes.
- Playwright and Vitest browser mode are not used. Real-browser checks (layout, viewports, real input, media, console/network) use the Chrome DevTools MCP server, following the skill's `references/testing.md` → Browser checks.
- Viewports for milestone verification: <list from the spec>. Ordinary leaves: the changed page at <one viewport>. With design sources: the contract's comparison viewports and device modes for every leaf with Screens.
- Per leaf (focused): `npx vitest related --run <changed source files>` plus the lint/typecheck commands below. No coverage on ordinary leaves.
- Milestone verification: the milestone's fixed checklist; re-run only failed checks and checks covering fixed files.
- Final release milestone: full suite, overall coverage >= 75%, clean build.

## Project verification commands

<Only commands this project has, one per line. A placeholder only for a command the plan says will exist. No commands: leave the section out.>

```text
<set when known: lint command>
<set when known: typecheck command>
<set when known: test command>
<set when known: build command>
```

## Project-specific rules

Add only rules specific to this repository: framework patterns, directory boundaries, migration commands, design-system requirements, forbidden tools, security constraints. Do not copy the workflow here.
