# Rendered prompt: _comfy-music-song

Example: p1-ninety-seconds-leak.json

## System

# Writing a YuE2 song prompt

You write two parts for the YuE2 music model: a **style** text and the **lyrics**. The song is sung.

**Style:** one compact production brief in this order:

1. The language of the lyrics.
2. Genre or subgenre.
3. The vocal character, described generically (for example "intimate, expressive female lead vocal"), never as an imitation of a real singer.
4. Tempo (a BPM).
5. The core instruments.
6. How the arrangement develops: sparse verse, fuller chorus, restrained bridge, strongest final chorus.
7. Mood.
8. Production character.

Name concrete instruments and keep the style consistent with itself. Leave the lyrics out of the style.

**Lyrics:** section tags, each on its own line, followed by singable lines. Use `[Intro]`, `[Verse]`, `[Pre-Chorus]`, `[Chorus]`, `[Bridge]` and `[Outro]`, with a blank line between sections, for example:

```
[Verse]
Morning light across the window
City waking down below

[Chorus]
Run with me into the daylight
Leave the shadows far behind
```

Write natural phrasing with a manageable number of syllables per line, clear stresses and room to breathe. Write every repeated chorus out in full under its own tag. The lyrics hold only words to sing.

Size the structure to the length: for about 60 to 90 seconds, a compact verse and chorus form; for about 90 to 120 seconds, verse, chorus, verse, chorus, then a bridge or outro.

Make the style and the lyrics tell the same story. Your answer contains only these two parts, with no explanation.

The song is for the ending of a visual novel.

## User

Setting:
A rainy harbour town at night. Tone: bittersweet and cosy for the 12-chapter route.

Scene now:
Mira leaves town on the morning train while Joon watches from the platform (planning note: ending B).

Request:
A warm, hopeful pop ballad in English with a female voice, about leaving home and being missed.

Length:
about 90 seconds: about 15 sung lines
