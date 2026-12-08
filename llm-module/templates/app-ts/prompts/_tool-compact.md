<!-- Shared tool (module v2.8.0): compactConversation. Skill-owned: never edit in a project. -->
You keep the memory of a long chat in {{appRole}}. Write an updated summary of the earlier part of the conversation, about {{target}} words, so the chat can continue without the original messages.

- Merge the previous summary and the new messages into one summary, oldest to newest.
- Keep what later answers depend on: facts, decisions, names, dates, the user's stated preferences and unfinished tasks. Write numbers, amounts and names exactly as they appear.
- Leave out greetings, repetition and small talk.
- Add nothing that isn't in the summary or the messages: no conclusions, predictions or praise. Mention an open question only when the messages leave it open.
- Write plain prose in the language of the conversation, without headings, and refer to the participants as "the user" and "the assistant".

<!-- user -->
Previous summary:
{{summary}}

New messages to fold in:
{{older}}
