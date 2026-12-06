# Project folder and file formats

```
$NAPKIN_HOME/                       (default ~/napkin-projects)
  settings.json                     banned name words, development-workflow version
  <id>/
    napkin.json                     state — written ONLY by the helper CLI, never by hand
    idea.md                         Step 1, the idea verbatim
    questions.md                    Step 2
    names.md                        Step 3, all name rounds, shortlist, chosen name
    pitch.md                        Step 3, marketing copy
    blueprint.md                    Step 4, type, stack, network target, risk level, scope
    docs/                           Step 5, the package under its final file names
      01-<slug>-mvp.md
      02-extension-<slug>.md …
      AGENTS.md
      start-prompt.md
    history/<file>/NNN-<source>-<time>.md   versions (max 20 per file)
    <slug>-plan.zip                 export
```

Write files with your normal file tools. Keep the formats below exactly: the helper parses `names.md`, and later steps read the others.

## questions.md

```markdown
# Questions

## Q1 · <aspect, e.g. Users>
<Question text>
Multiple answers: no
- [ ] **<Label, 2–5 words>** — <one-sentence description>
- [x] **<Label>** — <description>
Custom answer: <only if the user typed their own answer>

## Q2 · <aspect>
…

## Replaced questions
- <aspect> — <question text>
```

`[x]` marks a selected option. A question counts as answered when it has at least one `[x]` or a `Custom answer:` line.

## names.md

```markdown
# Names

Chosen: **<Name>**            (or: Chosen: none)

## Shortlist
- **<Name>** · *<style>*

## Round 3 — <YYYY-MM-DD> · more like "<Name>"
- **<Name>** · *<style>* — <why it fits, one line>
…

## Round 2 — <YYYY-MM-DD> · new round
…

## Own names
- **<Name>** — typed by the user<; warning: contains "<word>">
```

Newest round first. Every name sits in a list item as the **first bold text**; the helper reads those to block repeats.

## pitch.md

```markdown
# Pitch — <Name>

## Tagline
<about 10 words at most>

## Short description
<1–2 sentences, at most 300 characters>

## Marketing description
<4–8 sentences, at most 2,500 characters>
```

## blueprint.md

```markdown
# Blueprint

Status: Draft | Confirmed <YYYY-MM-DD>
Uses AI: yes | no

## App type
<Standard web app | Desktop app | Game | Mobile app | CLI / tool | Other: <label>> — <one-line reason>

## Tech stack
- <Layer>: <choice> — <one-line reason>
(Standard web app: the fixed list, then optional "Addition:" lines)

## Network target
<text> — <one-line reason>

## Risk level
<text> — <one-line reason>

## Scope

### MVP
1. **<Feature title>** — <one sentence>

### Extension 1 — <Title>
Purpose: <one sentence>
1. **<Feature title>** — <one sentence>

### Extension 2 — <Title>
…
```

## docs/

See `references/05-documents.md`. File names: `01-<name-slug>-mvp.md`, `02-extension-<title-slug>.md`, `03-…` in scope order, then `AGENTS.md` and `start-prompt.md`. Get slugs from `napkin slug "<text>"`.
