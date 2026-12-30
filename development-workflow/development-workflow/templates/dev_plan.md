# <Project Name> — Development Plan

## Overview

<What is being built, for whom, the core outcome.>

## Goals / Non-goals

- Goal: <...>
- Non-goal: <...>

## Risk level

<Copied from `AGENTS.md`; without that file, the user's answer or "skill default". Anything stricter quotes the spec line that requires it.>

## Network target

<Copied from `AGENTS.md`, or the user's answer without that file, e.g. plain HTTP on a trusted LAN at http://<LAN-IP>:<port>, no configuration step. "None" when the project isn't used over a network.>

## Architecture

<Main components, boundaries and data flow. Only what a developer needs to place new code correctly.>

## Key contracts

<APIs, data model, storage, error-handling or security decisions that leaves must respect.>

## Live services

<Services the project needs: name, what it's for, the setting that holds its address; or "None". Never a key or password.>

## Design

<Only if design sources exist: "Design contract: `design_contract.md` (case: …)". Comparison dataset: <created in leaf …, kept at …>. Otherwise "No design sources.">

## Testing strategy

<Keep only the lines that fit the project. Without an app or tests, the first line can be the whole strategy.>

- How a result is checked: <what the agents run, open or look at>
- Test instance: <normal start command with separate data directory and port>
- Focused (per leaf): <command>
- Full suite: <command>; integration tests: `test/integration/` (milestone verification only)
- Browser checks (Chrome DevTools MCP): <which kinds of criteria need them>; viewports: <list from spec>
- Coverage: <tool>; milestone = changed files >= 75%; release = application code >= 75%
- Extra checks and the milestone that runs each: <e.g. performance → M5; security review → M6>
- Not available here: <tool> → agreed alternative: <...>

## AI tasks

<Only if the app calls a model. Model access is the shared module (the llm-module skill's `templates/app-ts/`, copied by a leaf in the first milestone that needs it). One row per task; rules in code, not prompts (`references/llm.md`). Counts are targets: accepted ±30%, warning ±60%.>

| Task | Input facts | Output (schema / prose) | Targets (accepted range) | Code after the response |
|---|---|---|---|---|

## Milestones

| Milestone | Outcome | Status |
|---|---|---|
| M0 | <...> | Planned |
| M1 | <...> | Planned |
| M<last> | Final release verification | Planned |

Each implementation milestone ends with `M<n>.S` (simplify) and `M<n>.V` (verification checklist).

Leaves live in `milestones/M*.md`; the current leaf is in `current_task.md`.

## Plan review

<APPROVED / CHANGES_REQUIRED — date, short note>
