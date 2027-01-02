# Change Requests and Bugs

For changes to the app or its plan. A request to change the **specs**, or any change before a plan exists, is a spec update instead (`references/spec-updates.md`).

When the new leaves cover a "specs ahead of the plan" reminder, the documenter removes that reminder in the same step.

## Small change or bug

Fits the current architecture and touches one area:

1. The planner writes it as one or more S leaves (`references/planning.md` → Small leaves) under the relevant milestone (or a maintenance milestone), e.g. `M4.6`, with acceptance criteria. For a bug, one criterion is a test that reproduces it. The documenter adds them; a reviewer checks them once.
2. Make it the current leaf when it's next in priority.
3. Run it through the normal leaf flow.

A bug fix restores the intended behaviour at the project's risk level. It doesn't add a new class of safeguard; if one seems needed, that's a change request the user decides on.

## Large change

Crosses milestones, changes core contracts or the data model, or needs a migration. The planner writes `changes/CR-<id>.md` from `templates/change_request.md` (only S leaves; above about 12 leaves, split the CR into consecutive parts), the documenter writes it, a reviewer checks it, the planner fixes until approved (same loop as a project-start step), then the documenter adds its leaves to the plan.

A change request that would raise the risk level (stronger guarantees than `AGENTS.md` states) says so in one plain sentence, so the user can decide on that alone.

## Design sources added or changed

When a design document or visual reference appears, or its sha256 no longer matches `design_contract.md` (the design tool regenerated it), that is a change request. The planner builds or re-derives the affected contract sections (`references/design.md` §2), maps every new or changed screen to an owning leaf, and plans the leaves that bring existing screens in line. Conflicts with the specs, `AGENTS.md` or earlier user decisions are one question each. Until it is approved, work continues on the existing contract.

## Code vs. history

- **History files** are append-only: record what a change supersedes; don't rewrite past entries. Exception: the user may ask to condense history; the originals then move to `history/archive/`, which agents don't read.
- **Code** is not: when a change replaces old behaviour, remove the old code and its tests. Don't keep compatibility shims, feature flags or deprecated paths for internal, unreleased code unless the change request asks for them.
- Update `dev_plan.md` or milestone files when the change alters architecture or sequencing.
