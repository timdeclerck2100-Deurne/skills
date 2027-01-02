```markdown
# Start prompt — <Name> (planning session)

Plan **<Name>** using the `development-workflow` skill. This session is planning only: create the plan, get it reviewed, then stop. Don't write application code yet.

First remove the whole *Specification phase* section from `AGENTS.md`, if it's there: this prompt starts the project. Change nothing else in that file.

Then read `AGENTS.md`. It holds the risk level, network target, project skills, environment and testing rules; it wins over the plan.

## Specifications
These files are the requirements; they win over the plan. Reference their sections from `dev_plan.md` and the milestone files instead of copying text across.
- `01-<slug>-mvp.md` — <purpose in one line>
- `02-extension-<slug>.md` — <purpose in one line>
  (one line per extension)

## Milestone order
1. Foundation — <web: the app runs with its normal start commands, reachable at its LAN address with no configuration (references/lan.md), and can run on a separate data folder and port for testing (fill in AGENTS.md → Test instance)> <the stack's base setup; if the app uses an AI model: copy the shared LLM module unchanged from the llm-module skill's `templates/app-ts/` (its README), with `test/llm-module.test.ts` and the self-check prompt check passing; no model access of its own>
2. MVP
3. MVP release gate
4. Extension 1 — <title>
   (one per extension)
N. Final release verification

## Planning rules
- Break only Foundation and MVP into leaves now. Later milestones get an outcome and rough scope; they're broken down when they become next.
- Leaves are vertical slices that work end to end, sized S/M/L. Prefer fewer, larger leaves over many tiny ones.
- Design to the risk level in `AGENTS.md`. Anything stricter quotes the spec line that requires it.
- Build only what the current milestone's spec requires. Don't add schema fields, abstractions or extension points for later milestones.
- No features beyond the specs.

## Before planning
Ask me (questions tool) about anything ambiguous or contradictory that would change the architecture or milestone order. Don't ask about details that can be settled when the relevant leaf comes up.

## When done
Stop and give me:
- the milestones, and the leaves of Foundation and MVP;
- decisions you made that I should check;
- spec requirements that can't be verified here, and what you propose instead;
- anything in `AGENTS.md` that needs filling in or correcting (I edit that file).

---

# Continue prompt — every later session
Continue **<Name>** with the `development-workflow` skill: do the current leaf in `current_task.md`, then stop.
```

With no extensions, the milestone order is Foundation, MVP, MVP release gate, Final release verification. Number the final milestone with its real number (e.g. `6. Final release verification`), not `N.`.
