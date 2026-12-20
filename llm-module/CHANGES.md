# Changes

Module versions 2.0.0–2.8.0 were released inside `development-workflow` (v3.x) and `development-workflow-local` (v2.x); their history is in those skills' `CHANGES.md` ("Shared LLM module v…" entries).

---

# 2.9.2 → 2.10.0 (grounding: decisions, not discussion)

## Why

Apps kept getting answers that invent facts about the existing situation, even after prompt rules telling the model to keep it as it is. One project's rewrite task shows the pattern. Asked to make a premise more intimate, the model wrote "longtime neighbours" and "their shared history" when the input had neither. The rendered prompt had three causes the rules didn't name:

- The system prompt said to keep the relationship history intact, which named content the input didn't contain.
- The user message carried earlier chat answers, the author's rejected candidate and an earlier suggestion. Each was labelled "not established" or "discussion only", and the model used them anyway.
- The same facts came in several labelled versions (unsaved, saved, released) with notes on where each came from.

The example input was ambiguous too ("reopen a stall"), so two reviews failed opposite readings of it. Rules 3, 10 and 11 pointed the right way, but none said what to do with information from different sources.

## What changed

Rule numbers 1–11 stay the same; new points are bullets under existing rules.

- **Rule 3:** *Decisions, not discussion.* Tasks that write or propose content get confirmed facts and confirmed answers only. Earlier chat turns, earlier model suggestions, rejected candidates and old drafts are not inputs. A rejected answer is kept out by a content rule, never by showing it to the model. *One reconciled set of facts:* code picks the version that applies and leaves out notes on where it came from. *Facts in words*, not internal notation.
- **Rule 9:** example inputs can be read only one way where they test what must stay. Rewrite and continuation tasks get one example that invites embellishment.
- **Rule 10:** for rewrites and continuations, *Grounded* checks every claim about the existing situation against the input that had to stay.
- **Rule 11:** *A label is not a filter:* an input labelled to be ignored or distrusted is not sent. *Keep and change are separate inputs*, and the system prompt names only what the inputs contain. Adds a second Bad/Good example (rewrite task).
- **`templates/app-ts/README.md`:** a four-point input checklist under "Adding an AI task".
- **`SKILL.md`:** the short forms of rules 3 and 11.
- **Code:** only `LLM_MODULE_VERSION` changes. No API or behaviour change.

## Migrating from 2.9.x

1. Copy the skill-owned files again as `templates/app-ts/README.md` says ("To update the module later"); only `config.ts` changes. Run `npx vitest run test/llm-module.test.ts test/llm-tools.test.ts`.
2. Review each AI task that writes or proposes content against the new points in rules 3 and 11: render one prompt with `renderPrompt` and look for chat history, rejected or earlier suggestions, labelled "not canon / discussion only" inputs, several versions of the same facts, and system-prompt rules about content the inputs don't have.
3. For each task you change: fix ambiguous examples, add an embellishment example to rewrite tasks (rule 9), run the prompt check and review the samples (rule 10).

---

# 2.9.1 → 2.9.2 (percent-encoded credentials)

## Why

The credential check knew two forms of an API key or `protectedStrings` entry: the literal text and `encodeURIComponent(secret)`. For a key of letters, digits and hyphens these are the same, so the key with every character written as `%HH` was not recognised. A project integrating the module found that such an answer went into the repair request. The gap was wider than that report: one encoded character, or lower-case hex (`%2f` for `/`), was enough, and a prose or chat answer with other text around the encoded key was returned as a normal answer. All versions with the check have this defect.

## What changed

- **`stream-guard.ts`:** the stream guard, the final check and the check of decoded values compare per character: each one literal or as the `%HH` of its UTF-8 bytes, in any mix and either hex case, also combined with JSON escapes (final check). Text that only resembles a credential is still a normal answer.
- **Streaming:** the guard holds back text only while it could be the start of a credential. It used to hold back a fixed number of characters (the length of the longest credential), so streamed text now appears sooner.
- **Tests:** `test/llm-module.test.ts` covers full, partial, upper- and lower-case encoding, credentials with a `%` or a non-ASCII character, splits inside an escape, and harmless percent text.
- **Lint:** `prompts.ts` no longer trips ESLint's recommended `no-control-regex` rule, so an app needs no exception for it. Rendered prompts are the same; only a NUL character in a prompt file is now dropped, as it already was in values.
- **Not covered:** other encodings (double percent-encoding, base64, HTML entities, reversed or spaced-out text). The check is preventive: the module never puts a credential into a prompt.
- **No API change.**

## Migrating from 2.8.0 – 2.9.1

Copy the skill-owned files again as `templates/app-ts/README.md` says ("To update the module later"), then run `npx vitest run test/llm-module.test.ts test/llm-tools.test.ts`. No app code changes are needed. An app test that expects streamed text in chunks of a certain size may need an update.

---

# 2.9.0 → 2.9.1 (chat `done` and JSON-escaped credentials)

## Why

`streamChatTask(…).done` resolved for a normally finished answer that contained a protected credential (API key or `protectedStrings`) written with JSON escapes (e.g. `\u0073k-…`). The final check found it only after `done` had settled, so `onRejected` reported the answer as rejected while the app saved it as completed. Found by a project integrating the module; 2.8.0 has the same defect. `runTask` was not affected.

## What changed

- **`tasks.ts`:** the final credential check runs before `done` settles, with or without an `onRejected` hook. `done` now rejects with `LlmError('invalid')`, agreeing with `onRejected`. There is still no repair and no raw output.
- **Tests:** `test/llm-module.test.ts` covers the escaped form in one chunk, split across chunks and in a cut-off answer, and an answer with harmless escapes.
- **Documentation:** the module README said a JSON-escaped credential is never streamed on. It is recognised only at the end of the answer, so the escaped text can already have reached `onDelta` or the chat stream. Apps clear the shown text when the task or `done` rejects.
- **No API change.**

## Migrating from 2.8.0 or 2.9.0

Copy the skill-owned files again as `templates/app-ts/README.md` says ("To update the module later"), then run `npx vitest run test/llm-module.test.ts test/llm-tools.test.ts`. Recommended for every app that uses `streamChatTask`. No app code changes are needed when the app already saves a reply only after `done` resolves.

---

# 2.8.0 → 2.9.0 (first release as its own skill)

## Why

The module lived in two identical copies, one in each development workflow, with nothing checking that they stayed equal. The comfyui app module also depends on it. It now has one home, and the skill version and module version are the same number.

## What changed

- **New skill `llm-module`:** `SKILL.md`, `references/llm.md` (the shared module, shared tools, rules 1–11 and tests, moved from the workflows' `references/llm.md` with the same rule numbers), `templates/app-ts/` (the module, moved from the workflows' `templates/local-llm/`), `scripts/build-manifest.mjs`.
- **`src/lib/llm/MANIFEST.json` (new):** the sha256 of every skill-owned file (`src/lib/llm/**`, `scripts/llm-prompt-check.ts`, `test/llm-*.test.ts`, `prompts/_tool-*.md`, `test/prompt-examples/_tool-*/`), so an audit can verify a project copy without the skill's path. Hashes are taken over the text with CRLF as LF and trailing whitespace trimmed.
- **Header comments** in `config.ts` and `index.ts` name the llm-module skill; `LLM_MODULE_VERSION = '2.9.0'`.
- **Rules 9–11** name the output folder `.tmp/<run>/` instead of `.tmp/<leaf>/`, so they read the same with or without a workflow. The development workflows map `<run>` to the leaf id.
- **No API or behaviour change.**

## Migrating from 2.8.0

Nothing is required. The development-workflow audit accepts 2.8.0 copies from either workflow through frozen 2.8.0 hashes. To move to 2.9.0, copy `templates/app-ts/` again as its README says (every line except `src/ai/tasks.ts`), then run `npx vitest run test/llm-module.test.ts test/llm-tools.test.ts`.
