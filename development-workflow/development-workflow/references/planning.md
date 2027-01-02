# Planning

## Goal

A plan good enough that a fresh developer can implement the next leaf from `AGENTS.md`, `current_task.md` and the milestone entry, without redesigning anything major. Not more detailed than that.

## Steps

If `AGENTS.md` has a *Specification phase* section, the documenter removes it first (`references/spec-updates.md`).

1. **Constraints.** The orchestrator asks the user (questions tool) only about decisions that materially change implementation: goal and non-goals, platform, stack, persistence, integrations, design requirements, test tools actually available, the **risk level** if the default in the skill doesn't fit, and the **network target** (default for web apps: plain HTTP on a trusted LAN). One decision per question, in plain language (skill → Asking the user). Don't invent requirements. Without an `AGENTS.md`, use `references/agents-md.md` → Before the plan for these choices; the file itself is created after the plan.
2. **Design contract** (only when design sources exist). If `AGENTS.md` → Design sources names a design document or visual reference, or one exists at the usual paths (`references/design.md` §1), the planner builds the design contract (`references/design.md` §2) before breaking down leaves: screen map, measures, components, device rules, interpretations, and one `QUESTION:` per conflict. The documenter writes `design_contract.md`; it is reviewed with the plan.
3. **`dev_plan.md`.** Overview, goals and non-goals, risk level, architecture, important contracts, testing strategy, milestone list. Keep it short; it's read often.
4. **Milestones.** Each one is a coherent delivery stage that leaves the product working. The last milestone is final release verification.
5. **Leaves.** Break the first one or two milestones into leaves using `templates/milestone.md`. With a design contract, every screen in its screen map gets an owning leaf (listed in the leaf's **Screens** field), and an art-led or data-heavy reference gets an early comparison-dataset leaf (`references/design.md` §4). Give later milestones only an outcome, rough scope and spec references; they're broken down when they become next, using what has actually been built. Each implementation milestone ends with its simplify leaf and its verification leaf, with the verification checklist written out.
6. **Plan review.** One reviewer pass. If rejected, the planner fixes it and the reviewer checks those fixes.
7. **Initialize** `current_task.md` with the first leaf.

The planner returns content; the **documenter** writes every planning file (`dev_plan.md`, milestone files, `current_task.md`). The orchestrator never writes them.

## Designing to the risk level

Before proposing durable state, background workers, queues, locks, retries or recovery, check what the spec and risk level actually require. For the default risk level that is: saved data survives a restart; a job interrupted by a crash or outage ends as failed and can be retried. That needs a status column and a startup step that marks unfinished jobs failed, not receipts, reservations, leases or reconciliation. If the spec seems to require more, quote the spec line in the plan.

Plans don't contain process rules: no evidence-preservation rules, call budgets, custody checks or test policies. Those live in `AGENTS.md` and this skill.

## Sizing leaves

- A leaf is a **vertical, testable slice**: after it, something works end to end that didn't before. Avoid "create the interfaces now, wire them up later" leaves; they produce speculative abstractions.
- Aim for S and M leaves that one developer session can finish. Split L leaves when there's a natural seam; don't split below a meaningful slice just to make leaves smaller.
- Fewer, larger leaves are cheaper than many tiny ones: each leaf has fixed review and bookkeeping overhead.
- A leaf that keeps turning out larger than planned usually carries more machinery than needed. Cut first, then split (skill → Close the leaf).

## What each leaf needs

- Goal (one sentence), size (S/M/L), dependencies.
- Acceptance criteria: observable behaviour, ideally 2–5.
- Non-goals, only where scope creep is likely.
- Extra verification only if needed (e.g. "browser check: drag-and-drop reorder at 390×844 and 1920×1080").
- **Screens** (only with a design contract): the screen IDs the leaf owns from the screen map, and the contract primitives it uses. A leaf that touches an owned screen of another leaf lists it too, so it gets re-compared.

Leave file lists and step-by-step implementation to the developer unless a decision really must be made up front. The plan states *what* and *why*; the developer decides *how* after reading the code.

## Testing strategy (in `dev_plan.md`)

List only checks that can actually run in this environment and that fit the project (skill → Checks follow the project). Start with **how a result is checked**. For a project without an app or tests that may be the whole strategy; never plan a test setup only to have one. For an app:

- Focused command per leaf and full-suite command; which tests are integration tests (`test/integration/`).
- The Test instance command: the app's normal start command with a separate data directory and port.
- Which criteria need a Chrome DevTools MCP browser check, and the viewport list from the spec.
- With a design contract: the comparison viewports and device modes per device class, and where the comparison dataset lives (`references/design.md` §4–§6).
- Coverage tool and scope (milestone: changed files; release: application code), threshold 75%.
- Extra checks (performance, security, resolutions) and **which milestone** runs each. Don't run them every milestone by default.

If a check the user wants can't run here (e.g. a real phone, a live service that isn't reachable), say so during planning and agree on an alternative. Don't put it in the plan as a gate that will block later.

## Verification checklist (per milestone)

Written in the milestone file's `M<n>.V` entry when the milestone is broken down, and not extended during verification. Write only the items the project can have; without an app, the first item is producing the milestone's result from the real project files and checking it:

- Run it like the user (`references/testing.md`).
- Prompt checks (`scripts/llm-prompt-check.ts <tasks>`) and content review for AI tasks the milestone added or changed (the llm-module skill's `references/llm.md` rules 9–10).
- Full suite + coverage of changed files.
- Browser checks: which pages, at which viewports (from `AGENTS.md`).
- Live checks: which features get one smoke run.
- Extra checks flagged for this milestone, if any.
- With a design contract, last: the page-for-page comparison of every screen the milestone owns at its contract viewports (`references/design.md` §5–§6).

Aim for a checklist one developer session can finish.

## Plan review checklist

- Each leaf is a testable slice with clear acceptance criteria.
- Dependencies are in the right order; nothing obvious is missing.
- No speculative architecture: layers, plugin systems, config options or abstractions without a current need.
- No safeguards beyond the risk level; anything stricter quotes the spec line that requires it.
- AI tasks (when the app calls a model): model access is the shared LLM module, copied by a leaf in the first milestone that needs it; a table per task with input facts, output (schema or prose), targets with the accepted range, and what code does after the response; spec rules about AI output split into "asked" and "enforced in code"; sentence, word and item counts as targets (accepted ±30%, warning ±60%), exact only with the spec line that needs it (`references/llm.md`).
- Fits the network target: for LAN, the first milestone includes LAN serving, the `lan-safe` helper, the lint rule and the LAN integration test (`references/lan.md`); no HTTPS-only or loopback-only design.
- The testing strategy and verification checklists are runnable, proportionate and fit the project (no tests, build, server or services added only for the workflow), and run against the real app (no harnesses or copies).
- No process rules smuggled into plan or milestone files.
- With design sources: the design contract exists and is checkable (every measure has a value or range, a tolerance and a source); every screen in the map has exactly one owning leaf; screens are only combined where a design source allows it or the user decided; every conflict is resolved by the user, not by the planner; the verification checklist ends with the page-for-page comparison.
