# Napkin Sparring

A sparring partner for raw app ideas. Bring loose ideas and it challenges them, asks questions and offers simpler alternatives. When you say **"let's write a napkin on what we have learned"**, it writes a condensed napkin of the refined idea. That napkin is the input for Napkin Promotion's Step 1 (Idea).

## What's in this zip

| File | For |
|---|---|
| `napkin-sparring/` | Skill for OpenCode and Claude Code (shared skills folder) |
| `tokenraccoon-napkin-sparring-system-prompt.md` | System prompt for a TokenRaccoon chat; paste the whole file |

The two use the same approach and the same napkin format. The system prompt is self-contained (no tools, no files), and its rules are written short and direct so local models follow them.

## Skill: install and use

Copy `napkin-sparring/` into your shared skills folder.

- Claude Code: `/napkin-sparring I want something that reminds me to water my balcony herbs`
- OpenCode: `Use the napkin-sparring skill: <idea>`
- Mid-session: "where are we?" shows decided / ruled out / parked / open.
- Finish: "let's write a napkin on what we have learned". The napkin appears in the chat and is saved as `<slug>-napkin.md` in the working folder. An existing file is never overwritten. Then run `/napkin-promotion <that file>`.

## TokenRaccoon: use

The prompt requires the questions tool: every question goes through it, and reply text never contains questions. If the tool fails, the model falls back to a plain numbered list for that reply only. The prompt calls it "the questions tool". If your tool's name is very different (say, `ask_user`), add that name to the prompt's *The questions tool is mandatory* section: local models follow an exact name more reliably.

Create a chat (or preset) with the system prompt file's full content as its system prompt, and start with your idea. When you ask for the napkin, it comes back in one Markdown code block that you can copy into a `.md` file or paste into Napkin Promotion.
