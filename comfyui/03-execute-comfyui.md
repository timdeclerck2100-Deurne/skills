# Execute ComfyUI Jobs

Run:

```bash
python3 comfyui-local-image-skill/generate_images.example.py
```

Before execution, confirm:

- `MODE` is `generate` or `edit`.
- `MODEL` matches the operation.
- Prompts follow the relevant prompt-writing sub-skill.
- Edit jobs point to existing local image files.
- `PROMPTS` contains only current jobs.
- ComfyUI is running at `SERVER_URL`.
- The selected template exists beside the runner.

## API sequence

Generation:

1. `POST /prompt`
2. Poll `GET /history/{prompt_id}`
3. Download each result with `GET /view`

Editing:

1. Upload the local source image with multipart `POST /upload/image`
2. Put the returned ComfyUI filename into the workflow `LoadImage.image` input
3. `POST /prompt`
4. Poll `GET /history/{prompt_id}`
5. Download with `GET /view`

The runner uses only the Python standard library. Do not replace it with newly written API code during normal work.

## Dedicated examples

- New images: `generate_images.example.py`
- One-image edit: `edit_flux_1_image.example.py`
- Two-image edit: `edit_flux_2_images.example.py`
- Three-image edit: `edit_flux_3_images.example.py`
- YuE2 music/audio: `generate_music_yue2.example.py`
- LTX-2.3 image-to-video: `generate_ltx23_image_to_video.example.py`

All examples share `comfyui_api.example.py` for upload, queue, history polling, and `/view` downloads.


## Optional LoRA selection

For supported image and LTX-2.3 jobs, pass `use_lora=True` or `use_lora=False`. The examples default to `True` if the field is omitted. `False` uses the shared helper to bypass only the documented user-facing LoRA node; do not create a second workflow file and do not set LoRA strength to zero. For LTX-2.3, the toggle controls node `184` (`Optional LoRAs`) and never node `132` (`Distilled LoRA`). See `11-lora-toggle.md`.

For image jobs with `remove_background=True`, the entry point runs the bundled ClearFrame component (`clearframe.example.py`) in-process after downloading. No ClearFrame server is involved. See `11-game-assets-clearframe.md`.

## LTX-2.3 image-to-video timeout

LTX-2.3 image-to-video is a long-running path. A 15-second generation can take up to about 500 seconds. Any application, HTTP client, reverse proxy, job wrapper, or agent timeout controlling the complete generation must be **at least 500 seconds**. The bundled example waits up to 600 seconds for ComfyUI history output. Do not shorten it below 500 seconds.
