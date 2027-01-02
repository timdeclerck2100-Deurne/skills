# Writing rules for all generated documents

- Plain, precise English. Requirements are testable statements about what the user can do or see.
- Generated text must not invent requirements beyond the idea, the answers, the name and the confirmed scope.
- Specs describe behaviour, not implementation. Beyond the confirmed stack: no file names, routes, schemas or library choices.
- Every scope feature appears in exactly one spec. Names and terms are consistent across all documents.
- The MVP's success criteria together prove that the core journey works end to end.
- Don't repeat the stack or platform text in extensions; reference the MVP instead.
- Describe failures as what the user sees and can do ("shows *failed* with **Retry**"). Use absolute words ("never", "always", "exactly once", "atomic") only for saved user data and security. Make no other guarantees beyond the risk level.
- Specs contain no process rules (evidence keeping, call budgets, test policies, approval steps); the `development-workflow` skill owns those.
- `AGENTS.md` contains exactly the sections of its template, filled in for this project, and no other process rules. It holds only project-specific rules (the fixed *Specification phase* section is the one exception), and leaves values the app can't know (server addresses, ports, test commands) as clearly marked placeholders.
- If the app makes its own LLM calls:
  - state sentence, word and item counts for the app's generated output as targets, never as hard limits ("about 3 sentences", "about 5 options"); the shared LLM module accepts ±30%, and up to ±60% with a warning. Use an exact item count only when the user really needs that number (e.g. a fixed number of slots in the UI);
  - never specify model settings (temperature, top_p, thinking on/off), max output tokens or thinking budgets: llama-server and the llm-module skill's shared LLM module own them;
  - describe a failed AI step as the user sees it: *failed* with **Retry**.

## Template mechanics

- Keep every `#` and `##` heading of the template, in the template's order, with the placeholders in the headings filled in. You may add `###` headings, and the body text between headings is free. `napkin check-doc` checks the headings.
- `<…>` in a template is a placeholder: replace it. Lines in parentheses, such as `(one line per extension)`, are instructions: follow them and remove them.
- In `AGENTS.md`, keep the `<filled in during Foundation …>` style placeholders for values the agent team fills in later.
- For a project with no extensions: the MVP's *Functional boundaries* says nothing was deferred, the start prompt lists only the MVP spec, and its milestone order is Foundation, MVP, MVP release gate, Final release verification.
