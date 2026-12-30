# Design — create a missing `AGENTS.md` (development-workflow 3.31, development-workflow-local 3.31)

**Status:** Accepted (2026-12-30). Phases 1–5 implemented; phase 6 (tests in OpenCode) postponed by the owner, so the flow is untested with a real model. Deviations in section 16.
**Applies to:**
- `development-workflow/` (3.30 → 3.31) and `development-workflow-local/` (3.30 → 3.31);
- `napkin-promotion` (1.6 → 1.7): one sentence in the `AGENTS.md` template, as decided in D1;
- the root `README.md`.

**Origin:** the owner asked (2026-12-30) for both workflows to create `AGENTS.md` when a project has none, after `dev_plan.md`, the milestone files and `current_task.md` exist. It must also work in projects that are already underway.

---

## 1. Decisions already made (owner, 2026-12-30)

1. `AGENTS.md` is created **after** the plan files, because they hold most of what it needs. Creating it first would make the owner supply that information by hand.
2. It also works for a project where work has already started.

## 2. Problems and requirements

Today both workflows assume `AGENTS.md` exists. The risk level has a default when it's missing. These don't work properly without the file:

- The Test instance command, project skills, live services and design sources have no defined source, so each agent works them out again.
- `workflow-audit.mjs` reads the network target from `AGENTS.md`. Without the file, its LAN checks are skipped with no message.
- In the local workflow, planner and reviewer checks say "matches `AGENTS.md`", which can't be checked.

There is also a gap in projects that **do** have the file. Napkin Promotion leaves placeholders such as `<filled in during Foundation: …>` "for values the agent team fills in later" (`references/writing-rules.md`). Both documenters are told never to touch `AGENTS.md`, so no agent may fill them.

| ID | Requirement |
|---|---|
| R1 | A project without `AGENTS.md` gets one, built from its plan files, specs and code. |
| R2 | The owner is asked only what those sources can't answer. |
| R3 | One flow serves both a new project and one already underway. |
| R4 | An existing `AGENTS.md` is never replaced or rewritten. |
| R5 | Agents can't create rules for themselves: every project-specific line has a source. |
| R6 | Values that don't exist yet are marked, and filled in once they are real. |
| R7 | Skill text stays tool-neutral (`CLAUDE.md`). |

## 3. Principles

1. **The file records decisions; it doesn't make them.** Everything comes from the owner, the specs, the plan, the code or fixed template text.
2. **Lasting facts and rules only.** No milestones, progress, architecture or known issues; those stay in the plan files.
3. **Short.** Agents read it every session. Target: at most about 80 lines. Sections that don't apply are left out; only Risk level and how results are checked always stay (owner, 2026-12-30: not every project has tests, a network or AI services).
4. **Same roles as today.** The planner drafts, the documenter writes, the reviewer checks, the orchestrator asks. No agent permissions change.

## 4. When it runs

One trigger covers both cases (R3). At the start of a session the orchestrator checks:

> `AGENTS.md` is missing from the project root **and** `dev_plan.md` and `current_task.md` exist (local: and the project start is not still in progress).

| Situation | What happens |
|---|---|
| New project, no plan yet | Normal planning, with section 5 first. The next session finds the plan and no `AGENTS.md`, so it runs the flow. |
| Project underway | The next session runs the flow before the upcoming leaf. An unfinished leaf keeps its Progress and resumes afterwards. |
| The user reports a bug or asks for a change | That request goes first. The flow waits for the next session. |
| Local: project start half finished | The project start continues to its last step. The flow runs after it. |
| `AGENTS.md` exists under another spelling (`agents.md`, `Agents.md`) | Not missing. The orchestrator names the file, asks the user to rename it and uses it meanwhile. |
| `AGENTS.md` exists | Nothing happens (R4). |

The flow takes one session and then stops. The next session starts the leaf with the file in place, which matters because some tools load `AGENTS.md` only at session start.

The orchestrator says in one line that it is doing this first. If the user says to skip it, it is skipped for that session. If the user says the project should never have the file, the documenter records that in `current_task.md` → Active Constraints and the flow no longer runs.

## 5. Before the plan: a short question round

Some choices shape the plan and can't wait until after it. When `AGENTS.md` is missing at planning time, the planner uses these sources:

| Choice | Source, in order |
|---|---|
| Risk level | User's words or specs → the skill's default |
| Network target | User's words or specs → plain HTTP on a trusted LAN for web apps; none, without a question, for a project that isn't used over a network |
| Stack | User's words or specs → existing code → question |
| Live or paid services | User's words or specs → question, only if the app needs one |
| Design sources | The usual paths (`references/design.md` §1) → none |

The orchestrator confirms the risk level and network target with the questions tool, one decision per question, with the default as the recommended option. It skips a question the user or specs already answered.

The answers go into `dev_plan.md`, which already has places for the risk level, network target and architecture. The template gets one new line, **Live services**. Until `AGENTS.md` exists, "matches `AGENTS.md`" in checklists means "matches `dev_plan.md` and the user's answers".

**Local workflow only:** if `start-prompt.md` and the specs are missing too, there is nothing to plan from. The orchestrator says which files it needs, mentions `napkin-promotion` as a way to create them, and stops.

## 6. The flow

1. **Researcher** (local workflow, only when code exists). Reports the facts in section 7's "Code" rows, with file paths. In the standard workflow the planner reads these itself.
2. **Planner.** Returns the complete file from the template, plus a source list. The source list goes to the reviewer and is not part of the file:

   ```text
   SOURCES:
   - Risk level: dev_plan.md → Risk level
   - Test instance: package.json scripts.dev, src/server/config.ts (DATA_DIR, PORT)
   - Viewports: 01-app-mvp.md → Platform
   CONFLICTS: <plan says X, code does Y> | NONE
   ```

3. **Questions.** Real gaps and conflicts come back as `QUESTION:` and the orchestrator asks them. A value that only becomes known later is a placeholder (section 8), not a question.
4. **Documenter.** Checks that `AGENTS.md` still doesn't exist, then writes the file exactly as given.
5. **Reviewer.** Uses the checklist in section 9. On `CHANGES_REQUIRED` the planner corrects, the documenter writes and the reviewer checks the fixes. After three rounds the orchestrator asks the user.
6. **Stop.** The orchestrator links the file and lists in a few lines the risk level, network target, any defaults used and any open placeholders. The user can edit the file from then on.

There is no separate approval question. The owner has already confirmed the decisions, the rest has sources, and the final message shows what was used.

## 7. Where each section comes from

| Section | Source, in order |
|---|---|
| Opening paragraph | Template: skill name, version, who edits the file |
| Risk level | `dev_plan.md` → skill default |
| Network target | `dev_plan.md` → skill default |
| LLM integration, ComfyUI integration | Plan and specs. **Code:** `src/lib/llm/`, the comfyui app module. Left out when unused |
| Design sources | `design_contract.md` → files at the usual paths → left out |
| Project sources | The specs found in the project. Left out when there are none |
| Project skills | Skills the plan names, plus those implied by a shared module in use |
| Environment | Plan. **Code:** manifest and lock files. Live services by name and setting, never a key or password |
| Execution scope | Template text |
| Testing | `dev_plan.md` → Testing strategy. **Code:** config, README. Viewports from the specs or milestone files |
| Verification commands | **Code:** scripts that exist in the manifest → placeholder |
| Project rules | Specs, the user's permanent instructions, and existing agent instruction files |

**Active Constraints** in `current_task.md` move into Project rules only when the user made them permanent. They are not copied wholesale.

**Existing agent instruction files** (for example `CLAUDE.md`) are a source. Their project rules are carried over, because some tools stop reading such a file once `AGENTS.md` exists next to it. The original file is not changed. Process rules in it that contradict the skill become a question.

**When plan and code disagree**, neither wins automatically. For facts about how the app runs today (commands, ports, versions) the planner uses the code and lists the difference under `CONFLICTS`. For anything the owner decided (risk level, network target, stack), it returns a `QUESTION:`.

## 8. Values that aren't known yet

One marker is used everywhere:

```text
<set when known: the test instance command>
```

- The documenter replaces a marker when it closes the leaf that made the value real, using the developer's report. The developer must have run the command in that leaf.
- The Test instance and verification commands must be filled **before the first milestone's verification leaf starts**, because that leaf uses them.
- The documenter may replace the marker text only. It may not change anything else in the file.
- Napkin Promotion's existing placeholders ("filled in during Foundation", "Fill in during Foundation.") count as the same marker, which closes the gap in section 2. Placeholders marked "filled in by the user" stay with the user.

The rule in both skills becomes:

> Only the user edits `AGENTS.md`, with two exceptions for the documenter: creating it when it is missing, and replacing a `set when known` or `filled in during Foundation` placeholder with a value the developer has run.

## 9. Review checklist for the new file

- Every project-specific line has an entry in `SOURCES`, and the source says what the file says.
- Risk level and network target match `dev_plan.md`; nothing is stricter.
- Every command exists in the project, or is a marker.
- No process rules beyond the template's text.
- No milestones, progress, architecture description or known issues.
- No secrets.
- Rules from existing agent instruction files are carried over or raised as a question.
- About 80 lines or fewer; sections that don't apply are gone; no template hints left.

## 10. Templates

Each skill gets `templates/project_agents.md` inside its installable folder. Today the standard template sits in the bundle root, outside the folder that gets installed, and the local workflow has none.

- The template is **not** named `AGENTS.md`, because some tools load any `AGENTS.md` they find in a folder they read from.
- **Standard:** the content of the bundle's `AGENTS.md` moves there. The bundle root file is removed, so there is one copy.
- **Local:** the same sections, with `development-workflow-local` in the opening paragraph and the Project sources section.
- **`AGENTS.local-ai.md`** stays where it is. A project that uses it already has an `AGENTS.md`, so the flow never runs there. It gets only the wording from section 8.

## 11. File changes

| File | Change |
|---|---|
| Both `SKILL.md` | Project files table and the rule from section 8; a short "Missing `AGENTS.md`" section pointing to the reference |
| Both, new `references/agents-md.md` | Sections 4–9 as instructions. One file, so the steps aren't repeated in every agent |
| Standard `references/planning.md` | Step 1: sources when the file is missing |
| Local `references/project-start.md` | Inputs when the file is missing; stop when the specs are missing too |
| Both `agents/orchestrator.md` | Trigger and flow. Local: a new row in the flow table after "bug or change request", and flow **A. AGENTS.md** |
| Both `agents/planner.md` | Returns the file and `SOURCES`. Standard: also the `FILE:` markers for this file |
| Both `agents/documenter.md` | The two exceptions from section 8 |
| Both `agents/reviewer.md` | Pointer to the checklist |
| Both `templates/dev_plan.md` | Live services line; "copied from `AGENTS.md`, or the user's answers" |
| Both `templates/project_agents.md` | New (section 10) |
| Both `scripts/workflow-audit.mjs` | Report a missing `AGENTS.md` that wasn't declined, and markers still open after the first milestone closes. Without the file, read the network target from `dev_plan.md` |
| `development-workflow/AGENTS.md` | Moved to the template |
| `development-workflow/AGENTS.local-ai.md` | Wording from section 8 |
| Napkin `templates/agents.md` | Opening paragraph: the wording from section 8 (D1) |
| READMEs, `CHANGES.md`, versions | 3.31 for both workflows; napkin-promotion 1.7 (D1); root `README.md` install steps and layout table |

### 11.1 Checks follow the project (owner, 2026-12-30)

Not every project has an app, tests, a build or services. Both workflows get one general rule: a project without them leaves those checks out and uses "How a result is checked" from `AGENTS.md`, and no agent adds a test setup only to satisfy the workflow. Web apps keep all their checks. It goes into `SKILL.md`, planning, testing, the `dev_plan.md` and milestone templates (local: also `project-start.md` and `release_gate.md`) and the agents that plan, run, review or audit checks. The audit script must not report the left-out checks as missing.

## 12. Decisions (owner, 2026-12-30: both recommendations accepted)

| ID | Decision | Accepted recommendation |
|---|---|---|
| D1 | Also let the documenter fill placeholders in `AGENTS.md` files made by Napkin Promotion? Those files say "Only the user edits this file" and outrank the skill, so Napkin's template needs the new wording. Existing projects need that one sentence changed by hand. | Yes. Napkin's own rules already expect it. |
| D2 | For a project underway, run the flow automatically or ask first? | Automatically, with a one-line notice. It takes one session, changes no code, and the user can say to skip it. |

## 13. Implementation phases

1. **Shared text:** `references/agents-md.md` and `templates/project_agents.md` in both skills; move the bundle's `AGENTS.md`.
2. **Standard workflow:** `SKILL.md`, planning, agents, `dev_plan.md` template.
3. **Local workflow:** the same, plus project start and the flow table.
4. **Audit script** in both skills.
5. **Napkin** (if D1), READMEs, changelogs and versions.
6. **Verification** (section 14).

Each phase leaves both skills usable.

## 14. Verification

**Audit script**, run on scratch projects:

| Case | Expected |
|---|---|
| No `AGENTS.md`, LAN in `dev_plan.md` | Missing file reported; LAN checks run |
| No `AGENTS.md`, declined in Active Constraints | Not reported |
| Open marker, first milestone open / closed | Not reported / reported |
| Complete `AGENTS.md` | Same result as 3.30 |

**Flow**, run in OpenCode with a real model, for both workflows:

1. New project, no `AGENTS.md`: the question round comes first, the flow runs in the session after planning, and the next session starts the first leaf.
2. Underway, with code: real commands are used and a planted conflict between plan and code is reported.
3. Underway, with a `CLAUDE.md` holding one project rule: the rule is carried over and `CLAUDE.md` is unchanged.
4. Existing `AGENTS.md`: byte-for-byte unchanged by the flow.
5. A marker is replaced when its leaf closes, and nothing else in the file changes.
6. Local, no specs: stops with a clear message.
7. Underway, not an app (a Blender project: no tests, server or AI services): the file has no network, command or AI lines and no placeholders for them, and says how results are checked.

Before the flow tests, the owner says which model and server to use.

## 15. Out of scope

- Updating or restructuring an existing `AGENTS.md`.
- Creating specs or a start prompt; that stays with Napkin Promotion.
- Writing instruction files for other tools.
- Running the local-AI variant (`AGENTS.local-ai.md`) through this flow.

## 16. Implementation notes

**Phase 1 (2026-12-30)**
- The standard template also gained **Project sources**, **Project skills** and **Environment**. Section 7 needs them and the bundle's old `AGENTS.md` lacked them. Apart from the skill name in the opening paragraph, both templates are now the same.
- The README pointers to the moved template were updated in this phase instead of phase 5, so that the install steps stay correct.
- After the owner's remark that not every project has tests or AI servers (example: a Blender project), Network target, tests and commands became conditional, and the template gained "How a result is checked".

**Phase 2 (2026-12-30)**
- Standard workflow connected: `SKILL.md`, planning, the orchestrator, planner, documenter and reviewer, and the `dev_plan.md` template. The rule from section 11.1 also touched `references/testing.md`, `templates/milestone.md` and the developer and auditor agents.
- The orchestrator makes sure the placeholders a checklist needs are filled before the first `M<n>.V`.
- Also fixed in `templates/dev_plan.md`: the final release row stood below the milestone table instead of in it.

**Phases 3–5 (2026-12-30)**
- Local workflow: flow **A** is written out in the orchestrator's file, like its other flows. A differently spelled `agents.md` stops the session until it is renamed, because the orchestrator's read permission names `AGENTS.md` exactly.
- Audit: a missing file is an **info** finding, not a mechanical one, because the next session creates it anyway. Open placeholders are mechanical once a history entry shows a verified milestone. Tested on 13 scratch projects per script; a complete `AGENTS.md` gives the same findings as 3.30.
- `AGENTS.local-ai.md` also got the rule from section 11.1, not only the placeholder wording.
