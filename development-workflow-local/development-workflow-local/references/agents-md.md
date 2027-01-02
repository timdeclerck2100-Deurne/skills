# Creating a missing `AGENTS.md`

`AGENTS.md` holds the project's lasting decisions and rules. Normally the user supplies it. When a project has none, the agents create it once, **after** the plan files exist, because those hold most of what it needs.

The file records decisions; it doesn't make them. Everything in it comes from the user, the specs, the plan, the code or the template's fixed text.

## Who may change it

Only the user edits `AGENTS.md`, with three exceptions for the documenter:

1. creating it when it is missing (this file);
2. replacing a placeholder with a value the developer has run (**Placeholders**);
3. removing the *Specification phase* section when the project starts (`references/spec-updates.md`).

While that section is there, approved spec updates may change the file too. Otherwise an existing `AGENTS.md` is never replaced, rewritten or restructured.

## When it runs

At the start of a session, when `AGENTS.md` is missing from the project root and both `dev_plan.md` and `current_task.md` exist (and `project_start.md`, if there is one, says the project start is complete). This covers a newly planned project and one that is already underway.

- **A bug report or change request goes first.** This flow waits for the next session.
- **An unfinished leaf** keeps its Progress in `current_task.md` and resumes in the next session.
- **Another spelling** (`agents.md`, `Agents.md`) is not missing: ask the user to rename it to `AGENTS.md`, and stop until that's done.
- **The user says to skip it:** skip it for this session. If the user says the project should never have the file, the documenter records "No `AGENTS.md` (user's decision)" in `current_task.md` → Active Constraints, and this flow no longer runs.

The orchestrator tells the user in one line that it is doing this first. The flow takes the whole session; the next session starts the upcoming leaf with the file in place.

## Before the plan

When `AGENTS.md` is missing at planning time, the plan takes these choices from the first source that has them:

| Choice | Sources, in order |
|---|---|
| Risk level | user's words or specs → the skill's default |
| Network target | user's words or specs → for web apps, plain HTTP on a trusted LAN; not a networked app: none, and no question |
| Stack | user's words or specs → existing code → question |
| Live or paid services | user's words or specs → question, only if the app needs one |
| Design sources | the usual paths (`references/design.md` §1) → none |

The orchestrator confirms the risk level and, for an app used over a network, the network target with the questions tool, one decision per question, with the default as the recommended option. It skips what the user or the specs already answered. The answers go into `dev_plan.md`.

Until `AGENTS.md` exists, "matches `AGENTS.md`" in a checklist means "matches `dev_plan.md` and the user's answers".

**No specs either:** when `start-prompt.md` and the specs are missing too, there is nothing to plan from. The orchestrator tells the user which files it needs, names the `napkin-promotion` skill as a way to create them, and stops.

## The flow

1. **researcher**, only when the project has code. Reports the code facts named in **Where each section comes from**, with file paths, and any existing agent instruction files.
2. **planner.** Reads the plan files, the specs and the researcher's package. Returns the complete file, based on `templates/project_agents.md`, followed by its sources:

   ```text
   FILE: AGENTS.md
   <<<CONTENT
   <the complete file>
   CONTENT>>>

   SOURCES:
   - Risk level: dev_plan.md → Risk level
   - Test instance: package.json → scripts.dev; src/server/config.ts (DATA_DIR, PORT)
   CONFLICTS: <the plan says X, the code does Y> | NONE
   ```

3. **Questions.** Real gaps and conflicts come back as `QUESTION:` in `BLOCKERS`. The orchestrator asks them and the planner continues with the answers.
4. **documenter.** Checks that `AGENTS.md` still doesn't exist, then writes the text between the markers exactly as given. `SOURCES` and `CONFLICTS` are not part of the file.
5. **reviewer.** Gets the planner's complete answer and checks the file against the **Review checklist**. On `CHANGES_REQUIRED` the planner returns the complete corrected file, the documenter writes it and the reviewer checks only the fixes. After three rounds without approval, the orchestrator asks the user.
6. **Stop.** The orchestrator names the file and tells the user in a few lines: the risk level, the network target, defaults that were used, conflicts that were found and placeholders that are still open. From then on the user can edit the file.

There is no separate approval question: the user confirmed the decisions before the plan, and every other line has a source.

## Where each section comes from

| Section | Sources, in order |
|---|---|
| Opening paragraph | Template |
| Risk level | `dev_plan.md` → the skill's default |
| Network target | `dev_plan.md` → the skill's default for web apps |
| LLM integration, ComfyUI integration | Plan and specs; code: `src/lib/llm/`, the comfyui app module |
| Design sources | `design_contract.md` → files at the usual paths |
| Project sources | The spec files in the project |
| Project skills | Skills the plan names, plus those of a shared module in use |
| Environment | Plan; code: manifest and lock files |
| Execution scope | Template |
| Testing | `dev_plan.md` → Testing strategy; code: configuration and README; viewports from the specs or milestone files |
| Project verification commands | Code: commands that exist → placeholder, only for a command the plan says will exist |
| Project-specific rules | Specs, the user's permanent instructions, existing agent instruction files |

- **Leave out** every section and line that doesn't apply. Only Risk level and Testing → "How a result is checked" always stay.
- **Not every project is an app.** A Blender, document or script project may have no tests, build, server, network target or AI services. Then the file doesn't mention them. Never add a command, test setup or service just to fill in the template; write how the project's results are really checked.
- **Lasting facts and rules only.** No milestones, progress, architecture or known issues: those stay in the plan files.
- **Short:** at most about 80 lines, because agents read it every session.
- **Active Constraints** in `current_task.md` move to Project-specific rules only when the user made them permanent.
- **Existing agent instruction files** (e.g. `CLAUDE.md`): carry their project rules over, because some tools stop reading such a file once `AGENTS.md` exists next to it. Never change the original. A process rule in it that contradicts the skill is a `QUESTION:`.
- **Test tools and commands** in the template are the default for web apps. Replace them with what the plan or the code uses.
- **Services** are named with the setting that holds their address. Never write a key, token or password.

**When the plan and the code disagree:** for facts about how the app runs today (commands, ports, versions), use the code and list the difference under `CONFLICTS`. For anything the user decides (risk level, network target, stack), return a `QUESTION:`.

## Placeholders

A value that isn't known yet gets this placeholder, not a guess and not a question:

```text
<set when known: the test instance command>
```

- When the documenter closes a leaf that made the value real, it replaces the placeholder with the value from the developer's report. The developer must have run the command in that leaf.
- A placeholder is only for a value the plan says will exist. Something the project will never have gets no placeholder.
- The Test instance and verification commands, where the project has them, are filled in **before the first milestone's verification leaf starts**, because that leaf uses them.
- Replace only the placeholder. Change nothing else in the file.
- "Filled in during Foundation" and "Fill in during Foundation" in a file from Napkin Promotion count as the same placeholder. "Filled in by the user" stays with the user.

## Review checklist

- Every project-specific line has an entry in `SOURCES`, and that source says what the file says.
- Risk level and network target match `dev_plan.md`; nothing is stricter.
- Every command exists in the project, or is a placeholder for one the plan says will exist.
- Nothing is there only because the template has it: no tests, build, server, network or AI lines in a project without them.
- Testing says how this project's results are really checked.
- No process rules beyond the template's text.
- No milestones, progress, architecture description or known issues.
- No keys, tokens or passwords.
- Rules from existing agent instruction files are carried over or were asked as a question.
- At most about 80 lines; no sections that don't apply; no template hints left. The only open values are `<set when known: …>` placeholders; patterns such as `http://<LAN-IP>:<port>` and `<changed source files>` are normal text.
