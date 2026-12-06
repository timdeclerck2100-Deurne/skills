# Step 3: Name & Pitch (Pitch)

Inputs: `idea.md`, `questions.md` (answers), and `names.md` (earlier rounds and shortlist).

## Name rounds

A round has **8 name options**. Each option has:
- the **name**: 1–3 words, or a single coined word, under 25 characters;
- a **style tag**: *pun*, *portmanteau*, *wordplay*, *absurd*, *mascot*, *metaphor* or *coined word*;
- **one line** on why it fits the app.

**What a good name is:** creative, unique, memorable and **funny or playful**, and clearly connected to what the app does or who it's for. It's easy to say and spell, and it doesn't copy a well-known brand. Each round mixes **at least four different style tags**.

**Banned words.** Run `napkin banned list` to get the current list (the user edits it with `banned add/remove/reset`). A word counts even inside compound words, case-insensitive: "IdeaForge", "PlanSmith" and "Brainify" are all out. Keep the list in mind while you invent names.

**Making a round:**
1. Brainstorm about 12 candidates that follow the rules above.
2. Run `napkin check-names <id> "Name 1" "Name 2" …`. It drops names with banned words, names of 25+ characters, names over 3 words, repeats of any earlier name in this project, and duplicates within the list.
3. From the KEEP results, pick 8 that mix at least four style tags. If fewer than 8 survive, brainstorm replacements and check again, at most **two extra attempts**. If you still have fewer than 8, show what you have and say so.
4. Write the round at the top of the rounds in `names.md`: `## Round N — <date> · new round` or `· more like "<Name>"`.

**Showing a round:** use a table with the columns #, Name, Style, Why it fits. Mark shortlisted names with ★ and the chosen name with ✔. Add one line saying that the app doesn't check trademarks or domain names.

Then ask (questions tool) what to do next. Where the tool fits enough options, list the names as options. Otherwise offer the actions and let the user type numbers:
- **Choose** a name;
- **Shortlist** names (★). Favourites stay visible across rounds in `## Shortlist`;
- **More like this** on a name: a new round in the same style and spirit;
- **New round**: 8 fresh options. Earlier rounds stay in `names.md`; when you show them, collapse older rounds to a one-line summary;
- **Own name**: the user types a name. Run `napkin check-names <id> --typed "<Name>"`. Problems are only **warnings** for typed names: mention them and allow the name. Record it under `## Own names`.

**Choosing:** set `Chosen: **<Name>**` in `names.md`, then run `napkin set-name <id> "<Name>"`. If a different name was chosen before, the marketing copy and documents are marked outdated; tell the user.

## Marketing copy (pitch.md)

Write it only when the user asks (**Generate pitch**), and only after a name is chosen. Never start it automatically.

- **Tagline:** about 10 words at most.
- **Short description:** 1–2 sentences, at most 300 characters.
- **Marketing description:** 4–8 sentences, at most 2,500 characters, written for prospective users. It covers their problem or need, the app's distinctive value, the key benefit and the outcome.
- Use the chosen name. Ground everything in the idea and the answers: no invented features, claims, numbers, hype, guarantees or unsupported superlatives.

Review the draft against these rules, show all three fields, and ask whether to keep, edit or regenerate them. When the user keeps or edits the copy: write `pitch.md`, run `napkin version <id> pitch.md generated` (or `edited`), then `napkin set <id> pitch done`.

- **Edit:** the user can change any field directly. Save, `version … edited`, `set … pitch done`.
- **Regenerate with feedback:** take an optional instruction ("more playful", "shorter"). The previous version is already in history, so it can be restored.
- **Restore:** `napkin history <id> pitch.md`, then `napkin restore <id> pitch.md <n>`, then `napkin set <id> pitch done`.
- **Outdated** (the name changed): show the reason and offer **Regenerate** or **Mark as current**. Don't regenerate unasked.

## Continue

When a name is chosen (the pitch is recommended but optional), continue with `references/04-blueprint.md`.
