# Napkin Promotion — skill

*Your napkin idea, promoted to a real plan.* A single skill for **OpenCode** and **Claude Code**, laid out like the `development-workflow` skill.

You describe an idea, answer multiple-choice questions, pick a name and pitch, and confirm the scope. You get back an `AGENTS.md`, a start prompt, an MVP spec and one spec per extension, ready for the `development-workflow` skill.

```
napkin-promotion/
  SKILL.md                    flow, ground rules, helper CLI, session start
  references/
    01-idea.md … 05-documents.md   one procedure per step
    06-extend.md              extend mode: one new extension spec for existing specs
    07-update.md              update mode: change specs that are already in a repository
    project-files.md          folder layout + result file formats
    outdated-rules.md         what becomes outdated when something changes
    writing-rules.md          rules for every generated document
  templates/                  start-prompt, mvp, extension, agents
  scripts/napkin.mjs          state, outdated marking, name + heading checks, versions, export
```

## Install

Copy the `napkin-promotion` folder into the skills folder that OpenCode and Claude Code share. If you installed the earlier five-skill version, delete `napkin-questions`, `napkin-name-pitch`, `napkin-blueprint` and `napkin-documents`, and replace `napkin-promotion`.

You need Node 18 or newer. The script has no other dependencies. Projects are stored in `~/napkin-projects/`; set `NAPKIN_HOME` to use a different folder.

**OpenCode:** run the skill with an agent that can edit files, run `node` and use the `question` tool, such as the build agent. Don't run it with the orchestrator. Since projects live outside the repository, OpenCode asks for `external_directory` access unless you allow it or point `NAPKIN_HOME` inside the working folder.

## Start

- Claude Code: `/napkin-promotion <your idea>` (or a path to an idea `.md` file)
- OpenCode: `Use the napkin-promotion skill: <your idea>`
- Extend existing specs: `/napkin-promotion extend <spec-folder>` (OpenCode: `Use the napkin-promotion skill to add an extension to the specs in <spec-folder>`). Creates only `NN-extension-<slug>.md`; every other file stays untouched, and the helper verifies that before it reports done. The lines for `AGENTS.md` and `start-prompt.md` are shown in the chat for you to add yourself.
- Update existing specs: in the project's repository, just ask, e.g. "update the specifications with CSV export". You see the changes per file and approve them before anything is written. No change request, plan or code is created.
- Later: "list my napkin projects", "continue <project>", "new name round", "regenerate the MVP spec with more detail on data", "export to ~/code/my-app".

## Settings

```bash
node <skills>/napkin-promotion/scripts/napkin.mjs banned list      # add <w> | remove <w> | reset
node <skills>/napkin-promotion/scripts/napkin.mjs workflow-version 3.11
```

See `CHANGES.md` for what changed (latest: 1.8, update mode for existing specs and a *Specification phase* section in `AGENTS.md`).
