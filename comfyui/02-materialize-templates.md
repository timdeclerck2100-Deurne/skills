# Template Materialization

Normal generation and editing should use the runner without reproducing this logic.

## Core rule

Never reconstruct workflow nodes. The runner selects an approved supplied template and replaces only its current angle-bracket fields in memory. Original templates are never modified.

## Templates

### Flux generation: `flux.json`

Replaces prompt, width, height, seed, date, and time placeholders.

### Krea2 generation: `krea2.json`

Replaces prompt, width, height, seed, date, and time placeholders.

### LTX-2.3 image-to-video: `LTX23_Image2video.json`

Replaces prompt, negative prompt, width, height, total frames, seed, date, time, uploaded input-image location, and `<Enter LTX-2.3 model filename>`. The model value must be one of the exact filenames declared in `generate_ltx23_image_to_video.example.py` under `SUPPORTED_MODELS`. Both supported GGUF variants use the same workflow; only node `187` (`UnetLoaderGGUF`) receives the selected filename.

### FLUX.2 Klein edit: `flux-image-edit.json`

Replaces:

- `<location of input image>` with the filename returned by `POST /upload/image`
- `<Enter text prompt>`
- `<Enter width>`
- `<enter height>`
- `<enter seed>`
- date and time fields in the `SaveImage.filename_prefix`

The edit workflow is already in API graph format and has no outer `prompt` wrapper. The runner accepts both wrapped generation templates and direct API graphs.

## Shared behavior

- Prompt and image filename strings are JSON-escaped.
- Numeric fields are inserted as numbers.
- Date uses `YYYY-MM-DD`; time uses filesystem-safe `HHMM`.
- Any unresolved `<...>` field is fatal.
- Only the final API-format node graph is submitted to `POST /prompt`.
