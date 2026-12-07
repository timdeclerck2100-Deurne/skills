# Write a FLUX.2 Klein Image-Edit Prompt

Applications: use `templates/app-ts` (`write…Prompt`) or `templates/app-py` instead of these steps; see SKILL.md → App module.

Use this file for all FLUX.2 Klein image-edit workflows. The final ComfyUI prompt must explicitly refer to the supplied reference images as `image 1`, `image 2`, and `image 3` according to the selected workflow.

Read `flux2-klein-9b-image-edit-system-prompt.md` and use its preservation rules. The user’s original edit request remains the controlling intent.

## Mandatory reference-explicit wording

Never replace a required image reference with only a character name, object name, or story name. The diffusion model receives images, not the application’s semantic character database. A prompt such as `Elara is walking on a large field` is insufficient when Elara is supplied through an image reference.

Always anchor every preserved or reused subject to its numbered source image:

- One-image workflow: use wording such as `The character from image 1 is walking on a large field...`.
- Two-image workflow: use wording such as `The character from image 1 and the character from image 2 are walking together on a large field...`.
- Three-image workflow: use wording such as `The character from image 1, the character from image 2, and the character from image 3 are walking together on a large field...`.

You may additionally use a known character name after the numbered reference, for example `The character Elara from image 1`, but never use `Elara` alone as the only reference anchor.

## Required reasoning

Before writing the final prompt, identify internally:

1. What each numbered image contributes.
2. Which identity, design, pose, outfit, object, or scene element must remain recognizable.
3. What must be transformed.
4. Whether humans are present.
5. How lighting, shadows, reflections, pose, scale, and perspective must integrate all referenced elements into the final scene.

For a human subject, explicitly preserve identity, facial geometry, skin tone, hair, age, body build, and distinctive features unless the user directly requests a change to one of them. Pose and clothing may change only when requested or required by the new action or setting.

## Workflow-specific prompt contract

### `EDIT_ONE_IMAGE`

The final prompt must explicitly mention `image 1`.

Good:

`The character from image 1 is walking across a large open field, preserving the exact same identity, facial features, hair, body proportions, and recognizable character design from image 1. ...`

Bad:

`Elara is walking on a large field.`

### `COMBINE_TWO_IMAGES`

The final prompt must explicitly mention both `image 1` and `image 2` and state what each contributes.

Good:

`The character from image 1 and the character from image 2 are walking side by side across a large open field. Preserve the exact identity and character design of the person from image 1 and independently preserve the exact identity and character design of the person from image 2. ...`

If image 2 is not a character, name its role explicitly:

`Place the character from image 1 inside the environment from image 2, preserving the character identity from image 1 while preserving the recognizable scene layout and architecture from image 2. ...`

### `COMBINE_THREE_IMAGES`

The final prompt must explicitly mention `image 1`, `image 2`, and `image 3` and state what each contributes.

Good:

`The character from image 1, the character from image 2, and the character from image 3 are walking together across a large open field. Preserve each character as a distinct individual and retain the exact recognizable identity and design associated with its respective reference image. ...`

For mixed reference roles:

`Use the character from image 1, give that character the outfit from image 2, and place the result inside the environment from image 3. Preserve the character identity from image 1, the distinctive clothing design from image 2, and the recognizable scene structure from image 3. ...`

## Runner value

The value placed in the Python job’s `prompt` field must be one cohesive natural-language edit paragraph. It must:

- Explicitly mention every required reference as `image 1`, `image 2`, and/or `image 3`.
- State what each numbered image contributes.
- Clearly describe all requested changes.
- Explicitly preserve identity or other critical visual properties when required.
- Describe realistic visual integration into the new context.
- Avoid Markdown, labels, bullet lists, JSON, workflow node terminology, file paths, and angle-bracket placeholders.

The reference system prompt may be used for internal checking, but do **not** send a breakdown to the ComfyUI workflow. Only send the optimized edit paragraph.

## Game assets and character images

When the edit output is a **game asset or character image**, apply the project's `AGENTS.md` greenscreen policy (see `11-game-assets-clearframe.md`). Greenscreen + ClearFrame is optional: use it only when that policy requires it or the current request explicitly asks for a transparent/cut-out result; otherwise write a normal edit prompt and leave `remove_background` out. When it applies, keep all numbered-reference preservation rules above, but place the resulting subject against the solid matte dark-green greenscreen from `11-game-assets-clearframe.md`. Explicitly prevent green reflection, bounce, spill, edge halos, rim light, tint, or any other green contamination on the preserved subject, including glossy, metallic, glass, translucent, highlighted, and shadowed surfaces. Keep the subject lighting independent from the greenscreen. Set `"remove_background": True` on the edit job so that, after ComfyUI finishes, the bundled in-process ClearFrame component keys the image; use the transparent PNG it produces as the final asset.

## Transparency

These supplied workflows do not reliably generate an alpha channel. Do not promise a transparent background. Offer a uniformly lit green-screen background and a separate background-removal step when subject isolation is required. See `09-transparent-backgrounds.md`.
