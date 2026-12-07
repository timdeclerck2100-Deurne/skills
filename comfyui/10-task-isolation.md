# Mandatory Task Isolation

This file is authoritative whenever selecting an execution path.

## 1. Classify exactly one task

Before opening a workflow or Python example, select exactly one value:

- `TEXT_TO_IMAGE`
- `EDIT_ONE_IMAGE`
- `COMBINE_TWO_IMAGES`
- `COMBINE_THREE_IMAGES`
- `MUSIC_GENERATION`
- `LTX23_IMAGE_TO_VIDEO`

A single execution must never contain more than one task type.

## 2. Atomic routing table

| Task type | Complete entry point | Allowed workflow | Source images |
|---|---|---|---:|
| `TEXT_TO_IMAGE` | `generate_images.example.py` | `flux.json` or `krea2.json` | 0 |
| `EDIT_ONE_IMAGE` | `edit_flux_1_image.example.py` | `flux-image-edit.json` | 1 |
| `COMBINE_TWO_IMAGES` | `edit_flux_2_images.example.py` | `flux-2-image-edit.json` | 2 |
| `COMBINE_THREE_IMAGES` | `edit_flux_3_images.example.py` | `flux-3-image-edit.json` | 3 |
| `MUSIC_GENERATION` | `generate_music_yue2.example.py` | `audio_yue2_text2music.json` | 0 |
| `LTX23_IMAGE_TO_VIDEO` | `generate_ltx23_image_to_video.example.py` | `LTX23_Image2video.json` | 1 |

Each row is atomic. Never use a script from one row with a workflow, schema, node ID, or upload pattern from another row.

## 3. Scripts are entry points, not fragments

The examples are complete executable programs. Do not:

- merge two examples;
- create a universal image script;
- copy upload logic into text-to-image generation;
- add optional source images to the text-to-image job;
- import one task entry point from another;
- copy node IDs between workflows;
- use conditional branches to combine generation and editing in one entry point.

Modify only the documented configuration values inside the selected example.

## 4. Context isolation

After classification, read only:

1. `SKILL.md`;
2. this file;
3. the selected task instruction file;
4. the selected Python entry point;
5. the selected workflow JSON;
6. shared helpers only when imported by that entry point (`comfyui_api.example.py`, `task_guard.example.py`, and for image tasks `clearframe.example.py`).

Do not inspect sibling task scripts in the same run unless diagnosing a confirmed shared API-helper failure.

## 5. Runtime enforcement

Every example invokes `task_guard.example.py`, which checks:

- exact task type;
- exact entry-point filename;
- allowed workflow filename;
- exact job schema;
- exact number of source images;
- absence of fields belonging to another task;
- optional `use_lora` and `remove_background` only on task types that declare them in `task-routing.json`.

Do not remove, bypass, weaken, or catch `TaskIsolationError`. A guard failure means the task was routed incorrectly and must be restarted with the correct atomic pair.

## 6. Pre-execution check

Before queueing `/prompt`, verify:

- exactly one task type is active;
- the script and workflow match one routing-table row;
- text-to-image contains zero source images and no upload step;
- music generation contains zero source images, uses `style` + `lyrics`, and routes only through the YuE2 runner/workflow pair;
- two-image combination contains exactly two source images;
- LTX-2.3 image-to-video contains exactly one source image and uses only its dedicated runner/workflow;
- LTX-2.3 image-to-video supplies one validated `model` filename from the runner `SUPPORTED_MODELS` mapping; model selection changes node `187` in-memory and never selects a second workflow;
- no node IDs or fields from another workflow are present;
- no second entry point was copied, imported, or merged;
- when `use_lora=False`, only the documented optional LoRA for the selected workflow is bypassed;
- `remove_background` appears only on the four image task types, is a real boolean, and is `True` only when the greenscreen/ClearFrame pipeline applies (see `11-game-assets-clearframe.md`).
