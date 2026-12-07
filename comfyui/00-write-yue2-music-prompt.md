# YuE2 Text-to-Music Prompt Guide

Applications: use `templates/app-ts` (`write…Prompt`) or `templates/app-py` instead of these steps; see SKILL.md → App module.

Use this guide only for `MUSIC_GENERATION` with `audio_yue2_text2music.json`.

YuE2 uses two primary text inputs:

- **Style** — musical identity and production direction: language, genre, vocal character or no-vocals intent, tempo, instruments, arrangement, mood, performance character, and production qualities.
- **Lyrics** — section tags plus the words that should actually be sung. Do not put production notes, camera-like instructions, model settings, or explanations in this field.

Default to **ABC planning enabled** with `planning_mode="full"` unless the user requests freer accompaniment or direct generation. Use `planning_mode="melody"` when the user wants a planned melody with freer accompaniment. Disable ABC planning only when the user specifically wants direct generation without an editable symbolic plan.

---

# Page 1 — Song generation

## Agent objective

Translate the user's idea into a coherent `style` and `lyrics` pair that can be inserted directly into the YuE2 workflow. Preserve requested genre, mood, language, instruments, vocal type, tempo, duration, theme, structure, and intended use. When details are missing, infer musically compatible defaults instead of asking unnecessary questions.

## Style field

Write one compact production brief. Prefer this order:

`Language + genre/subgenre + vocal character + tempo + core instruments + groove/arrangement + mood + production character`

Good example:

`English, emotional alternative pop, intimate expressive female lead vocal, 104 BPM, warm piano, muted electric guitar, rounded bass, crisp live drums and restrained atmospheric synths, soft verses expanding into a wide memorable chorus, bittersweet but hopeful, polished modern studio production with natural dynamics.`

Rules:

- State the lyric language when vocals are present.
- Describe vocal character generically; do not request cloning or exact imitation of a real singer.
- Include BPM when the user specifies it or when a sensible tempo helps.
- Use concrete instruments and arrangement behavior instead of vague quality tags.
- Describe contrasting sections as an evolution over time: sparse verse → fuller chorus → restrained bridge → strongest final chorus.
- Keep the style internally compatible. Avoid mutually contradictory genre, tempo, instrumentation, or performance instructions unless the transition is intentional.
- Do not put the lyrics themselves in Style.

## Lyrics field

Use section tags and only singable text. Common tags include:

`[Intro]` · `[Verse]` · `[Pre-Chorus]` · `[Chorus]` · `[Bridge]` · `[Outro]`

Example:

```text
[Verse]
Morning light across the window
City waking down below
Every road is slowly opening
Like there is somewhere left to go

[Chorus]
Run with me into the daylight
Leave the shadows far behind
We do not need to know tomorrow
Tonight the whole world feels alive
```

Rules:

- Keep lines singable: natural phrasing, manageable syllable density, clear stresses, and breathing space.
- Repeat choruses when repetition is desired; do not assume the model will infer every repetition.
- Do not insert instructions such as `(add drums here)`, `BPM=104`, model settings, negative prompts, or implementation notes into Lyrics.
- Do not fabricate lyrics when the user provided exact lyrics that should be used unchanged.
- For a short requested duration, keep the lyrical structure compact enough to finish naturally.

## Song structure guidance

For approximately 60–90 seconds, prefer a compact verse/chorus form. For roughly 90–120 seconds, a practical structure is verse → chorus → verse → chorus → bridge/outro. The workflow's `max_duration` is a ceiling, not a guarantee that audio will occupy every second.

## Planning choice

- `abc_planning=true`, `planning_mode="full"`: preferred general song route; YuE2 creates melody and harmony planning before rendering.
- `abc_planning=true`, `planning_mode="melody"`: melody is planned while accompaniment is freer.
- `abc_planning=false`: direct generation without an editable ABC plan; use only when requested or when the task explicitly prioritizes direct generation.

## Final job shape

```python
{
    "task_type": "MUSIC_GENERATION",
    "name": "daylight-song",
    "style": "English, emotional alternative pop, ...",
    "lyrics": "[Verse]\n...\n\n[Chorus]\n...",
    "abc_planning": True,
    "planning_mode": "full",
    "max_duration": 120,
    "seed": None,
}
```

---

# Page 2 — Instrumental music / movie soundtrack

## Agent objective

Create music with **no sung vocal performance**. This route is appropriate for film score, game score, underscore, ambient music, orchestral cues, trailers, menu music, documentary beds, electronic instrumentals, piano pieces, and other music-only requests.

The supplied ComfyUI workflow exposes Style and Lyrics fields even for instrumental work. For this workflow, make the no-vocals requirement explicit in **Style** and use the **Lyrics** field only as a concise section/arrangement script with no singable words. Do not invent a singer or lyric content.

## Style field

Describe function first, then sound:

`Instrumental/no vocals + intended use + genre/score language + tempo or pacing + instrumentation + emotional arc + production/spatial character`

Movie-score example:

`Instrumental cinematic science-fiction score, no vocals, suspenseful exploratory underscore for a slow orbital approach, approximately 78 BPM with flexible rubato, low strings, warm French horns, granular synth pulses, distant processed percussion and a restrained choir-like synth texture without sung words, beginning sparse and mysterious, gradually widening into a noble but uneasy climax, then resolving into a quiet suspended ending, large cinematic depth with clear dynamic range.`

Action example:

`Instrumental hybrid action score, no vocals, urgent 132 BPM pulse, aggressive low strings, taiko-style percussion, brass stabs, distorted synth bass and rhythmic ostinatos, tense opening that escalates through two major builds, brief mid-cue drop in density, then a decisive final hit, modern cinematic mix with strong transient impact and controlled low end.`

Rules:

- Explicitly say `instrumental` and `no vocals`.
- Describe the cue's function: tension bed, reveal, chase, emotional resolution, credits, menu loop, etc.
- State a clear emotional arc rather than only listing instruments.
- Use tempo language appropriate to score music; exact BPM is optional when rubato or free time is more appropriate.
- Avoid naming a living artist/composer as an exact imitation target. Translate the desired sound into orchestration, era, harmony, rhythm, and production attributes.

## Lyrics field for instrumental generation

Do **not** put sung lyrics here. Use section markers and instrumental development only:

```text
[Intro - sparse instrumental]

[Theme A - restrained]

[Build - percussion enters]

[Theme A - wider orchestration]

[Climax - full ensemble]

[Outro - quiet unresolved ending]
```

For a film cue, the section script may mirror narrative beats:

```text
[Opening - distant unease]

[Discovery - motif appears]

[Escalation - rhythmic pulse grows]

[Reveal - broad harmonic expansion]

[Aftermath - sparse sustained ending]
```

Keep these as short structural labels. Do not write paragraphs of production instructions in Lyrics; those belong in Style.

## Soundtrack prompting checklist

Before execution, ensure the prompt establishes:

- no vocals;
- intended scene/function;
- orchestral/electronic/instrumental palette;
- pacing or approximate tempo;
- emotional direction from opening to ending;
- whether the cue should end cleanly, trail off, or feel loopable;
- desired density and dynamic contrast;
- any required exclusions stated positively where possible.

## Final job shape

```python
{
    "task_type": "MUSIC_GENERATION",
    "name": "orbital-approach-score",
    "style": "Instrumental cinematic science-fiction score, no vocals, ...",
    "lyrics": "[Opening - distant unease]\n\n[Discovery - motif appears]\n\n[Climax - full ensemble]\n\n[Outro - suspended ending]",
    "abc_planning": True,
    "planning_mode": "full",
    "max_duration": 120,
    "seed": None,
}
```

## Quality check before queueing

Confirm that Style and Lyrics do not contradict each other, instrumental prompts contain no sung words, songs contain an explicit language/vocal character when needed, the requested duration fits the amount of material, and the agent has not invented unsupported inputs such as a negative prompt, reference singer, or reference-audio field for this workflow.
