---
name: napkin-promotion
description: Turns an app idea into a ready-to-build planning package for the development-workflow skill (AGENTS.md, start prompt, MVP spec, extension specs) through five steps - Idea, Questions, Name & Pitch, Type/Stack/Scope, Documents. Also has an extend mode that adds one new extension spec to an existing MVP/extension spec set without touching any existing file, and an update mode that changes existing specs in a repository. Use when the user wants to plan a new app from an idea, "promote a napkin idea", update, change or add something to existing specifications (also when they name no skill, e.g. "update the specifications with …"), add a new extension spec to existing specs, or list, continue, duplicate, rename, delete or export a Napkin project, or regenerate, edit or restore one of its results.
metadata:
  version: "1.8"
---

# Napkin Promotion

*Your napkin idea, promoted to a real plan.*

The user describes an idea, answers a few multiple-choice questions, picks a name and pitch, and confirms the scope. They receive an `AGENTS.md`, a start prompt, an MVP spec and as many extension specs as the idea needs, written so an agent team using the `development-workflow` skill can start planning immediately.

This file holds the flow and the rules for every step. Each step's procedure lives in `references/`. Read a step's file when the project reaches that step, and don't load files for steps you aren't working on.

## Flow

| # | Step | Rank | Read | Result file(s) |
|---|---|---|---|---|
| 1 | Idea | Napkin | `references/01-idea.md` | `idea.md` |
| 2 | Questions | Sketch | `references/02-questions.md` | `questions.md` |
| 3 | Name & Pitch | Pitch | `references/03-name-pitch.md` | `names.md`, `pitch.md` |
| 4 | Type, Stack & Scope | Blueprint | `references/04-blueprint.md` | `blueprint.md` |
| 5 | Documents | Promoted | `references/05-documents.md` (+ `templates/`, `references/writing-rules.md`) | `docs/*.md`, export |

**Extend mode** is separate from the five steps: it adds **one new extension spec** to an existing set of specs and changes nothing else. It has no Napkin project and follows `references/06-extend.md` only (plus `templates/extension.md` and `references/writing-rules.md`).

**Update mode** is also separate: it changes specs that are **already in a repository**, after the user approves the changes. It has no Napkin project and follows `references/07-update.md`.

Always applicable (to the five steps):
- `references/project-files.md`: the project folder layout and the format of every result file. Read it before you write any project file.
- `references/outdated-rules.md`: what becomes outdated when something changes.

Use the rank names when you tell the user where the project stands ("Your idea is now a **Sketch**").

## Ground rules (all steps)

1. **AI proposes, the user decides.** Nothing you generate becomes part of the project until the user selects, confirms or keeps it. Show the proposal, ask, then save.
2. **Steps run in order.** The user can always go back to an earlier step.
3. **Save as soon as a result is confirmed or edited**, then record it with the helper (`napkin set …`). The user's own input (idea, answers, edits) is written to disk before any generation starts, so it's never lost.
4. **No silent overwrites.** Changing an earlier step marks the existing later results *outdated*; the helper does this. Never regenerate an outdated result unless the user asks. Offer **Regenerate** or **Mark as current** (`napkin current <id> <item>`).
5. **Ask with the questions tool**: `question` in OpenCode, `AskUserQuestion` in Claude Code. Ask one decision per question, in plain language with short option labels. Users can always type their own answer. If the tool limits how many questions or options fit in one call (Claude Code allows 4 of each), split into batches.
6. **Generated counts are targets.** Sentence and word counts in generated text are targets with about 30% leeway either way, not hard cut-offs. Character limits, name rules and template headings are hard rules.
7. **Review before you show.** Check every generated result once against its step's rules before you present it: grounded in the idea and answers, nothing invented, counts near their targets. Fix what fails. The user should never be the first to notice an unusable result.
8. **Cancelling:** if the user interrupts or cancels a generation, discard the partial result. Never save it.
9. **One step at a time.** Finish or pause the current step before you start another. Don't generate results for later steps ahead of time.

## Helper CLI

All project state goes through one dependency-free Node script (Node 18+) in this skill's folder:

```bash
node <this-skill-dir>/scripts/napkin.mjs <command> …
```

The `references/` files write `napkin` as shorthand for this command. Run `napkin help` for the full list. Projects live in `$NAPKIN_HOME` (default `~/napkin-projects/`). That folder's `settings.json` holds the banned name words and the development-workflow version written into `AGENTS.md`.

| Need | Command |
|---|---|
| Projects home | `napkin list` |
| New project | `napkin new "<first words of the idea>"` → prints id + folder |
| Where a project stands | `napkin status <id>` |
| Save a step result | `napkin set <id> <idea\|questions\|name\|pitch\|blueprint> <status>` |
| Choose a name | `napkin set-name <id> "<Name>"` |
| Finer-grained change | `napkin changed <id> scope --docs a.md,b.md` |
| Keep an outdated result | `napkin current <id> <step or doc file>` |
| Rename / duplicate / delete | `napkin rename <id> "<title>"`, `napkin duplicate <id>`, `napkin delete <id> --yes` |
| Documents | `plan-docs`, `doc`, `check-doc`, `version`, `history`, `restore`, `export` (see step 5) |
| Names and settings | `check-names`, `banned …`, `workflow-version`, `slug` |
| Extend and update mode (read-only scan, verify) | `scan-specs <dir> [--title "<Title>"] [--changed a.md,b.md]`, `verify-specs <dir> <fingerprint> [--new <file>] [--changed a.md,b.md]` |

`set` clears the step's own *outdated* mark and marks the existing later results outdated. Results that don't exist yet are left alone, so it's always safe to call `set` after a save. Never edit `napkin.json` by hand.

## Starting a session

**No idea given:** run `napkin list`.
- **Projects exist:** show the table. Ask (questions tool) whether to **open** one, start a **new project**, or **rename / duplicate / delete** one. Confirm a delete with a separate question before you run `delete --yes`.
- **No projects:** explain in two sentences what the user will get (an `AGENTS.md`, a start prompt, an MVP spec and extension specs for the development-workflow skill). Then ask for the idea (**Start with an idea**).

**Idea given in the message (or a path to a file with one):** start a new project right away and follow `references/01-idea.md`.

**Extend an existing plan:** the user asks to add an extension to existing specs (e.g. `/napkin-promotion extend <spec-folder>`, or "add an extension spec to the specs in ~/code/my-app"). Follow `references/06-extend.md` and nothing else. Its hard rules win over everything in this file: exactly one new file, every existing file read-only, no Napkin project. If no folder is given, ask for it.

**Update existing specs:** the user asks to change or add something and the working folder (or the folder they name) holds the exported specs (`NN-<slug>-mvp.md`, `NN-extension-<slug>.md`). Follow `references/07-update.md`. Don't run `napkin list` and don't start a new project. To change a document of a Napkin project that wasn't exported yet, open that project instead.

**Opening a project:** run `napkin status <id>`. Report the current step and rank in one line, plus any *Outdated* items with their reasons. Then continue at the current step, or at the step the user asks for.

## Going back and outdated results

- The user may jump to any earlier step. Read that step's reference and work there.
- When you open a step whose result is outdated, show the reason first ("Outdated: Answers or questions changed after this was generated"). Then ask whether to **Regenerate** it, **Mark as current** (keep it as is), or edit it by hand.
- Never cascade by hand, and never regenerate in bulk unasked. The helper marks; the user decides.

## Out of scope

Mention these only if the user asks:
- the web UI, model settings, request queue and temperatures (the agent running this skill *is* the model);
- trademark or domain checks on names;
- application code. The output is the planning package only.

## Finishing

When the package is complete, run `napkin export <id>`. It writes `<slug>-plan.zip` in the project folder. `napkin export <id> --to <repo-dir>` copies the files into a new repository instead. Then tell the user the next move: start their coding agent in that repository and paste the planning-session part of `start-prompt.md`.
