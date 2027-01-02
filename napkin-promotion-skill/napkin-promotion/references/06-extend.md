# Extend mode: one new extension spec for an existing plan

Use this when the user already has an MVP spec (and maybe extension specs) and wants **one new extension spec** added. Example: `/napkin-promotion extend ~/code/my-app`.

## Hard rules

1. **Create exactly one file:** `NN-extension-<slug>.md` in the user's spec folder. Nothing else.
2. **Existing files are read-only.** Never edit, reformat, rename, move or delete any existing file: not the MVP spec, other extension specs, `AGENTS.md`, `start-prompt.md`, or anything else in the folder or repository. This holds even when an existing spec looks wrong or out of date. Mention the issue to the user instead.
3. **No other files anywhere.** No Napkin project in `$NAPKIN_HOME`, no drafts, notes, backups or exports. Don't run `new`, `set`, `set-name`, `plan-docs`, `doc`, `version`, `export`, `banned add/remove` or `workflow-version <v>`. The only helper commands allowed in this mode are `scan-specs`, `slug`, `check-doc` and `verify-specs`.
4. **Changes to existing behaviour go in the new spec only.** If the new extension changes what earlier features do, describe that in the new spec's *Changes to existing behaviour* section. Never patch the earlier spec.
5. If the user asks for something outside this mode (editing an existing spec, updating `AGENTS.md`), say that extend mode only creates the new spec. Offer update mode (`references/07-update.md`) for the rest.
6. The ground rules in `SKILL.md` still apply: AI proposes and the user decides, the questions tool, counts as targets, review before you show.

Everything gathered during this mode (questions, answers, the proposal) lives in the conversation only.

## Procedure

### 1. Scan and read

1. Run `napkin scan-specs <spec-dir>`. It lists the MVP spec, the existing extensions, the app name and the next file and extension numbers. If it finds no MVP spec, stop and tell the user that extend mode needs one.
2. Read the MVP spec and every existing extension spec **in full**. Also read `AGENTS.md` if it's in the folder, for the app type, stack, risk level and whether the app uses AI. Read these files only.
3. Give the user a short summary: the app name, a one-line purpose for the MVP, and one line per existing extension (number, title, one-line purpose). If `scan-specs` printed warnings (several MVP specs, numbering gaps), ask the user how to handle them before continuing.

### 2. The new extension's idea

If the user hasn't described the new extension yet, ask for it in one question. Accept anything from one sentence to a pasted document.

### 3. Clarifying questions (2–5)

Ask 2–5 multiple-choice questions about what is **ambiguous in the new extension only**. Use the rules from `references/02-questions.md`, with these changes:
- Never re-ask what the existing specs or `AGENTS.md` already settle (users, platform, stack, network target, risk level).
- Never ask about the tech stack or model settings.
- Do ask about how the new extension interacts with existing features, when that's unclear.

You may skip the questions when the description is already unambiguous. Say that you're skipping them.

### 4. Propose the extension

Propose:
- a **title**;
- a one-sentence **purpose**;
- the **features** (title + one sentence each);
- what it **depends on** (the MVP and/or specific earlier extensions);
- **changes to existing behaviour** (or "None");
- what it still **leaves out**.

Check the proposal against the existing specs:
- **No overlap.** If a proposed feature already exists in the MVP or an earlier extension, drop it and say where it lives.
- **Deferred items.** If an earlier spec's *Functional boundaries* defers something to "Extension <next number>", or to a later extension that doesn't exist yet, tell the user. They may want the new extension to cover it.
- **Consistent terms.** Use the existing specs' names for features, entities and screens.
- **Scope.** Include nothing beyond the user's description and answers.

Show the proposal, let the user edit it, then ask (questions tool) **Write the spec** / **Keep editing**.

### 5. Write the one new file

1. Run `napkin scan-specs <spec-dir> --title "<Title>"`. It prints the target file name, whether that name is free, the H1 heading to use, and a **fingerprint** of the folder. Keep the fingerprint. If the target already exists, choose a different title with the user. Never overwrite.
2. Write the target file using `templates/extension.md` and `references/writing-rules.md`:
   - Use the H1 that `scan-specs` printed (`# <Name> — Extension <n>: <Title>`).
   - In *Platform*, reference the actual MVP file name: `Same as the MVP: see \`<mvp file>\` → Platform and technology.`
   - Requirements are testable and describe behaviour, not implementation. Follow the existing specs' style.
3. Run `napkin check-doc <spec-dir>/<target>`. If headings are missing, fix **the new file** once and check again. If they're still missing, keep the file and tell the user which headings are missing.
4. Review the content against the writing rules and the proposal the user confirmed. Fix only the new file.
5. Run `napkin verify-specs <spec-dir> <fingerprint> --new <target>`.
   - **OK:** go on.
   - **CHANGED:** stop. Tell the user that something else in the folder changed since the scan, and suggest `git status` / `git diff`. Don't try to repair it.

**Cancel:** if the user cancels before the file is complete, delete **only** the new target file, if you created it, and nothing else.

### 6. Report

Tell the user:
- the new file's name and path, and its title and purpose in one line;
- any format warnings;
- that you changed nothing else (`verify-specs` confirmed it).

Then show, **as text in the chat only, never written to any file**, the lines the user may want to add themselves:
- `AGENTS.md` → *Project sources*: `` - `NN-extension-<slug>.md` — Extension <n> ``
- `start-prompt.md` → *Specifications*: `` - `NN-extension-<slug>.md` — <purpose in one line> ``
- `start-prompt.md` → *Milestone order*: `Extension <n> — <Title>`, placed before *Final release verification*.

If a development-workflow plan already exists for this app, the agent team adds the extension to the plan through its normal change-request handling. Mention this in one line.
