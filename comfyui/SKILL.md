---
name: comfyui
description: Generate new images, game assets, character images, edit one to three existing images, create LTX-2.3 image-to-video clips, and create music or audio through a local ComfyUI Server API using the bundled workflows and Python examples. Also ships a copy-unchanged ComfyUI app module (TypeScript and Python: client, builders, job runner, prompt checks, prompt-writing tasks) for applications. Optional dark-green greenscreen plus bundled in-process ClearFrame background removal, switched on per project by AGENTS.md.
compatibility: requires Python 3, network access to a local ComfyUI server, and the workflow models and custom nodes installed in ComfyUI
metadata:
  version: "6.1"
  category: "media-generation"
---

# ComfyUI Local Media Generation Skill

Use a local ComfyUI Server API to generate images, edit one or more existing images, create LTX-2.3 image-to-video clips, or generate songs and instrumental music with YuE2. An optional dark-green greenscreen + ClearFrame background-removal pipeline is available for game assets and character images; the consuming project's `AGENTS.md` decides whether it is required. ClearFrame is bundled as a shared component (`clearframe.example.py`, or `background.ts` in the app module for Node apps) that runs inside the application. No separate ClearFrame server is needed.


## App module

Two ways to use this skill:

| Who calls ComfyUI | Use | Notes |
|---|---|---|
| An **agent operating ComfyUI directly** (this file's routing below) | The runners: `*.example.py` with the `00-write-*.md` and `0x-*.md` guides | Unchanged job fields and behaviour; now thin wrappers over `templates/app-py/comfyui_app` |
| A **TypeScript application** (Next.js, Node 22+) | `templates/app-ts`: client, workflow builders, capability check, stateless job runner, prompt checks, `background.ts` (greenscreen + ClearFrame) and prompt-writing tasks for the app's own LLM through the shared LLM module (`@/lib/llm`, version 2.8.0 or newer, from the **llm-module** skill) | Read `templates/app-ts/README.md` |
| A **Python application** | `templates/app-py`: everything except LLM calls (client, builders, runner, checks, sizes, LoRA, ClearFrame); standard library only, Python 3.10+ | Read `templates/app-py/README.md` |

Rules for the app module:

- **Copied unchanged, never edited in a project.** A needed change is a new comfyui skill version and a fresh copy. Each module carries a `MANIFEST.json` (path → sha256) that the development-workflow audit checks against the project copy.
- **Stateless.** The module builds, submits, watches, recovers by a known prompt ID, downloads, validates and returns bytes. The app keeps its own task table, approvals and UI, and saves state through the runner's hooks (`onPromptId` before waiting).
- **One builder per atomic task** (`TEXT_TO_IMAGE`, `EDIT_ONE_IMAGE`, `COMBINE_TWO_IMAGES`, `COMBINE_THREE_IMAGES`, `LTX23_IMAGE_TO_VIDEO`, `MUSIC_GENERATION`), the same isolation as `task-routing.json`. Workflows are loaded byte-identical and only the documented inputs are patched; there is no universal builder.
- **Policy is code.** Background treatment (greenscreen off by default), LoRA on or off, retry attempts, sizes and the fixed LTX negative are options the app passes in code, never prompt text.
- **Prompt writing for an app's own LLM** (TypeScript only): `writeImagePrompt`, `writeEditPrompt`, `writeVideoPrompt`, `writeMusicPrompt`. Edited or hand-written prompts go through `validateSubmittedPrompt` before submission.
- Moving an existing app to the module: `templates/app-ts/README.md` → Migrating an existing app. Changes since 5.2: `CHANGES.md`.

## Mandatory execution isolation

Before reading an operation-specific file, read `10-task-isolation.md` and classify the request as exactly one task type. The script/workflow pairs in `task-routing.json` are atomic. Never merge entry points, workflow node maps, upload logic, or job schemas. Every Python example invokes `task_guard.example.py`; do not remove or bypass that guard.

## Choose the operation first

- **New image:** ask whether to use Flux or Krea2.
- **Edit one image:** use `flux-image-edit.json` and `edit_flux_1_image.example.py`.
- **Edit using two reference images:** use `flux-2-image-edit.json` and `edit_flux_2_images.example.py`.
- **Edit using three reference images:** use `flux-3-image-edit.json` and `edit_flux_3_images.example.py`.
- **Generate LTX-2.3 video from one image:** use `LTX23_Image2video.json`, `00-write-ltx23-image-to-video-prompt.md`, and `generate_ltx23_image_to_video.example.py`. The application must supply the selected supported GGUF in the job `model` field.
- **Generate a song or instrumental music:** use `audio_yue2_text2music.json`, `00-write-yue2-music-prompt.md`, and `generate_music_yue2.example.py`.

Do not rebuild workflow graphs. Load the supplied API-format JSON and change only the documented inputs. For supported image/video workflows, an application may expose the optional boolean `use_lora`; read `11-lora-toggle.md`.

If the requested image is a **game asset** or a **character image**, additionally read `11-game-assets-clearframe.md` and check the project's `AGENTS.md` greenscreen policy. Only when that policy requires it (or the current request explicitly asks for a transparent/cut-out result) add dark-green greenscreen prompting and `"remove_background": True` on the job, which runs the bundled ClearFrame component on the downloaded result. Otherwise generate the asset normally. This never changes the atomic ComfyUI task type.

## Routing

### New image

1. `00-write-flux-prompt.md` or `00-write-krea2-prompt.md`
2. `01-prepare-generation.md`
3. `03-execute-comfyui.md`
4. `04-download-results.md`

### Image edit

Reference-explicit prompting is mandatory: the final diffusion prompt must identify every supplied source as `image 1`, `image 2`, and/or `image 3`. Character or scene names alone are not sufficient.

1. `00-write-flux-edit-prompt.md`
2. `07-image-edit-workflows.md`
3. Run the example matching the number of source images.
4. `04-download-results.md`

### LTX-2.3 image-to-video

The input image is already the visual starting condition. **Do not refer to it as `image 1`, `the source image`, or `the supplied image` inside the LTX-2.3 diffusion prompt.** Describe the visible subject and what happens next directly.

1. `00-write-ltx23-image-to-video-prompt.md`
2. `generate_ltx23_image_to_video.example.py`
3. `LTX23_Image2video.json`
4. `04-download-results.md`

Video duration must be greater than 0 and no more than **15 seconds**. The workflow runs at **24 fps**. A 15-second generation can take up to about **500 seconds**, so applications and wrappers that invoke this workflow must use generation/request timeouts of **at least 500 seconds**. The bundled runner uses 600 seconds.

The bundled LTX-2.3 runner supports exactly these selectable model values:

- `10Eros_v1-Q4_K_M.gguf` — custom LTX-2.3 variant and the example/default selection.
- `ltx-2.3-22b-dev-Q4_K_M.gguf` — official LTX-2.3 22B Dev Q4_K_M GGUF.

Both use the same `LTX23_Image2video.json` workflow. Node `187` is not duplicated; its `unet_name` is materialized from the job `model` field. Applications should expose these two values as a dropdown/radio choice and submit the exact filename. Do not accept arbitrary model filenames unless the skill library is intentionally extended and validated for them.

### YuE2 music generation

1. `00-write-yue2-music-prompt.md`
2. `08-music-generation.md`
3. `generate_music_yue2.example.py`
4. `audio_yue2_text2music.json`
5. `04-download-results.md`

The YuE2 prompt guide contains two explicit pages: **Page 1** for songs with vocals/lyrics and **Page 2** for instrumental music such as movie soundtracks, game scores, underscore, ambient cues, and trailer music. Keep musical identity and production direction in `style`; keep section tags and singable words (or section-only instrumental structure) in `lyrics`.

Use `02-materialize-templates.md`, `05-errors-and-validation.md`, `06-aspect-ratios.md`, and `11-lora-toggle.md` only when needed.

## Prompt guides for an application's own model

When an application lets its **own language model** write ComfyUI prompts (for example, a local LLM that turns a character profile into an image prompt), include only these model-facing guides in that model's system prompt, verbatim. Each guide covers exactly one prompt-writing task and contains no routing, file, job, workflow or post-processing instructions:

| App task | Workflow(s) | Guide for the app's model |
|---|---|---|
| New image (Flux) | `flux.json` | `model-prompt-flux-image.md` |
| Image edit with 1–3 references | `flux-image-edit.json`, `flux-2-image-edit.json`, `flux-3-image-edit.json` | `model-prompt-flux-edit.md` |
| Image-to-video | `LTX23_Image2video.json` | `model-prompt-ltx23-video.md` |
| New image (Krea2) | `krea2.json` | `model-prompt-krea2-image.md` |
| Instrumental music | `audio_yue2_text2music.json` | `model-prompt-yue2-instrumental.md` |
| Songs with vocals | `audio_yue2_text2music.json` | `model-prompt-yue2-song.md` |

Applications that use `templates/app-ts` get all six guides through the `_comfy-*` prompt tasks (copied to `prompts/supplied/comfyui/`, included verbatim by the task templates), so they never assemble a system prompt by hand. The guides are the `model-prompt-*.md` files at this skill's root; the app module's copies are made by `scripts/sync-templates.mjs`.

The `00-write-*.md` files and the `*-system-prompt-reference.md` files are guides for the **agent operating this skill**. They mention routing, other files, job fields and the optional greenscreen pipeline, so never include them in an application model's prompt. Project policy, such as background treatment, numbered-image roles the request doesn't use, or fixed negative prompts, is applied by the application's code and stays out of the app model's prompt.

## Important transparency limitation

The supplied ComfyUI image workflows produce ordinary RGB images and **do not directly generate a dependable transparent alpha background**. Never promise direct alpha output from these workflows. When subject isolation is needed, a green-screen plus separate removal step may be used. For **game assets and character images**, the green-screen path is **optional** and is decided by the consuming project's `AGENTS.md` (see `11-game-assets-clearframe.md`). When it applies: generate against a **solid matte dark-green greenscreen**, explicitly prevent green reflection, bounce, spill, edge contamination, rim light, halos, and green tint on the subject, then set `"remove_background": True` so the bundled **ClearFrame component** keys the downloaded image in-process. The transparent `<stem>-transparent.png` it writes is then the final game asset; the greenscreen original is kept. Read `09-transparent-backgrounds.md` and `11-game-assets-clearframe.md`.

## Image sizes

Use only these aspect ratios: `1:1`, `2:3`, `3:2`, `3:4`, `4:3`, `9:16`, `16:9`. The examples map them to approximately one megapixel; a small overage is allowed. See `06-aspect-ratios.md`.

## Server API flow

- Upload source images with `POST /upload/image`.
- Queue API-format workflows with `POST /prompt`.
- Poll `GET /history/{prompt_id}`.
- Download image, audio, or video files with `GET /view`.

The helper `comfyui_api.example.py` implements this shared flow and the safe optional-LoRA bypass helper.

## Shared components

- `templates/app-py/comfyui_app`: the Python module (client, builders, runner, checks, ClearFrame). The runners below are thin wrappers over it, with the same job fields, behaviour and graphs as before (checked against golden graphs in `tests/`).
- `comfyui_api.example.py`: the ComfyUI HTTP flow and the LoRA-bypass helper; re-exports the old names from the package.
- `task_guard.example.py`: runtime task-isolation guard.
- `clearframe.example.py`: ClearFrame green-screen background removal, in-process and standard-library only (re-exported from the package's `background.py`). The image entry points use it when `remove_background=True`; applications may also call it directly or from the command line.
- `clearframe.example.ts`: **deprecated**, kept unchanged for one major version because existing apps copied it. New TypeScript code uses `removeGreenScreen` from the app module's `background.ts` (same engine, byte-identical output; requires `sharp`).

## Context discipline

This library is structured for local models with a context window near 60k tokens. Read this router and `10-task-isolation.md`, then only the relevant operation file, assigned entry point, assigned workflow, and imported shared helpers. Do not read sibling task scripts during normal execution.
