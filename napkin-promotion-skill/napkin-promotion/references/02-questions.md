# Step 2: Clarifying questions (Sketch)

Inputs: `idea.md`.

## Generate

Write **5 to 9** multiple-choice questions. Each question has:
- a question text and a short **aspect** tag (Users, Core behaviour, Scope priorities, Data, Integrations, Platform, Look and feel, App type, Access …);
- **2 to 5 options**, each with a label of 2–5 words and a one-sentence description. In Claude Code, `AskUserQuestion` takes at most 4 options, so use 2–4 there;
- a flag for whether **multiple answers** may be selected.

The questions must:
- target what's actually **ambiguous** in the idea. For a long, detailed idea, ask fewer, sharper questions instead of repeating what it already says;
- cover **different aspects**, with no two questions on the same thing;
- **settle the app type** (Standard web app, Desktop app, Game, Mobile app, CLI / tool, Other) when the idea doesn't make it obvious;
- for apps that are clearly **not** standard web apps, cover what's needed to choose a tech stack (target platforms, offline needs, performance, engine or framework preferences …);
- ask who uses the app and how it's reached (several users, accounts, access from the internet) **only** when the idea suggests something other than the default: a single user on a home network;
- **never** ask about the tech stack for a standard web app. It's fixed: TypeScript, Node.js, Next.js, shadcn, SQLite (plus AI SDK v7+, through the development-workflow's shared LLM module, when the app uses AI); never ask about model settings such as temperature or thinking, which belong to the model server;
- offer real alternatives. No straw-man options, and no "Other" option (the tool already lets the user type their own answer).

Review the set against these rules, then write `questions.md` with nothing selected and run `napkin set <id> questions draft`.

## Ask

Ask the questions with the questions tool, in batches if the tool requires it. Map each question's multiple-answers flag to the tool's multi-select setting. After each batch, write the selections into `questions.md` (`[x]`, or a `Custom answer:` line for typed answers) so nothing is lost if the session ends.

After every batch, report progress as "*n* of *m* answered".

## Edit commands

The user can ask for any of these at any time. Ask "anything to change?" once, after all questions are answered.

- **Replace question *n*:** generate one new question about an aspect that differs from every current question and every question in `## Replaced questions`. Move the old question to `## Replaced questions` and clear its answer. Then ask the new question.
- **Add question:** generate one extra question about an uncovered aspect. The maximum is **15 questions** in total; at 15, say so and don't add one.
- **Remove question *n*:** delete the question and its answer, and renumber.
- **Change an answer:** ask that question again.

## Continue

- **Continue** requires every question to be answered: `napkin set <id> questions done`.
- **Skip questions** continues without answers: `napkin set <id> questions skipped`. The user can come back later.
- Then continue with `references/03-name-pitch.md`.

When answers change, or questions are added, removed or replaced, after Name & Pitch exists: save `questions.md`, then run `napkin set <id> questions done` (or `draft` while some are unanswered). Name & Pitch, Type/Stack/Scope and Documents are marked outdated. Tell the user which ones.

If questions are outdated (the idea changed), show the reason and ask: **Regenerate** all questions (move the old ones to `## Replaced questions` first), **Mark as current**, or edit individual questions.
