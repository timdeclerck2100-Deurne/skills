# Prepare New-Image Jobs

This file applies only to `TEXT_TO_IMAGE`. Read `10-task-isolation.md` first.

Use only `generate_images.example.py` with `flux.json` or `krea2.json`. This is an atomic execution path. Do not add upload logic, input-image fields, edit workflow nodes, or imports from any edit entry point.

## Job schema

```python
{
    "task_type": "TEXT_TO_IMAGE",
    "name": "safe-output-name",
    "prompt": "Model-optimized prompt paragraph",
    "aspect_ratio": "1:1",
    "model": "flux",
    "use_lora": True,
    "remove_background": False,
}
```

`model` may be `flux` or `krea2`. `use_lora` is optional and defaults to `True`; set it to `False` when the application user disables the bundled workflow LoRA. In particular, `input_image` and `input_images` are forbidden.

## Field rules

- `task_type`: exactly `TEXT_TO_IMAGE`.
- `name`: unique; letters, digits, hyphens, or underscores only.
- `prompt`: one non-empty optimized paragraph; no `<...>` placeholders.
- `aspect_ratio`: one of `1:1`, `2:3`, `3:2`, `3:4`, `4:3`, `9:16`, or `16:9`.
- `model`: `flux` or `krea2`.
- `use_lora`: optional boolean. `True` uses the bundled LoRA; `False` safely bypasses it. See `11-lora-toggle.md`.
- `remove_background`: optional boolean, default `False`. `True` runs the bundled in-process ClearFrame component on every downloaded image and also writes `<stem>-transparent.png`. Set it for game assets and character images only when the project's `AGENTS.md` requires greenscreen/ClearFrame (or the request explicitly asks for transparency). See `11-game-assets-clearframe.md`.
- Do not enter custom width or height values.

Use `00-write-flux-prompt.md` or `00-write-krea2-prompt.md`. The runtime guard rejects edit fields, mismatched workflows, and mixed entry points.

## Transparency

These workflows do not reliably generate alpha transparency. When isolation is required, prompt for a uniform dark-green greenscreen and set `remove_background: True`. The bundled ClearFrame component then produces the transparent PNG in-process.

## Standardized Python example structure

`generate_images.example.py` follows the same execution structure as the image-edit examples:

1. declare one fixed task type and job;
2. select one atomic workflow;
3. validate the task contract;
4. load the workflow;
5. apply the documented optional LoRA bypass when `use_lora=False`, then patch only documented prompt, seed, size, and output fields;
6. queue, poll, and download through `comfyui_api.example.py`;
7. when `remove_background=True`, key each downloaded image with `clearframe.example.py`.

The text-to-image templates contain raw numeric placeholders, so this script performs a minimal normalization step before parsing them as JSON. Do not replace this with image-upload logic and do not copy nodes from an edit workflow.
