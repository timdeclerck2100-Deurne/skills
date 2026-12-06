# Step 4: Type, Stack & Scope (Blueprint)

Inputs: `idea.md`, `questions.md`, `names.md` (chosen name), `pitch.md`.

## Propose (one pass, all parts)

**App type:** one of **Standard web app**, **Desktop app**, **Game**, **Mobile app**, **CLI / tool**, **Other** (with a short label), plus a one-line reason.

**Tech stack**
- **Standard web app:** always `TypeScript, Node.js, Next.js, shadcn, SQLite`. This list is fixed and the user can't edit it. If the app uses AI, add `AI SDK v7+ with an OpenAI-compatible provider, through the development-workflow's shared LLM module`. Other needed libraries can be listed as `Addition:` lines, each with a reason.
- **Every other type:** propose a stack from the idea and answers. Give each layer a choice and a one-line reason. The user can edit every entry.

**Network target** (how users reach the app), with a one-line reason:
- Standard web apps and other browser-based apps default to: *plain HTTP on a trusted local network, reachable from any device on it with no configuration.*
- Other types get what fits the type (e.g. *runs locally, no network service*).
- Propose something else only when the idea or answers require it (e.g. internet access with HTTPS).

**Risk level** (what may fail and what must never be lost), with a one-line reason:
- The default is: *single user on a trusted network. A crash, restart or outage may fail a running task; the user retries it. Saved and completed user data is never lost. No cross-process coordination, exactly-once delivery or recovery protocols unless the specs require them.*
- Adjust it only when the idea or answers require it (several users, payments …).
- If the app uses an AI model, also state whether requests to a model server run one at a time. The default is *one at a time per server* (the shared LLM module's default), unless the questions or scope decided otherwise.

**Scope**
- **MVP:** the smallest version that delivers the **complete core journey end to end**, as a list of features (title + one sentence each), in journey order.
- **Extensions:** zero or more. Each has a title, a one-sentence purpose and its features. How many depends on the idea: a small idea may need none, and there's no upper limit. Each extension is a coherent theme that builds on the MVP and earlier extensions.
- Every feature comes from the idea or answers. Don't invent requirements.

Review the proposal, write `blueprint.md` with `Status: Draft`, run `napkin set <id> blueprint draft`, and show it to the user. Show the scope as an outline with numbered features (MVP 1–n, E1.1 …) so edits are easy to refer to.

## Editing

The user can edit by instruction, or by editing `blueprint.md` directly. Apply the change, save, and show the changed part.

- **App type change:** keep the current stack, network target, risk level and scope, and offer **Re-propose**, which proposes a new stack and network target for the new type (the scope stays).
- **Stack, network target, risk level:** editable as short text (except the fixed web stack).
- **Features:** rename, edit, delete, add, or move a feature between the MVP and any extension ("move MVP 4 to E2").
- **Extensions:** add, delete, rename, merge ("merge E2 into E1") and reorder ("move E3 up"). Renumber after every change.

## Confirm

Ask (questions tool) **Confirm scope** / **Keep editing**. On confirm:
1. Set `Status: Confirmed <date>` in `blueprint.md`, then run `napkin set <id> blueprint confirmed`.
2. Work out the package file names. Use `napkin slug "<chosen name>"` for the MVP and `napkin slug "<extension title>"` for each extension. Then run:
   `napkin plan-docs <id> 01-<name-slug>-mvp.md 02-extension-<slug>.md … AGENTS.md start-prompt.md`
3. Continue with `references/05-documents.md`.

## Changes after confirmation

The scope stays confirmed, but the affected documents must be marked:
- **Type, stack, network target or risk level:** save, then `napkin set <id> blueprint confirmed`. All documents are marked outdated.
- **Scope edit:** save, then `napkin changed <id> scope --docs <affected files>`. `references/outdated-rules.md` says which files a scope edit affects. If extensions were added, removed, renamed or reordered, run `plan-docs` again with the new file list.

Tell the user which documents are now outdated. Don't regenerate them unasked.
