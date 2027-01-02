# Step 5: Documents (Promoted)

Read before writing any document:
- `templates/` — the four templates. Generated documents follow them **exactly**.
- `references/writing-rules.md` — rules that apply to every document.

## Package

| File | Content | Template |
|---|---|---|
| `01-<name-slug>-mvp.md` | MVP specification | `mvp.md` |
| `02-extension-<slug>.md`, `03-…` | One spec per extension, in scope order | `extension.md` |
| `AGENTS.md` | Project rules for the agent team | `agents.md` |
| `start-prompt.md` | Planning-session prompt + continue prompt | `start-prompt.md` |

The file list comes from `napkin status <id>` (set by `plan-docs` at scope confirmation). In `AGENTS.md`, replace `<workflow-version>` with the output of `napkin workflow-version`, and keep the *Specification phase* section word for word.

## Context per document

Every document gets: the idea, the answers, the chosen name and marketing copy, the type and stack, and the confirmed scope (`idea.md`, `questions.md`, `names.md`, `pitch.md`, `blueprint.md`). On top of that:
- **Extension specs** also get the MVP spec, plus a short summary of the earlier extension specs: title, purpose and feature titles.
- **`AGENTS.md`** works from the type, stack, network target, risk level and spec file list.
- **`start-prompt.md`** works from the file list and each spec's title and one-line purpose.

If the context is getting long, you may write each document with a sub-agent. Give it the inputs above, the template and the writing rules. If you do, review its output yourself before saving.

## Generate documents

Write in this order: MVP spec → each extension spec → `AGENTS.md` → `start-prompt.md` (last, because it lists the other files).

Generate only documents that are **missing, failed or not-generated**. Keep completed ones, including outdated ones, which the user regenerates on request.

For each document:
1. `napkin doc <id> <file> generating`. Tell the user which file you're writing.
2. Write it to `docs/<file>` using its template, the context and the writing rules.
3. **Format check:** `napkin check-doc <project-folder>/docs/<file>`. If headings are missing or unfilled, fix the document **once**, then check again. If they're still missing, keep the document and record the warning: `--warn "missing: ## Data; …"`.
4. **Content review:** reread it against the writing rules (no invented requirements, every scope feature in exactly one spec, testable requirements, consistent terms). Fix what fails.
5. `napkin version <id> docs/<file> generated`, then `napkin doc <id> <file> done [--warn "…"]`.

**Failures and waiting:** if a document can't be written, `napkin doc <id> <file> failed`.
- If the MVP spec failed, all extension specs wait. If an extension spec failed, the later extension specs wait. Set them to `waiting` and tell the user "waiting for `<file>`".
- `AGENTS.md` and `start-prompt.md` don't wait: they use the confirmed scope.
- **Retry** a failed document on its own. After a successful retry, continue the waiting documents in the same run.

**Cancel:** if the user stops the run, discard the partial document and set it to `not-generated`. Documents not started stay `not-generated`, and completed ones stay. A later **Generate documents** picks up only what's missing.

After the run, show the package as a list: file, state, and any format warning or outdated reason.

## Review and editing

- **View:** show or summarise a document on request. The file on disk is the source of truth.
- **Edit:** the user may edit `docs/<file>` themselves or ask you to. At the end of an edit session, run `napkin version <id> docs/<file> edited`. A new version of the MVP or an extension spec automatically marks later extension specs outdated. Report it.
- **Regenerate** a single document, with optional feedback ("more detail on data", "fewer requirements in feature 3"). Same steps as generation. The previous version stays in history.
- **History / Restore:** `napkin history <id> docs/<file>` lists up to 20 versions with time and source (*generated*, *edited*, *restored*). `napkin restore <id> docs/<file> <n>` makes an earlier version current.
- **Name changed:** the MVP file name follows the name. Before you regenerate, run `plan-docs` again with `01-<new-name-slug>-mvp.md` in place of the old name. The old file stays in `docs/` but is no longer exported.
- **Outdated** documents: show what changed upstream (the reason in `napkin status`) and offer **Regenerate** or **Mark as current** (`napkin current <id> <file>`).

## Export

- **One document:** give the path, or print its content when the user wants to copy it.
- **All:** `napkin export <id>` writes `<slug>-plan.zip` in the project folder with the files under their package names. `napkin export <id> --to <dir>` copies them into a repository folder instead. It skips existing files unless you pass `--force`; ask the user before using it. After an export, the files in the repository are the leading ones: `--force` overwrites spec updates made there and puts the *Specification phase* section back in `AGENTS.md`, also in a project that has already started. Say so when you ask.
- Exports always use the current version. The helper lists outdated documents, format warnings and missing documents first. Tell the user, but don't block the export.

Finish by telling the user the next move: start their coding agent in the target repository and paste the planning-session part of `start-prompt.md`. Mention that until then they can simply ask for changes to the specs in that repository (update mode).
