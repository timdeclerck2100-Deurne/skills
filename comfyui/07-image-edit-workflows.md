# Image-edit workflow selection

Read `10-task-isolation.md` before opening an edit entry point. Select exactly one image-edit task and remain inside its atomic script/workflow pair. Never merge these examples with `generate_images.example.py` or with each other.


All three workflows use FLUX.2 Klein 9B nodes but differ by the number of uploaded reference images.

## `EDIT_ONE_IMAGE`

Files:

- `flux-image-edit.json`
- `edit_flux_1_image.example.py`

Use for ordinary edits where one input supplies the subject, character, object, composition, or scene reference. The prompt must explicitly refer to it as `image 1`; never rely only on an application-level character name. The script uploads one image and updates nodes `4`, `5`, `9`, `18`, and `11`.

## `COMBINE_TWO_IMAGES`

Files:

- `flux-2-image-edit.json`
- `edit_flux_2_images.example.py`

Use when two distinct references are useful, such as:

- subject plus style reference;
- person plus outfit reference;
- object plus environment reference.

State the role of each image explicitly in the prompt using the literal labels `image 1` and `image 2`. When both are characters, identify them separately as `the character from image 1` and `the character from image 2`. The script uploads two images and updates nodes `76`, `81`, `107`, `127`, `130`, and `94`.

## `COMBINE_THREE_IMAGES`

Files:

- `flux-3-image-edit.json`
- `edit_flux_3_images.example.py`

Use when three separate references are required, such as three characters or a subject, outfit, and background. Explicitly use the literal labels `image 1`, `image 2`, and `image 3` and state which visual properties come from each image. The script uploads three images and updates nodes `76`, `81`, `136`, `107`, `127`, `130`, and `94`.

## Prompt requirements

- Number images in the same order as the script.
- **Mandatory:** write `image 1`, `image 2`, and `image 3` literally in the final prompt for every reference used.
- Do not use only character names such as `Elara`; write `the character Elara from image 1` or `the character from image 1`.
- Say what each image contributes.
- Say which subject or identity must be preserved.
- Avoid assigning the same property to conflicting references.
- Describe lighting and perspective integration.
- For human subjects, preserve identity, facial structure, skin tone, hair, body proportions, and distinctive features unless the user requests a change.

## Never substitute image paths directly

`LoadImage` expects the filename returned by `/upload/image`, optionally including its ComfyUI input subfolder. Upload each local image first and insert the returned name.


## Exact edit job schema

Every edit entry point uses this shape, with the exact task type and exact number of images:

```python
{
    "task_type": "COMBINE_TWO_IMAGES",
    "name": "combined-output",
    "prompt": "State the role of image 1 and image 2 explicitly.",
    "aspect_ratio": "3:2",
    "input_images": ["subject.png", "style-reference.png"],
    "use_lora": True,
    "remove_background": False,
}
```

`use_lora` and `remove_background` are the only optional edit-job fields. `use_lora` defaults to `True`; set it to `False` when the application user disables the bundled LoRA. `remove_background` defaults to `False`; set it to `True` for game assets and character images when the project's `AGENTS.md` requires greenscreen/ClearFrame (or the request explicitly asks for transparency), so the bundled ClearFrame component writes a transparent `<stem>-transparent.png` next to each result (see `11-game-assets-clearframe.md`). The shared guard rejects a wrong script, wrong workflow, wrong task type, other extra fields, or incorrect image count. Do not catch or bypass that failure. See `11-lora-toggle.md`.


## Storyboard and character-continuity rule

Storyboard, character-variation, scene-composition, and continuity tasks commonly provide characters through reference images. Convert application-level descriptions into reference-explicit diffusion prompts before execution.

Examples:

- App description: `Elara is walking on a large field.`
  - One-image prompt: `The character Elara from image 1 is walking across a large open field, preserving the exact identity and character design from image 1...`
- App description: `Elara and Mira are walking on a large field.`
  - Two-image prompt: `The character Elara from image 1 and the character Mira from image 2 are walking together across a large open field, preserving each identity from its respective image...`
- App description: `Elara, Mira, and Sera are walking on a large field.`
  - Three-image prompt: `The character Elara from image 1, the character Mira from image 2, and the character Sera from image 3 are walking together across a large open field, preserving each character as a distinct individual from its respective image...`

Character names are optional semantic labels. Numbered image references are mandatory operational anchors.
