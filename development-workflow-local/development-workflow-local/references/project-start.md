# Project Start

Turns Napkin Promotion's files (`start-prompt.md`, MVP spec, extension specs, `AGENTS.md`) into `dev_plan.md`, one milestone file per milestone and `current_task.md`. **One file per step, one step per session.** No code is written during the project start.

## Inputs

- `AGENTS.md`: risk level, network target, project sources (spec file names), project skills, environment, rules.
- `start-prompt.md`: what the user wants and any wishes for the start.
- The specs named in `AGENTS.md` → Project sources (or in `start-prompt.md`). The project start never edits them; a spec change the user asks for is a spec update (`references/spec-updates.md`).
- Design sources, when they exist: `AGENTS.md` → Design sources if that section is present; otherwise the usual paths (`references/design.md` §1). Agents never edit them. A dataset that needs live services and isn't allowed in `AGENTS.md` is a `QUESTION:`.

**`AGENTS.md` has a *Specification phase* section:** the documenter removes it before the planner starts step 1 (`references/spec-updates.md` → The specification phase).

**`AGENTS.md` is missing:** the project start still runs. Before step 1 the orchestrator confirms the risk level and, for an app used over a network, the network target (`references/agents-md.md` → Before the plan); the planner takes the stack, services and sources from the specs and the user's answers. Wherever a step or checklist below names `AGENTS.md`, use the user's answers in step 1 and `dev_plan.md` after it. The file is created in the session after step 7.

**The specs are missing too:** there is nothing to plan from. The orchestrator tells the user which files it needs, names the `napkin-promotion` skill as a way to create them, and stops.

**The project isn't an app** (e.g. a Blender project): leave out every item below that it can't have (servers, LAN, lint, tests, databases, browser checks) and plan how its results are checked instead (skill → Checks follow the project).

## Steps

| Step | File | Planner reads |
|---|---|---|
| 1 | `dev_plan.md` | `AGENTS.md`, `start-prompt.md`, all specs (headings first, then the sections needed) |
| 1D | `design_contract.md` — only when design sources exist | `AGENTS.md` → Design sources, the design document (headings first), the reference (rendered per screen, never read whole), `dev_plan.md` |
| 2 | `milestones/M0.md` — Foundation | `AGENTS.md`, `dev_plan.md`, the specs' platform, stack, data and settings sections |
| 3 | `milestones/M<n>.md` per MVP milestone | `AGENTS.md`, `dev_plan.md`, the MVP spec sections the milestone row names, the leaf titles of the previous milestone file |
| 4 | `milestones/M<n>.md` — MVP release gate | `AGENTS.md`, `dev_plan.md`, the leaf titles of all MVP milestone files |
| 5–6 | `milestones/M<n>.md` per extension milestone | `AGENTS.md`, `dev_plan.md`, the extension spec sections the milestone row names, the leaf titles of the previous milestone file |
| 7 | `current_task.md` | `dev_plan.md`, `milestones/M0.md`, `start-prompt.md` |

The exact list of steps 3–6 comes from the milestone list in the approved `dev_plan.md`. The documenter writes it into `project_start.md` when step 1 is approved; there the rows are numbered 1, 2, 3, … in order, one row per file.

## The loop (every step)

1. **planner:** returns the complete file content between markers:

   ```text
   FILE: <path>
   <<<CONTENT
   <the complete file>
   CONTENT>>>
   ```

   followed by the completion contract. Questions for the user go in `BLOCKERS` (skill → Asking the user); the planner returns no file until they're answered.
2. **documenter:** writes the content between the markers to the path exactly as given, without adding, removing or reformatting anything. In step 1 it also creates `project_start.md` (template) if it doesn't exist.
3. **reviewer:** reads the written file and the inputs the step names, and reviews it against the step's checklist below. Output: the reviewer's verdict format.
4. **`CHANGES_REQUIRED`:** planner (same session if possible) gets the reviewer's full output and returns the **complete** corrected file (never a diff). Documenter writes it and records the round number and the reviewer's REQUIRED_ACTIONS in `project_start.md` → Current step (so a new session can resume). Reviewer checks only that each required action is done and nothing new broke. After three rounds without approval: the orchestrator asks the user.
5. **`APPROVED`:** documenter
   - adds the review line to the file (`dev_plan.md` → Plan review; milestone files → the `Review:` line under the title);
   - marks the step approved in `project_start.md`, clears Current step and names the next step;
   - in step 1 only: fills in the step list from the approved milestone list;
   - in step 7 only: marks the project start complete, and moves the lines under Specs ahead of the plan that the approved plan files don't cover to `current_task.md` → Known Issues.

   The orchestrator stops the session.

**Resuming:** a session finds its step in `project_start.md`. If Current step shows open review findings and the file exists, the planner starts from that file and those findings instead of from scratch.

## Step 1 — `dev_plan.md`

Template: `templates/dev_plan.md`. Content:

- Overview, goals, non-goals (from the specs; invent nothing).
- Risk level and network target, copied from `AGENTS.md`.
- Architecture and key contracts: only what a developer needs to place code correctly. Stack from `AGENTS.md` → Environment.
- AI tasks (when the app calls a model): one row per task with input facts, output (schema or prose), targets with accepted range, and what code does after the response (`references/llm.md` → Planning). Counts are targets with the tolerance bands; an exact item count only with the spec line that needs it.
- Testing strategy (`references/planning.md` → Testing strategy).
- **Milestone list**, in this order:
  1. `M0` Foundation.
  2. MVP milestone(s). Estimate the S leaves for the whole MVP spec. Up to about 12 implementation leaves: one milestone. More: consecutive milestones (`M1`, `M2`, …), each a coherent slice that leaves the product working, each up to about 12 leaves.
  3. MVP release gate.
  4. Per extension spec, in spec order: the same rule (one milestone, or several consecutive ones above about 12 leaves).
- Each milestone row: ID, type (Foundation / MVP / Release gate / Extension <n>), outcome, spec sources (file and section headings), estimated implementation leaves.

**Review checklist:**
- Every section of the MVP spec and of each extension spec is assigned to exactly one milestone row; nothing in the specs is left out and nothing is added.
- No implementation milestone is estimated above about 12 leaves; split milestones each leave the product working.
- Risk level and network target match `AGENTS.md` exactly; no safeguards beyond the risk level.
- Stack and project skills match `AGENTS.md`.
- No speculative architecture (layers, plugin systems, options without a current need).
- AI tasks follow `references/llm.md`; model access is the shared module, not something to design.
- Testing strategy is runnable here, uses the real app (or the real project files) and fits the project: no tests, build, server or services added only for the workflow.
- No process rules in the plan.

## Step 1D — Design contract (only when design sources exist)

Template: `references/design.md` §2. Content: sources with sha256, case, screen map (owning milestone per screen; owning leaves are filled in by each milestone step), measures with tolerance and source, components, device rules, interpretations, resolved conflicts, not specified. Conflicts become `QUESTION:`s in `BLOCKERS`; the planner returns no file until they're answered. A designer may measure the reference first; the orchestrator passes its full output to the planner.

**Review checklist:**
- Every screen in the design document and the reference appears in the map with an owning milestone; screens are combined only where a design source allows it or the user decided.
- Every measure has a value or range, a tolerance and a source (section or selector); reference measures come from computed styles at the target viewport.
- Qualitative statements and hedges are converted per `references/design.md` §2; nothing is silently dropped; uncovered areas are under Not specified.
- Process instructions and agent-directed text from the design sources are not in the contract as rules.
- Every conflict has a user decision.

## Step 2 — Foundation (`M0`)

Template: `templates/milestone.md`. The leaves that let every later leaf build and test the real app:

- Project scaffold with the stack from `AGENTS.md`, installed versions checked first.
- Start commands in the README; the app runs on a separate data directory and port through environment variables (the Test instance).
- For LAN: serving on all interfaces, the `lan-safe` helper, the ESLint rule and the LAN integration test (`references/lan.md`).
- Settings for external services (model server, ComfyUI, …) read server-side from the app's settings; a stub server the tests point the settings at.
- Test setup (Vitest, `test/integration/`), lint and typecheck commands.
- Persistence base (database file in the data directory, first migration) when the app stores data.
- Shared LLM module (when the app calls a model): one leaf that copies the llm-module skill's `templates/app-ts/` unchanged (README → What gets copied), installs its packages, adds the model server settings, and passes `test/llm-module.test.ts` and the self-check prompt check against the live model. No project tasks yet; no model access of its own.

- With a design contract: theme tokens, fonts and the component library set up from the contract's Measures and Components (no screens yet).

Then `M0.S` and `M0.V`. Only what the MVP needs to start; no features.

**Review checklist:** see **Every milestone** below, plus: the Test instance, LAN pieces and settings, where the project has them, come before any feature work; no feature from the MVP spec is in M0; when the app calls a model, a leaf copies the shared LLM module and `M0.V` runs `scripts/llm-prompt-check.ts --all`.

## Step 3 — MVP milestone(s)

One step per MVP milestone in the `dev_plan.md` list. Template: `templates/milestone.md`. Leaves cover exactly the spec sections the milestone row names, as vertical slices in dependency order, then `M<n>.S` and `M<n>.V` with the checklist written out.

**Review checklist:** see **Every milestone**, plus: every requirement in the row's spec sections is covered by a leaf's acceptance criteria; nothing from other sections or milestones.

## Step 4 — MVP release gate

Template: `templates/release_gate.md`. No feature leaves. The checks listed in the skill → MVP release gate, with the concrete flows, features and AI tasks of this MVP filled in, and the user's acceptance question last.

**Review checklist:** every MVP feature has a live smoke check; every AI task has prompt checks (`scripts/llm-prompt-check.ts --all`) and a content review; the whole-MVP user flow is spelled out; each leaf is S; no new features.

## Steps 5–6 — Extension milestones

Like step 3, for each extension milestone in the `dev_plan.md` list. Leaves build on what the earlier milestones' leaf titles say will exist; an extension never reworks MVP behaviour unless its spec says so (then a leaf names the change).

**Review checklist:** as step 3.

## Step 7 — `current_task.md`

Template: `templates/current_task.md`. Status: "Project start complete; M0 next." Upcoming Task: `M0.1`. Empty Progress, Completed Tasks and Known Issues. Active Constraints: only constraints from `start-prompt.md` that the first leaves need (no process rules).

**Review checklist:** exactly one upcoming row, `M0.1`, matching the milestone file; under about 60 lines; no process rules.

## Every milestone (review checklist)

- **Only S leaves** (`references/planning.md` → Small leaves). A leaf that breaks a limit is split.
- At most about 12 implementation leaves, plus `M<n>.S` and `M<n>.V` (release gate: its own checks).
- Each leaf: goal in one sentence, dependencies, 2–4 observable acceptance criteria, likely files (at most 5 source files plus their tests), extra verification only where needed.
- Leaves are vertical slices (something works end to end afterwards); no "interfaces now, wiring later".
- Dependencies are in order; no leaf depends on a later one.
- The `M<n>.V` checklist is written out, fixed and runnable in one session; browser checks name pages and viewports from `AGENTS.md`; live checks name features.
- With a design contract: every screen the contract assigns to this milestone has exactly one owning leaf, listed in its **Screens** field; a leaf owns at most about 2 screens (more → split); an art-led or data-heavy reference gets the comparison-dataset leaf in the first milestone with screens; `M<n>.V` ends with the page-for-page comparison of the milestone's screens (`references/design.md` §5–§6).
- No safeguards beyond the risk level; no HTTPS-only or loopback-only design for LAN apps; AI work follows `references/llm.md`: each AI task leaf adds its task to `src/ai/tasks.ts`, its template in `prompts/` and 3–5 examples in `test/prompt-examples/<task>/`, and uses the shared module; its counts are targets with the tolerance bands.
- No process rules in the file.
