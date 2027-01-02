# Spec updates and the specification phase

The specs say what to build, and the user owns them. Agents change them **only when the user asks for a spec change**. Such a request results in changed specs: no change request, leaf, plan or code.

## Which kind of request is it?

Check this before you choose any other flow. A **plan file** is `dev_plan.md` or `project_start.md`. The **specs** are the files in `AGENTS.md` → Project sources, or files named like `01-<name>-mvp.md` and `02-extension-<name>.md`.

| The user asks for | Do |
|---|---|
| A change to the specs, in those or similar words ("update the specifications with …", "add this to the MVP spec") | Spec update |
| An addition or change without naming the specs; specs exist and there is no plan file | Spec update: the specs are all there is to change |
| An addition or change without naming the specs; a plan file exists | Bug or change request (`references/change-requests.md`) |
| To plan, start or continue the project | The normal flow, after **The specification phase** below |
| Still unclear | Ask one question: update the specs, or change the app? |

An older `AGENTS.md` may say that agents never edit the specs. The user's explicit request ranks above it.

## The specification phase

`AGENTS.md` from Napkin Promotion has a `## Specification phase` section while the project hasn't been started. It lets agents update the specs, `AGENTS.md` and `start-prompt.md`, and keeps them from planning or building.

**Starting the project ends the phase.** When the user asks to plan, start or continue the project and the section is there:

1. The orchestrator has the **documenter** remove it, before the planner is briefed for project start, step 1.
2. The documenter deletes from the line `## Specification phase` up to, but not including, the next line that starts with `## `. Nothing else in the file changes. If it can't find that block clearly, it changes nothing and returns `FAILED`.
3. The orchestrator tells the user in one line that the specification phase has ended, and goes on in the same session.

Don't ask for approval: starting the project is the approval. A question or a spec update doesn't start the project, so the section stays.

**Forgotten:** if a plan file exists and the section is still there, have it removed first in the same way, whatever the session is for.

## The flow

The orchestrator's flow **S** has the exact steps. One session, no code.

1. **planner.** Reads every spec in full and returns the changes in the format below. When the `napkin-promotion` skill is available, it loads it and follows `references/07-update.md` steps 2–4 and `references/writing-rules.md` there for the content; this file decides who asks and who writes. Without it, follow the style and headings of the existing specs.
   - Testable requirements about what the user can see or do; no implementation, nothing the user didn't ask for, and every feature in exactly one spec.
   - **Knock-on changes** are included and marked: boundaries that exclude or defer the change, success criteria, data, dependencies and terms in the same and other specs.
   - A conflict with an existing requirement, or a real choice between an existing spec and a new extension spec, is a `QUESTION:`.
   - `AGENTS.md` and `start-prompt.md` may be included only while `AGENTS.md` has the *Specification phase* section. Otherwise the planner lists the lines the user may want to change there as a note.
2. **Approval.** The orchestrator shows the user the changes per file and asks with the questions tool: **Apply** / **Keep editing**. Nothing is written before **Apply**. On **Keep editing**, the planner continues with the user's remarks.
3. **documenter.** Applies the approved changes exactly.
4. **reviewer.** Checks the **Review checklist**. On `CHANGES_REQUIRED` the planner returns corrections in the same format. A correction that changes what the user approved goes back to step 2. After three rounds without approval, the orchestrator asks the user.
5. **The plan**, only when a plan file exists: see below.
6. **Stop.** Tell the user which spec files changed, one line each.

### Change format

One block per changed part. `OLD` is copied exactly from the file and occurs there once.

```text
FILE: 01-app-mvp.md
CHANGE: <one line> | KNOCK-ON: <one line>
<<<OLD
<the exact current text>
OLD>>>
<<<NEW
<the new text>
NEW>>>
```

A new extension spec is returned complete:

```text
FILE: 03-extension-export.md
<<<CONTENT
<the complete file>
CONTENT>>>
```

If an `OLD` text isn't found exactly once, or a new file already exists, the documenter writes nothing at all and returns `FAILED` with the reason.

## When the specs are ahead of the plan

The plan and the app don't have the change yet. Tell the user so.

- **The project start isn't complete yet** (`project_start.md` exists and "Project start complete" is not "Yes"): don't ask. The documenter adds the reminder to `project_start.md` → Specs ahead of the plan. Steps that are still open read the new specs anyway. At step 7 the documenter moves the lines that the approved plan files don't cover to `current_task.md` → Known Issues, and the orchestrator names them to the user.
- **Otherwise** ask one question: create a change request for it now, or later?
  - **Now:** continue with the change-request flow in this session, based on the changed spec sections. Implementation starts in a later session.
  - **Later:** the documenter adds one row to `current_task.md` → Known Issues, e.g. "Spec `02-extension-export.md` → Features 3 changed <date>; not in the plan yet".

The documenter removes the reminder when a change request or leaves that cover it are added to the plan.

## Review checklist

- The files contain exactly the approved changes; no other file changed (`git diff --stat` when the project uses git).
- The request is fully covered, and nothing was added to it.
- The specs agree with each other: boundaries, success criteria, data, terms; every feature is in one spec.
- Requirements are testable and describe behaviour. Headings are intact.
- No change request, leaf, plan or code was made for it in this flow.
