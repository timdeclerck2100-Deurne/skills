# Step 1: Idea (Napkin)

1. Run `napkin new "<first words>"`, then write the idea **verbatim** to `idea.md`. The idea can be anything from one sentence to a long pasted Markdown document; keep its structure. If the user gave a file path, copy that file's content.
2. Tell the user the character count. Above 20,000 characters, add one quiet note that long ideas can be heavy for some models. Never shorten or summarise the idea silently. The hard limit is 100,000 characters: above that, ask the user to trim it.
3. Run `napkin set <id> idea done`.
4. **Continue** with `references/02-questions.md` and generate the clarifying questions.

**Editing the idea later:** update `idea.md`, then run `napkin set <id> idea done`. This marks Questions, Name & Pitch, Type/Stack/Scope and Documents as outdated. Tell the user which ones were marked, and don't regenerate anything.
