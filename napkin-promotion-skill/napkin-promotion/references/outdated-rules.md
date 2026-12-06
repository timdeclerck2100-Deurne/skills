# Outdated results (spec §12)

| When this changes… | …these become outdated | Helper call |
|---|---|---|
| Idea | Questions, Name & Pitch, Type/Stack/Scope, Documents | `set <id> idea done` |
| Answers, or questions added/removed/replaced | Name & Pitch, Type/Stack/Scope, Documents | `set <id> questions done\|draft\|skipped` |
| Chosen name | Marketing copy, Documents | `set-name <id> "<Name>"` |
| Marketing copy | Documents | `set <id> pitch done` |
| App type, stack, network target or risk level | Documents | `set <id> blueprint confirmed` (or `draft`) |
| Scope, after confirmation | The affected documents | `changed <id> scope --docs <files>` |
| MVP or extension spec content (a new saved version: generation, restore or end of an edit session) | Later extension specs | automatic in `version` / `restore` |

- Only results that already exist get marked. A step that is still empty is skipped.
- Outdated results keep their content. Show the *Outdated* badge with the reason and offer **Regenerate**.
- **Mark as current** keeps an outdated result as it is: `current <id> <step-or-file>`.
- Nothing regenerates automatically.

**Which documents a scope edit affects:**
- Feature added, edited or deleted in the MVP → the MVP spec.
- Feature edited in an extension → that extension spec.
- Feature moved → both specs involved, plus the MVP spec when the feature moves to or from it (its *Functional boundaries* lists moved features).
- Extension added, deleted, renamed, merged or reordered → every spec involved, plus `AGENTS.md` and `start-prompt.md`, since both list the files. Run `plan-docs` again with the new file list.
- When in doubt, include the document.
