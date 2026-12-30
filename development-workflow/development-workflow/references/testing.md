# Testing

Tests prove the acceptance criteria and protect against regressions. They're also the slowest part of the loop, so run the smallest set that gives that confidence, and run it once.

**Not every project has tests.** This file describes the checks for an app. A project without an app, tests or services (e.g. a Blender project) uses "How a result is checked" from `AGENTS.md` at the same moments: the changed result per leaf, the milestone's results at verification, everything once at the final release. The rules for re-running, the results ledger and honest reporting still apply. Never add a test setup only to satisfy this file.

## When each level runs

| Level | Who | What | Coverage |
|---|---|---|---|
| Leaf (focused) | Developer | `npx vitest related --run <changed source files>` + lint + typecheck | No |
| Review | Reviewer | Reads the developer's results; at most one targeted test to check a claim | No |
| Browser check (only when a criterion needs it) | Developer / designer | Chrome DevTools MCP flow at the named viewports | No |
| Simplify leaf | Developer | Focused tests for the changed files + lint + typecheck | No |
| Milestone verification | Developer | The milestone's fixed checklist: full suite once, browser/live checks it names | >= 75% of milestone's changed files |
| Final release | Developer | Full suite, build, release checks | >= 75% overall application code |

Never report a test as passing that wasn't run. A pass on code that hasn't changed since is still a pass.

All checks run against the real code (skill → Test the real app). A check on a copy, a harness or a replaced API is reported as not run.

## Re-running

**A check that passed stays valid until code it covers changes.** After a fix:

- re-run the check that failed;
- re-run `vitest related --run <files the fix changed>`, plus lint and typecheck;
- re-run a browser check only if the fix changed that page or its components, and only at the viewports that failed or that the change can affect (layout/CSS changes: all listed viewports for that page); with a design contract, a fix that changes a compared screen re-compares that screen at its contract viewports;
- re-run a live check only if the fix changed the code path it exercises.

Everything else keeps its earlier result. Don't re-run the full suite "to be sure", and don't re-run because a new session or agent can't remember: that's what the results ledger is for.

**Results ledger.** In a verification leaf, and in any leaf that runs more than a few checks, keep `.tmp/<leaf>/results.md`: one line per check with result, date and the files it covers. A new session reads it instead of starting over. It's a working file, not evidence: keep it short.

## Writing tests

- At least one test per acceptance criterion, testing behaviour through the public interface.
- Edge cases only for inputs that can actually reach the code. Don't test impossible states, and don't test failure handling the risk level doesn't require.
- Prefer a few behaviour-level tests over many tests of internal helpers that need heavy mocking. Mock only real boundaries (network, time, storage, randomness).
- Don't design production code around testability (extra injection points, interfaces with one implementation) unless the test can't be written otherwise.
- Delete or update tests that become obsolete; don't keep them passing with workarounds. When code is removed, remove its tests.
- Tests import the production modules they test. Never copy production code into a test, a fixture or a helper, and never test a re-implementation of it.

## Speed

Targets: a focused run finishes in **under a minute**, the full suite in **a few minutes**. When the suite drifts past that, log a Known Issue and plan a test-speed leaf; don't raise timeouts or add workers to hide it.

- **Unit tests are fast by construction.** No real child processes, servers, Python runners, sleeps or real timers. Use fake timers, in-memory or per-test temporary databases (for SQLite: `:memory:` or a temp file with `PRAGMA synchronous=OFF`, `journal_mode=MEMORY`), and stubbed HTTP (for the model: `createLlmStub` from the shared LLM module).
- **Integration tests are few.** Tests that need real processes, a built app or real disk durability go in `test/integration/`, one per important flow, and run at milestone verification, not on every leaf.
- **Environment.** Vitest runs in `node` or `jsdom` only; no Vitest browser mode, no Playwright. Behaviour that needs a real browser is covered by browser checks (below), not by the test suite.
- **Focused runs.** `vitest related --run <files>` runs only tests that import the changed files. `vitest --changed --run` is an alternative when working against git.
- **Coverage** only at milestone and release levels. Scope it with `--coverage.include` to the milestone's changed files. If it's short, add tests for untested behaviour, not for lines.
- **Output.** Write full logs to `.tmp/test-logs/` so agents read a summary, not thousands of lines; read the log only for failures. Use a reporter that names failing tests (`AGENTS.md` may set which), and take pass/fail counts from the log, not from a wrapper's exit status.
- **Cleanup.** Test runs delete the temporary directories and databases they create.

## Browser checks (Chrome DevTools MCP)

Use the Chrome DevTools MCP server instead of Vitest browser mode or Playwright for anything jsdom can't show: real layout and responsive behaviour, viewport sizes, real input and focus, media playback, console errors, network calls, and performance.

**When:** only when a leaf's acceptance criteria or `Extra verification` field asks for one, in milestone verification for the checks its checklist names, and for every leaf with **Screens** when a design contract exists. Not by default on every leaf.

**Who:** the developer runs them, and the designer when it is doing UI work. The reviewer may repeat one specific check to confirm a doubt.

**How:**

1. Start the project's own app from the project root with the Test instance command in `AGENTS.md` (normal start command plus a separate data directory and port), in the background, and note the URL and its PID. No source copies, separate installs, custom harness servers or replaced API routes. External services are stubbed only by pointing the app's endpoint setting at a stub server, unless the plan says live services are available. Test data is created through the app's UI or API, not by writing fixtures straight into a database.
2. Open a new page **at the app's LAN address** (`http://<LAN-IP>:<port>`, never `localhost`) when the network target is LAN, and run the flow the criterion describes: navigate, click, fill, wait for the result.
3. For responsive criteria, resize or emulate each viewport listed and check the layout: no horizontal scroll, controls reachable, text width readable.
4. Check the console for errors and the network for failed or unexpected requests (e.g. the browser calling a backend directly).
5. Save one screenshot per page per viewport to `.tmp/browser-checks/<leaf>/<viewport>-<page>.png`.
   For design comparisons, also capture the reference baselines and read the computed styles the contract's measures name, as `references/design.md` §6 describes (same CSS viewport and device mode for app and reference; device emulation for widths below the browser's minimum window size).
6. Close the pages you opened and stop the dev server you started (by its PID), also when the check fails. Never close pages or browsers you didn't open, and never use `pkill`/`killall`.

Tool names differ between versions of the Chrome DevTools MCP server (e.g. `navigate_page`, `resize_page`/`emulate`, `click`, `fill`, `take_snapshot`, `take_screenshot`, `list_console_messages`, `list_network_requests`, `performance_start_trace`); use what the server exposes.

**Scope:** check the pages and viewports the criterion or checklist names. Don't multiply them into matrices (every state × theme × viewport) unless the spec explicitly asks. **Design exception:** with a design contract, the named set for comparisons is the leaf's (or milestone's) owned screens × the viewports their devices require in the contract; states are checked only on the screens that own them.

**Reporting:** one line per check in `VALIDATION`: page, viewports, flow, result, console/network findings. Report a check as failed or not run rather than inferring a pass from code.

## Run it like the user

Every verification checklist starts with this smoke check, because it catches the blockers a user hits in the first minute (start command, ports, LAN access, file watchers, migrations on a real database):

1. Start the app exactly as the README says, dev mode and built/production mode, changing only the Test instance data directory and port. When the network target is LAN, open it through the machine's LAN address, not localhost, and run the LAN integration test (`references/lan.md`).
2. Create, save and reopen one thing; use the milestone's main flow once; reload; check the console for errors.
3. Stop what you started.

If it fails, that's a code defect, even when every other check passes.

## Live checks

When `AGENTS.md` lists live services, live checks are a short smoke test at milestone verification: one run per feature the checklist names. A service that's down is reported as "not run" and doesn't block the milestone unless the user says it must. Live checks need no budgets, ledgers or provenance records.

## Prompt checks

When the app calls a language model, unit tests stub its HTTP boundary (the llm-module skill's `references/llm.md` → Tests), so they can't show whether prompts work. At milestone verification the developer runs the llm-module skill's `references/llm.md` rule 9 with the shared script, against the live model through the app's own module:

```text
npx tsx scripts/llm-prompt-check.ts <task> [<task> …] --out .tmp/M<n>.V
```

It appends one line per task to `.tmp/M<n>.V/results.md` (valid first try, with warnings, after repair, failed, slowest response time) and saves one sample per task in `.tmp/M<n>.V/samples/`. This is a quality signal, not a flaky test: don't re-run until it passes. Results with warnings are passes.

Validity isn't quality. Read each sample and review it against the llm-module skill's `references/llm.md` rule 10; replace the `content:` placeholder in the task's ledger line with `content: pass` or the failed items. Small variations in length, wording or order within the bands are not defects. "Run it like the user" for an app whose main output is generated content ends by reading that final output, not only confirming it was saved.

## Failures

Classify before fixing: code defect, test defect, environment/tooling, external dependency, or flaky.

- **Code or test defect:** fix it and re-run as described in Re-running.
- **Environment/tooling:** record it; if it prevents a required check, report `BLOCKED` with the exact error.
- **Flaky** — fails, then passes on one rerun with no change; this includes timeouts that only happen under full-suite load:
  1. Spend one short attempt on an obvious cause (timing, shared state, order dependence, slow setup).
  2. If not fixed, quarantine it: `test.skip` with a comment `// QUARANTINED: KI-<n>`, plus a Known Issues row in `current_task.md`. Quarantine is the expected step, not a weakening of the suite.
  3. Quarantined tests don't block intermediate milestones. They must be fixed or explicitly accepted by the user before the final release.
- **Pre-existing failure unrelated to the leaf:** record it in Known Issues and continue. Fix it in its own leaf.

Don't run diagnostic campaigns (repeated full runs, tracing, timing instrumentation) inside a leaf. If a failure needs one, stop and propose it as its own leaf.
