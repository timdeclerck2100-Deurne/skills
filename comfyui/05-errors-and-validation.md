# Errors and Validation

## Task-isolation errors

- `TaskIsolationError` means a script, workflow, task type, schema, or image count was mixed.
- Do not catch, suppress, or bypass this exception.
- Restart selection using `10-task-isolation.md` and the atomic row in `task-routing.json`.
- `TEXT_TO_IMAGE` must never upload images or contain `input_image`/`input_images`.
- `COMBINE_TWO_IMAGES` must use exactly two source images and only `edit_flux_2_images.example.py` with `flux-2-image-edit.json`.


## Operation and model errors

- Generation requires `MODEL = "flux"` or `"krea2"`.
- Editing requires `MODE = "edit"` and `MODEL = "flux-edit"`.
- Split mixed operation/model jobs into separate executions.

## Aspect-ratio errors

- Unsupported ratio: use only `1:1`, `2:3`, `3:2`, `3:4`, `4:3`, `9:16`, or `16:9`.
- Do not add arbitrary `width` or `height` values to jobs. Set `aspect_ratio`; the runner supplies a safe resolution.
- The approved lookup table guarantees dimensions divisible by 16 and a near-1-megapixel total area no greater than 1,050,000 pixels.

## Prompt errors

- Use the matching prompt-writing file.
- Remove angle-bracket placeholders.
- For human edits, ensure the prompt explicitly preserves identity and anatomical features unless the user requested changes.

## Input-image and upload errors

- Missing path: supply an existing file in the edit job’s `input_image` field.
- Unsupported format: use PNG, JPG/JPEG, or WebP.
- HTTP 400/500 from `/upload/image`: inspect the response body; verify multipart fields and that ComfyUI allows uploads.
- Empty upload response or missing `name`: do not queue the edit workflow.
- Filename collision: the runner requests overwrite and places files in the configured ComfyUI input subfolder.

## Template errors

- Restore the supplied approved template.
- If placeholder counts change, inspect the updated workflow rather than inventing nodes.
- Direct edit graphs and wrapped generation templates are both valid; the runner normalizes them.

## Execution errors

- Connection refused: verify ComfyUI and `SERVER_URL`.
- No `prompt_id`: inspect validation errors and `node_errors` returned by `/prompt`.
- Timeout: inspect `/queue`, `/history/{prompt_id}`, server logs, models, and custom nodes.
- No images: inspect workflow history and the SaveImage node.
- Download failure: retry `/view` with the exact filename, subfolder, and type returned by history.

## Transparency

These supplied workflows do not reliably generate an alpha channel. Do not promise a transparent background. Offer a uniformly lit green-screen background and a separate background-removal step when subject isolation is required. See `09-transparent-backgrounds.md`.


## LoRA-toggle errors

- `use_lora` must be a boolean when present. Use `true`/`false` in JSON or `True`/`False` in Python, not quoted strings.
- `remove_background` must be a boolean when present and is allowed only on the four image task types. `NoGreenScreenDetectedError` from the ClearFrame component means the greenscreen was not detected: regenerate with a cleaner dark-green backdrop, and never pass off the opaque image as transparent.
- If disabling reports that a LoRA node is missing or disconnected, restore the supplied workflow and verify its documented node ID in `11-lora-toggle.md`; do not guess another node.
- Do not set LoRA strength to zero as a substitute for bypassing it.
- LTX-2.3 `use_lora=False` must bypass only node `184` (`Optional LoRAs`). Node `132` (`Distilled LoRA`) remains in the model path.

## LTX-2.3 image-to-video

- `model` is required and must be exactly `10Eros_v1-Q4_K_M.gguf` or `ltx-2.3-22b-dev-Q4_K_M.gguf`.
- Both model choices use the same workflow. If node `187` still contains a hard-coded GGUF filename, restore the supplied template with `<Enter LTX-2.3 model filename>` instead of creating a second workflow.
- Duration must be greater than 0 and at most 15 seconds.
- Frames are calculated as `round(duration_seconds * 24)`.
- Confirm exactly one input image is uploaded and inserted into the existing `LoadImage` placeholder.
- Do not add `image 1` wording to the text prompt merely because the workflow has one input image; LTX-2.3 already receives the image as visual conditioning.
- A 15-second generation can take up to about 500 seconds. Treat timeouts below 500 seconds as configuration errors for applications using this workflow. The bundled runner uses 600 seconds.
