# Update mode: change specs that are already in a repository

Use this when the user wants to add to or change the specifications of an existing plan. Examples: "update the specifications with CSV export", "change the login in the MVP spec", or just "add a dark theme" in a project that only has specs.

The result is changed specs. Never write a change request, plan or code in this mode.

## Hard rules

1. **Nothing is written before the user approves it.** Approval covers exactly the changes you showed.
2. **Change only the approved files**, and in those files only the approved text. Don't reformat, reorder or "improve" anything else.
3. **Files you may change:** the MVP spec and the extension specs. Also `AGENTS.md` and `start-prompt.md`, but only while `AGENTS.md` has a *Specification phase* section. Without that section, show the lines the user may want to change in those two files as text in the chat.
4. **Never remove the *Specification phase* section.** The development workflow does that when the project starts.
5. **No Napkin project:** don't run `new`, `set`, `plan-docs`, `doc`, `version` or `export`. The helper commands for this mode are `scan-specs`, `slug`, `check-doc` and `verify-specs`.
6. The ground rules in `SKILL.md` still apply: AI proposes and the user decides, the questions tool, counts as targets, review before you show.

## Procedure

### 1. Read

1. Run `napkin scan-specs <spec-dir>`. If it finds no MVP spec, ask the user which files are the specifications.
2. Read every spec **in full**, plus `AGENTS.md` and `start-prompt.md` if they exist.
3. Check whether the project has started: `dev_plan.md` or `project_start.md` exists. Keep this for step 6.

### 2. Clarify (0–5 questions)

Ask only what is ambiguous in the request and changes the result, using the rules from `references/02-questions.md`. Never re-ask what the specs or `AGENTS.md` settle.

### 3. Decide where it belongs

- **In an existing spec:** it changes or completes a feature that spec already has, or it's a small addition to that feature's area.
- **As a new extension:** it's a coherent set of features the MVP works without.

If it clearly belongs in an existing spec, go on. If a new extension fits better, ask the user (questions tool), with your recommendation first. For a new extension, follow `references/06-extend.md` steps 3–5 for the new file, then continue here with step 4 for the other files.

### 4. Propose

Work out all the changes before you show them:

- **The change itself**, as testable requirements in the style of the existing spec (`references/writing-rules.md`).
- **Knock-on changes** in the same and other specs: *Functional boundaries* that defer or exclude it, *Success criteria* that must cover it, *Data*, *Depends on*, *Changes to existing behaviour*, and terms used elsewhere.
- **Conflicts:** when the request contradicts an existing requirement, name both and ask which one stays.
- **`AGENTS.md` and `start-prompt.md`** (when rule 3 allows it): file lists, one-line purposes, milestone order, and stack, risk level or network target if the user changed those.

Every feature stays in exactly one spec. Add nothing the user didn't ask for.

Show the changes per file, with the old and new text of each changed part; mark the knock-on changes. Then ask (questions tool) **Apply** / **Keep editing**.

### 5. Write and check

1. Run `napkin scan-specs <spec-dir> --changed <file,file>` with the approved files that are in that folder. Keep the **fingerprint**; it covers every other file there.
2. Write the approved changes.
3. Run `napkin check-doc <file>` on each changed document. Fix a heading you broke. A heading that was already missing before your change is only reported.
4. Run `napkin verify-specs <spec-dir> <fingerprint> --changed <file,file>`, with `--new <file>` as well if you created an extension after the scan.
   - **OK:** go on.
   - **CHANGED:** stop and tell the user that another file in the folder changed since the scan. Don't try to repair it.
5. Reread the changed specs once: does everything match what was approved, and do the specs agree with each other?

If a check needs a change the user didn't approve, show it and ask again.

### 6. Report

Name the changed files with one line each, and any format warnings.

If the project has already started (step 1.3), add that the plan and the app don't have this change yet, and that the user can ask the development workflow for a change request to add it. Don't create one yourself.

**Cancel:** if the user cancels before **Apply**, nothing was written. After that, tell them which files already changed.
