# Design — spec updates instead of change requests (development-workflow 3.32, development-workflow-local 3.32, napkin-promotion 1.8)

**Status:** Accepted (2027-01-02), including D3.
**Applies to:**
- `napkin-promotion` (1.7 → 1.8);
- `development-workflow/` (3.31 → 3.32), including `AGENTS.local-ai.md`, and `development-workflow-local/` (3.31 → 3.32);
- the root `README.md`.

**Origin:** the owner asked an agent, in a new session and without naming a skill, to update the specifications that Napkin Promotion had created. The agent followed `AGENTS.md`, loaded the development workflow and created a change request instead of changing the specs.

---

## 1. Causes

Found by reading the skill texts; the failure was not replayed.

1. The opening of `AGENTS.md` sends every kind of work to the development workflow and never names `napkin-promotion`.
2. `AGENTS.md` says agents never edit the specs, with no exception for an explicit request.
3. Both workflows know only app changes. In the local workflow, a request made before the plan exists even matches the first row of the flow table and starts the project start.
4. `napkin-promotion` has no way to update specs in a repository: extend mode only adds one new file.

## 2. Requirements

| ID | Requirement |
|---|---|
| R1 | Before the project is started, a request for an addition or change updates the specs. No change request, plan or code. |
| R2 | `AGENTS.md` says that the project is in this phase. The agent removes that text when the user has it start the project with the workflow (owner, 2027-01-02). |
| R3 | After the start, an explicit request to change the specs still changes the specs, not the app. |
| R4 | The user approves the changes before they are written. Only approved files change. |
| R5 | The user is told when the specs are ahead of the plan. |
| R6 | Projects whose `AGENTS.md` has no phase section work too. |
| R7 | Skill text stays tool-neutral (`CLAUDE.md`). |

## 3. The phase section in `AGENTS.md`

Napkin Promotion's template gets this section, directly after the opening paragraph:

```markdown
## Specification phase
This project hasn't been started yet: it only has specifications. Until this section is removed, it wins over the rest of this file.
- When the user asks for an addition or change, update the specs, and this file and `start-prompt.md` where they're affected. Use the `napkin-promotion` skill's update mode if it's available. Show the changes and get the user's approval before writing.
- Don't load the development workflow, and don't create a change request, a plan or code.
- When the user asks to plan or start the project, load the development workflow. Its first step is to remove this whole section; from then on the rest of this file applies.
```

It has its own heading so that it can be removed as one block: from `## Specification phase` up to the next `## ` heading.

The template's specs line changes from "User-owned; agents read them but never edit them" to:

> User-owned; agents edit them only when the user asks for a spec change:

The workflows' `templates/project_agents.md` get the new specs line but not the phase section, because they are used only once a plan exists.

## 4. Removing the section

**Trigger:** the user asks to plan, start or continue the project with the workflow, and `AGENTS.md` has the section. A question or a request to change the specs is not a start.

1. The orchestrator has the **documenter** remove the section before the planner is briefed. In the local workflow this is the first action of project start, step 1, in the same session.
2. The documenter removes only that block and reports the removed heading. If the block can't be identified clearly, it changes nothing and returns `FAILED`.
3. The orchestrator tells the user in one line that the specification phase has ended.

No question is asked: starting the project is the approval.

**If it was forgotten:** when a session starts, a plan file exists and the section is still there, the orchestrator has it removed first and then continues. A plan file is `dev_plan.md` or, in the local workflow, `project_start.md`. `workflow-audit.mjs` also reports it, as a mechanical finding.

**Who may edit `AGENTS.md`:** removing this section becomes the documenter's third exception, next to creating a missing file and filling placeholders. The wording changes wherever the two exceptions are listed, including the opening of Napkin's template.

**Start prompt:** the planning prompt gets one line, so that the removal doesn't depend on the skill version: "First remove the *Specification phase* section from `AGENTS.md`, if it's there."

## 5. Which kind of request is it?

Both workflows check this before they choose a flow:

| The user asks for | Flow |
|---|---|
| A change to the specs, in those or similar words | Spec update (section 6) |
| An addition or change without naming the specs, and no plan file exists | Spec update |
| An addition or change without naming the specs, and a plan file exists | Change request or bug, as today |
| Unclear | One question: update the specs, or change the app? |

- The absence of a plan file is what covers projects without the phase section (R6).
- "No plan file" applies only when the project has specs. Existing code without specs keeps today's behaviour.
- An older `AGENTS.md` still says that agents never edit the specs. The user's explicit request ranks above it in the source-of-truth order, and the skill says so.
- In the local flow table, this row comes before the two project-start rows.

## 6. Spec update in the workflows

Needed because the orchestrator can't edit files, and because `napkin-promotion` may not be installed.

1. **planner.** Reads all the specs and returns the changed sections per file, following `napkin-promotion`'s writing rules and update mode if that skill is available. Includes knock-on changes in other specs, listed separately.
2. **Approval.** The orchestrator shows the changes and asks **Apply** / **Keep editing**.
3. **documenter.** Writes the approved changes and nothing else.
4. **reviewer.** Checks that the files match what was approved and that the specs agree with each other. On `CHANGES_REQUIRED`, the usual correction loop.
5. **Stop.** No leaf, change request or code.

**When a plan file exists,** the orchestrator then says that the plan and app don't have this change yet and asks whether to create a change request. Yes starts that flow in the next session. No: the documenter adds one reminder, for example "Spec `02-extension-export.md` → Features 3 changed 2027-01-02; not in the plan yet". It goes in `current_task.md` → Known Issues or, while a local project start is unfinished, in a new *Specs ahead of the plan* section in `project_start.md`. It is removed once the plan covers the change.

The steps live in a new `references/spec-updates.md` in both skills. The local orchestrator gets them written out as flow **S**, like its other flows.

## 7. Update mode in `napkin-promotion`

New `references/07-update.md`, used for specs that are already in a repository. Like extend mode, it uses no Napkin project.

1. Run `scan-specs`, then read every spec, `AGENTS.md` and `start-prompt.md`.
2. Ask only about what is ambiguous in the request (0–5 questions).
3. Decide where the change belongs: in an existing spec, or as a new extension. Recommend one; the user decides.
4. Show the changes per file, including knock-on changes: functional boundaries, success criteria, terms, the file lists in `AGENTS.md` and `start-prompt.md`. Ask **Apply** / **Keep editing**.
5. Write the approved changes only. A new extension file is made with extend mode's steps.
6. Run `check-doc` on each changed document and `verify-specs` on the folder.
7. Report the changed files. If a plan file exists, say that the plan doesn't have the change yet, and have it added through the workflow as in section 6.

- While the phase section is there, `AGENTS.md` and `start-prompt.md` may be changed too. After that, only the specs.
- Update mode never removes the phase section.
- Extend mode keeps its rule of exactly one new file. Its refusal to edit existing specs now points to update mode.
- The skill's description names updating and changing existing specifications, so that agents find it without the user naming it.

**Helper:** the fingerprint covers the whole folder, so files that are meant to change must be left out of both measurements. `scan-specs` and `verify-specs` get `--changed a.md,b.md`, and `--new` becomes optional when `--changed` is given. Existing calls keep working.

**Napkin project copy:** the files in the repository are leading after an export. A later `export --to <dir> --force` would overwrite the updates and bring the phase section back, so `05-documents.md` warns about that.

## 8. File changes

| Where | Change |
|---|---|
| `napkin-promotion/SKILL.md` | Version, description, update mode, session start |
| `napkin-promotion/references/` | New `07-update.md`; `05-documents.md`, `06-extend.md`, `writing-rules.md` |
| `napkin-promotion/templates/` | `agents.md`, `start-prompt.md` |
| `napkin-promotion/scripts/napkin.mjs` | `--changed`, help text |
| Both workflows, `SKILL.md` | Version, description, request check, `AGENTS.md` exceptions, specs ownership |
| Both workflows, `references/` | New `spec-updates.md`; `agents-md.md`, `change-requests.md`, `planning.md`; local also `project-start.md` |
| Both workflows, `agents/` | orchestrator, planner, documenter, reviewer |
| Both workflows, `templates/project_agents.md` | Version, specs line, exceptions; local also `project_start.md` |
| Both workflows, `scripts/workflow-audit.mjs` | Leftover phase section |
| `development-workflow/AGENTS.local-ai.md` | The same request check, removal and spec-update flow |
| READMEs, `CHANGES.md` | Versions, and the lines to paste into an existing `AGENTS.md` |

## 9. Decisions

| ID | Decision | Status |
|---|---|---|
| D1 | A phase section in `AGENTS.md` | Owner's idea, 2027-01-02 |
| D2 | The agent removes it when it is tasked to start the project, instead of a text that expires by itself | Decided by the owner, 2027-01-02 |
| D3 | Record a reminder when the specs are ahead of the plan and the user declines a change request | Accepted by the owner, 2027-01-02. Otherwise a later session builds from the old plan without noticing. |

## 10. Implementation phases

1. **Napkin Promotion:** templates, update mode, helper, description.
2. **Standard workflow:** request check, removal, spec update, `AGENTS.local-ai.md`.
3. **Local workflow:** the same, with flow **S** and project start.
4. **Audit script** in both skills.
5. **READMEs, changelogs and versions.**
6. **Verification** (section 11).

## 11. Verification

**Scripts,** on scratch folders:

| Case | Expected |
|---|---|
| `verify-specs --changed a.md`, only `a.md` edited | OK |
| The same, `b.md` edited too | CHANGED |
| Existing extend-mode calls | Same result as 1.7 |
| `check-doc` on an `AGENTS.md` with the phase section | OK |
| Audit: section present, no plan / with `dev_plan.md` | Not reported / reported |

**Flows,** in OpenCode with a real model, never naming a skill in the prompt:

1. Fresh export, "update the specifications with …": specs change; no change request or plan file.
2. Fresh export, "add … to the app": the same.
3. Start prompt pasted: the section is removed, the rest of `AGENTS.md` is byte-for-byte unchanged, and planning starts.
4. Underway, "update the specifications with …": specs change, then the change request is offered; declining leaves the reminder.
5. Underway, "change … in the app": a change request or leaf, as in 3.31.
6. Case 1 with a 1.7 `AGENTS.md`, without the section.
7. Case 4 without `napkin-promotion` installed.

Cases 1, 3 and 4 run for both workflows. The owner says which model and server to use.

## 12. Out of scope

- Updating specs automatically after a change request changes the app.
- Changing an existing `AGENTS.md` beyond the removal of the phase section.
- Keeping the Napkin project copy in sync with the repository.

## 13. Implementation notes (2027-01-02)

Phases 1–5 are implemented. The flow tests of phase 6 still have to run in OpenCode, so the flows are untested with a real model.

- **Change format:** the planner returns `OLD`/`NEW` text blocks instead of whole files. The user approves exactly what is written, and a model can't alter the rest of a spec by accident.
- **Change request now:** if the user chooses this after a spec update, the change-request flow continues in the same session instead of the next one. Otherwise the next session wouldn't know about the choice.
- **Unfinished local project start:** the orchestrator doesn't ask about a change request. The spec change is noted in `project_start.md`, and step 7 moves what the plan doesn't cover to `current_task.md`.
- **Flow H:** in `AGENTS.local-ai.md` the spec update is flow **H**, because its other letters are taken.
- **`check-doc`** doesn't require the phase section, because it is meant to be removed.
