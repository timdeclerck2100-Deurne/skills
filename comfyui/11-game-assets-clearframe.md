# Game assets and character images — dark-green isolation + ClearFrame

Use this file whenever the requested output is a **game asset** or a **character image**. This rule applies to both new-image generation and image-edit workflows.

This is an output-treatment rule, not a new ComfyUI task type. Keep using the atomic `TEXT_TO_IMAGE`, `EDIT_ONE_IMAGE`, `COMBINE_TWO_IMAGES`, or `COMBINE_THREE_IMAGES` route selected by `10-task-isolation.md`.

## Mandatory game-asset pipeline

Every game asset or character image must follow this pipeline:

1. Generate or edit the subject in ComfyUI against a **solid dark-green chroma-key greenscreen (DarkGreen-like, approximately `#006400`)**.
2. The greenscreen must be **matte, seamless, flat, uniform, textureless, and evenly lit**.
3. Keep the subject clearly separated from the backdrop so the dark green does not contaminate it.
4. Download the normal opaque ComfyUI result.
5. Run the bundled **ClearFrame component** (`clearframe.example.py`) on that image, in-process. Setting `"remove_background": True` on the image job does this automatically.
6. Treat the transparent PNG produced by ClearFrame as the final game asset.
7. Preserve the original dark-green source image as a fallback/debug artifact.

Do not consider the asset-generation pipeline complete until ClearFrame has successfully produced the transparent PNG, unless the user explicitly asks to keep the greenscreen version.

## Mandatory greenscreen prompt treatment

Append or integrate directions equivalent to all of the following into the final image-generation/edit prompt:

> Isolate the complete subject against a seamless solid matte dark-green chroma-key greenscreen. The background is flat, uniform, textureless, shadow-free, and evenly illuminated. Keep strong physical and lighting separation between the subject and the greenscreen. The dark-green background must not reflect, bounce, spill, bleed, rim-light, or cast any green tint onto the subject. No green contamination on skin, hair, fur, clothing, props, edges, glossy surfaces, metallic surfaces, glass, highlights, or shadows. Preserve clean neutral subject colors and a crisp silhouette suitable for chroma-key background removal.

The exact prose may be adapted to fit the subject, but **none of the anti-spill requirements may be omitted**. The model may not reproduce a hexadecimal color exactly; a consistent dark-green field with strong separation is more important than pixel-perfect `#006400`.

## Prevent green reflection and spill

The greenscreen must behave like a distant non-reflective background rather than an environmental light source.

Required visual constraints:

- no green bounce light on the subject;
- no green rim light or edge halo;
- no green reflections in eyes, glasses, armor, polished metal, vehicles, weapons, jewelry, wet surfaces, or other glossy materials;
- no green color cast in skin, hair, fur, clothing, props, or shadows;
- no green reflected on the floor or onto the underside of the subject;
- no green fog, bloom, glow, atmospheric scattering, or indirect illumination;
- no contact between the subject and visible green walls or background surfaces;
- neutral or subject-appropriate key/fill lighting must illuminate the asset independently from the background;
- preserve a clean silhouette with enough separation around hair, fur, thin accessories, spokes, antennae, fingers, and similar edges.

When the subject is reflective or metallic, explicitly strengthen the prompt with wording such as:

> All reflective and metallic surfaces reflect neutral studio surroundings only; they do not reflect the dark-green greenscreen.

## Subject colors that include green

Do not silently recolor an established character or asset merely to make keying easier. However, ClearFrame auto-detects and removes the green-screen color, so dark-green or similar green areas that belong to the subject can be difficult to separate reliably. If the requested design includes substantial dark-green/chroma-green material, preserve the requested design and flag this as a potential background-removal conflict to the calling application or user.

## Framing for reusable assets

Unless the user requests another framing:

- include the entire asset or character inside the frame;
- do not crop limbs, hair, weapons, vehicle parts, props, or silhouette details;
- leave comfortable dark-green margin around every edge of the subject;
- avoid cast shadows onto the greenscreen;
- keep the subject visually separated from the backdrop.

## ClearFrame component (bundled, in-process)

ClearFrame is a **shared component of this skill**, not a separate service. The application that requests game assets runs it in its own process: there is no ClearFrame server to start, no HTTP endpoint and no base URL to configure.

| File | For | Dependencies |
|---|---|---|
| `clearframe.example.py` | Python applications and the bundled entry points | Python 3 standard library only (Pillow is used for decoding if installed, which also allows JPEG/WebP input) |
| `clearframe.example.ts` | Node.js / Next.js applications | `sharp` (Node runtime, not Edge) |

Both files contain the same engine and give byte-identical output. It auto-detects the key colour from a 5% border band of every image, so there is no manual threshold, colour picker or hardcoded key colour. The output width and height always equal the input: the engine never resizes or crops.

Processing order: per-pixel alpha from green excess, then a 1 px feather confined to the cutout edge, then removal of the key colour from semi-transparent edge pixels, then green-spill suppression within 3 px of the transparent area. Opaque interior pixels keep their original colour.

### Automatic: `remove_background` job field

`TEXT_TO_IMAGE`, `EDIT_ONE_IMAGE`, `COMBINE_TWO_IMAGES` and `COMBINE_THREE_IMAGES` accept the optional boolean:

```python
"remove_background": True
```

- `True`: after the ComfyUI images are downloaded, each one is keyed and a transparent `<stem>-transparent.png` is written next to the greenscreen original. The original is kept as the fallback/debug artifact.
- `False` or omitted: no background removal.
- The value must be a real boolean. A non-boolean raises `TypeError` before anything is queued.

For game assets and character images, **always** set `remove_background` to `True` and use the greenscreen prompt treatment above. The field does not change the task type: it stays on the same atomic script/workflow pair.

### Direct use from Python

Load it the same way the entry points load `comfyui_api.example.py`:

```python
clearframe = load("clearframe", "clearframe.example.py")

transparent = clearframe.remove_green_screen_file("public/comfyui-results/hero-1.png")
# -> public/comfyui-results/hero-1-transparent.png

png_bytes = clearframe.remove_green_screen(image_bytes)  # bytes in, PNG bytes out
```

Command line:

```bash
python3 clearframe.example.py input.png [output.png]
```

### Direct use from Node.js / Next.js

Copy `clearframe.example.ts` into the application (for example `src/lib/clearframe.ts`) and install `sharp`:

```ts
import { removeGreenScreen, NoGreenScreenDetectedError } from "@/lib/clearframe";

const transparentPng: Buffer = await removeGreenScreen(greenscreenPngBuffer);
```

A Next.js route handler that calls it must declare `export const runtime = "nodejs"`.

### Errors

| Python | TypeScript | Meaning |
|---|---|---|
| `NoGreenScreenDetectedError` | `NoGreenScreenDetectedError` | The image decoded, but less than 30% of the border band is chroma green, so no greenscreen was detected. |
| `UnsupportedImageError` | error thrown by `sharp` | The input could not be decoded. The stdlib-only Python path accepts PNG only; ComfyUI always saves PNG. |

If `NoGreenScreenDetectedError` is raised, do not pretend transparency succeeded. Regenerate the asset with a more uniform, clearly visible dark-green greenscreen, wider margins and stronger separation/anti-spill instructions, then retry. Do not catch it and substitute the opaque image.

## Application integration rule

An application that uses this skill for game assets or character assets must expose the result of the **full pipeline**, not only the raw ComfyUI image, and it runs the whole pipeline itself:

```text
ComfyUI generate/edit (remove_background=True)
        ↓
opaque image on dark-green greenscreen   (kept as fallback/debug)
        ↓
ClearFrame component, in-process          (clearframe.example.py / .ts)
        ↓
transparent PNG, same width/height
        ↓
final downloadable/usable game asset
```

The application may keep both files internally, but the transparent PNG is the primary final asset. Do not make the application depend on a separately running ClearFrame server.
