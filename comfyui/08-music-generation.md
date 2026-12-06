# YuE2 Music Generation

This is the authoritative `MUSIC_GENERATION` route for ComfyUI skill v4.

## Workflow pair

- Runner: `generate_music_yue2.example.py`
- Workflow: `audio_yue2_text2music.json`
- Prompt guide: `00-write-yue2-music-prompt.md`
- Output: audio downloaded from ComfyUI through `/history/{prompt_id}` and `/view`

Do not substitute another music workflow, reconstruct the graph, or route this task through an image/video runner.

## Required job fields

- `task_type`: exactly `MUSIC_GENERATION`
- `name`: filesystem-safe output name
- `style`: non-empty YuE2 style description
- `lyrics`: string; for songs, sectioned singable lyrics; for instrumental music, section-only arrangement script with no sung words

## Optional job fields

- `abc_planning`: boolean, default `True`
- `planning_mode`: `full` or `melody`, default `full`; relevant when ABC planning is enabled
- `max_duration`: positive seconds, default `120`
- `seed`: non-negative integer; omit or use `None` for a fresh random seed

## Workflow node contract

The runner modifies only these public controls in the supplied graph:

- `33:36.inputs.value` — Style
- `33:37.inputs.value` — Lyrics
- `33:34.inputs.seed` — seed
- `33:31.inputs.value` — ABC planning toggle
- `33:24.inputs.mode` — ABC planning mode when enabled
- `33:25.inputs.mode` — generation mode paired with the selected planning mode
- `33:25.inputs.max_duration` — maximum duration in seconds

All other model, sampler, scheduler, CFG, checkpoint, VAE, audio format, and graph connections stay unchanged.

## Planning

Use full planning by default for normal songs and structured instrumentals. Use melody planning when freer accompaniment is desired. Disable planning only when direct generation is explicitly wanted.

## Outputs

The supplied graph uses `SaveAudioAdvanced` and currently requests MP3 output. The runner discovers audio descriptors from ComfyUI history and downloads them via `/view`. Do not claim success until a non-empty local audio file exists.
