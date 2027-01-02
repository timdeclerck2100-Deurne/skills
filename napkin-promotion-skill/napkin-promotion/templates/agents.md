File name: `AGENTS.md`. Replace `<workflow-version>` with the output of `napkin workflow-version`.

```markdown
# AGENTS.md — <Name>

This project uses the `development-workflow` skill (v<workflow-version>). Load it before planning, implementing, fixing, refactoring or handling a change request, except while this file has a *Specification phase* section: then follow that section. The skill holds the process; this file holds only rules specific to this project, and wins when the two disagree. Only the user edits this file, with these exceptions: the changes the *Specification phase* section allows, its removal when the project starts, and the documenter replacing a `<set when known: …>` or "filled in during Foundation" placeholder with a value the developer has run.

## Specification phase
This project hasn't been started yet: it only has specifications. Until this section is removed, it wins over the rest of this file.
- When the user asks for an addition or change, update the specs, and this file and `start-prompt.md` where they're affected. Use the `napkin-promotion` skill's update mode if it's available. Show the changes and get the user's approval before writing.
- Don't load the development workflow, and don't create a change request, a plan or code.
- When the user asks to plan or start the project, load the development workflow. Its first step is to remove this whole section; from then on the rest of this file applies.

## Risk level
<The confirmed risk level, as 3–5 bullets: what must never be lost, what may fail and how the user recovers, what is out of scope (e.g. no cross-process coordination, exactly-once delivery or recovery protocols). If the app uses an AI model: one request at a time per model server, unless decided otherwise.>

## Network target
<The confirmed network target. For plain HTTP on a LAN: "Plain HTTP on a trusted LAN: the app works from any device on the network at http://LAN-IP:port, in dev and built mode, with no configuration step. No HTTPS requirement, no loopback-only defaults, no secure-context-only browser APIs without the project's lan-safe helper. Follow the skill's references/lan.md.">

## LLM integration
<App uses AI: "Follow the llm-module skill and the workflow skill's `references/llm.md`. All model calls go through the shared module `src/lib/llm/`, copied unchanged from the llm-module skill's `templates/app-ts/` in Foundation and never edited here. AI tasks: `src/ai/tasks.ts`; prompt templates: `prompts/<task>.md`; example inputs for prompt checks: `test/prompt-examples/<task>/`; prompt checks: `npx tsx scripts/llm-prompt-check.ts <tasks> --out .tmp/M<n>.V`, content-review samples in `.tmp/M<n>.V/samples/`. Model server: <address — filled in by the user>, model: <id — filled in by the user>, set in the app's settings or `.env`. Max output tokens and the thinking budget are set only in the module, never per task. Thinking is always on; sampling (temperature, top_p, top_k, min_p) is set on llama-server, never in the app. Sentence, word and item counts are targets: within ±30% accepted, within ±60% accepted with a warning, beyond that invalid.">
<No AI: "Not used: the app makes no language-model calls.">

## Execution scope
- One executable leaf per session, then stop. Only the user can widen that.
- Only the orchestrator invokes sub-agents and asks the user questions (questions tool, one decision per question, plain language). The orchestrator never edits files or runs commands.
- No git commit, tag, push, release or deploy without explicit user approval for that action.

## Project sources
User-owned; agents edit them only when the user asks for a spec change:
- `01-<slug>-mvp.md` — MVP specification
- `NN-extension-<slug>.md` — Extension <n>
  (one line per extension)

## Project skills
<Standard web app: shadcn — mandatory UI component foundation. If the app uses AI: llm-module — the shared LLM module and the rules for AI tasks and prompts; ai-sdk — reference for the AI SDK v7 that the shared LLM module is built on; app code calls the model only through `src/lib/llm/`; migrate-ai-sdk-v6-to-v7 — only if v6 is installed or v6-style code exists.>
<Other app types: "None listed — add any skills you use for <stack>.">

## Environment
- Stack: <the confirmed stack, one line per layer>
- Inspect the system and repository before installing anything. Use installed, compatible versions; install only what's missing or incompatible; never downgrade.
- Live services: <external services the app needs, e.g. "OpenAI-compatible LLM (llama-server, build b9982 or newer, started with `--jinja`): <address and model — filled in by the user>", or "none">. Server-side only; never hard-coded in client code.

## Testing
- Test instance: <filled in during Foundation: the normal start commands with a separate data folder and port>. Browser and smoke checks run only on the real app this way: no copies, harnesses or replaced APIs.
- Run it like the user (first item of every verification checklist): the README's start commands<web: , opened through the LAN address>; create, save and reopen one thing; the milestone's main flow once.
- Tests: <web: Vitest with jsdom/node; integration tests in test/integration/; real-browser checks via Chrome DevTools MCP at the LAN address, no Playwright or Vitest browser mode> <other types: the stack's standard test tooling>. Focused run under a minute, full suite a few minutes.
- Automated tests stub external services by pointing the app's own settings at a stub server<If the app uses AI: ; for the model, `createLlmStub` / `startLlmStubServer` from `@/lib/llm/testing`>. Live services are used only for one smoke run per feature in milestone verification; a service that's down is "not run", not a failure.
- Viewports: <from the MVP spec's Platform section, or "not applicable">.

## Verification commands
<The stack's lint, typecheck, test and build commands, or "Fill in during Foundation.">

## Project rules
- No features beyond the specs. Build only what the current milestone's spec requires.
<Only rules that follow from the specs and confirmed decisions, e.g. "secrets never reach the browser", "never show a task as done until its output exists".>
```

Placeholders like `<web: …>`, `<other types: …>`, `<App uses AI: …>` and `<No AI: …>` are conditional: keep the text that matches the confirmed app type and drop the other. Keep the `<filled in …>` placeholders as clearly marked placeholders for values the app can't know yet.

Copy the *Specification phase* section word for word into every generated `AGENTS.md`. The development workflow removes it when the project starts.
