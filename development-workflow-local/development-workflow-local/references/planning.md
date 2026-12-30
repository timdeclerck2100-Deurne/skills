# Planning

## Goal

A plan good enough that a fresh developer with a 120k context can implement the next leaf from `AGENTS.md`, `current_task.md` and the milestone entry, without redesigning anything. Not more detailed than that. The project start (`references/project-start.md`) plans every milestone up front; later planning is for splits and change requests.

## Small leaves

Every leaf is **S**. A leaf is S when all of these hold:

- **One slice:** after it, one thing works end to end that didn't before. One goal sentence, without "and".
- **2–4 acceptance criteria**, each observable (a test or a check can show it).
- **At most about 5 source files** created or changed, plus their tests. Name the likely files.
- **One area:** one feature, page, API route group or module, not several.
- **No open design decision:** the approach follows from the plan, `dev_plan.md` and existing code. If a decision is open, it's settled during planning (architect), not inside the leaf.
- **Fits one developer session:** the developer reads the leaf, those files and their direct neighbours, writes the change and tests, and runs focused checks, well inside 120k tokens.

A leaf that breaks one of these is split along its natural seam (data → API → UI, or one feature per leaf). Don't split below a working slice: "create the types" alone is not a leaf.

Simplify, verification, release-gate and audit leaves are S too. When a milestone has so much code that its simplify or verification leaf would not fit one session, the milestone is too big: split the milestone (up to about 12 implementation leaves each).

## Designing to the risk level

Before proposing durable state, background workers, queues, locks, retries or recovery, check what the spec and risk level actually require. For the default risk level: saved data survives a restart; a job interrupted by a crash ends as failed and can be retried. That needs a status column and a startup step that marks unfinished jobs failed, not receipts, reservations, leases or reconciliation. If the spec seems to require more, quote the spec line in the plan.

Plans contain no process rules: no evidence rules, budgets, custody checks or test policies.

## What each leaf needs

- Goal (one sentence), size `S`, dependencies.
- Acceptance criteria: 2–4, observable.
- Likely files (best guess; the developer confirms).
- Non-goals, only where scope creep is likely.
- Extra verification only if needed (e.g. "browser check: drag-and-drop reorder at 1920×1080").
- **Screens** (only with a design contract): the screen IDs the leaf owns from the screen map (at most about 2), the contract primitives it uses, and any other leaf's screen it touches (re-compared). A leaf with Screens counts its comparison as part of fitting one session.

The plan states *what* and *why*; the developer decides *how* after reading the code.

## Testing strategy (in `dev_plan.md`)

List only checks that can actually run here and that fit the project (skill → Checks follow the project). Start with **how a result is checked**. For a project without an app or tests that may be the whole strategy; never plan a test setup only to have one. For an app:

- Focused command per leaf and full-suite command; which tests are integration tests (`test/integration/`).
- The Test instance command: the app's normal start command with a separate data directory and port.
- Which criteria need a Chrome DevTools MCP browser check, and the viewports from `AGENTS.md`.
- With a design contract: comparison viewports and device modes per device class, and where the comparison dataset lives (`references/design.md` §4–§6).
- Coverage: milestone = changed files >= 75%; release gate = application code >= 75%.
- Live services from `AGENTS.md`: one smoke run per feature at verification.
- Extra checks and which milestone runs each.

If a check the user wants can't run here, say so during planning and agree on an alternative.

## Verification checklist (per milestone)

Written in the milestone file's `M<n>.V` entry and not extended later. Write only the items the project can have; without an app, the first item is producing the milestone's result from the real project files and checking it:

- Run it like the user (`references/testing.md`).
- Prompt checks (`scripts/llm-prompt-check.ts <tasks>`) and content review for AI tasks the milestone added or changed (the llm-module skill's `references/llm.md` rules 9–10).
- Full suite + coverage of changed files.
- Browser checks: which pages, at which viewports.
- Live checks: which features get one smoke run.
- Extra checks flagged for this milestone, if any.
- With a design contract, last: the page-for-page comparison of every screen the milestone owns (`references/design.md` §5–§6).

It must fit one developer session. When the page-for-page comparison alone would not fit, it gets its own S leaves after `M<n>.V` (`M<n>.V2`, `M<n>.V3`, …, a fixed set of screens each), the last of which is the milestone's final activity.

## Leaf split (during implementation)

When a developer returns `BLOCKED` because a leaf is too big: first cut what the risk level doesn't require; then split the rest into S leaves (`M<n>.<x>a`, `M<n>.<x>b`, …) with criteria and dependencies, keeping completed work. Return the milestone file's complete new content in the planner's file format. The documenter writes it, then the reviewer checks it; corrections go back to the planner until approved. More than two splits in one milestone: review the milestone's remaining leaves before splitting again.
