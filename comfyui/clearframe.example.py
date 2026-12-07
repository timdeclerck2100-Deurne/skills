"""ClearFrame green-screen background removal for the example runners.

The ClearFrame chroma-key engine now lives in the app module (templates/app-py, comfyui_app.background,
pure Python standard library, moved unchanged). This file re-exports it under the old names and keeps
the file helpers and the command line the runners use. No ClearFrame server, HTTP call, or separate
process is involved.

Engine rules (identical to the TypeScript engine):
- the key color is auto-detected per image from a 5% border band; never hardcoded;
- output width/height always equal input width/height; never resized or cropped;
- per-pixel alpha is a smoothstep on green excess relative to the key's own excess;
- the alpha edge is feathered with a 3x3 box blur confined to a narrow boundary band;
- partially transparent edge pixels are unmixed from the key color (decontamination);
- green spill is pulled toward max(r, b) within 3 px of the transparent region.

Standalone use:

    python3 clearframe.example.py input.png output.png
"""
from __future__ import annotations

import sys
from pathlib import Path

_APP = str(Path(__file__).resolve().parent / "templates" / "app-py")
if _APP not in sys.path:
    sys.path.insert(0, _APP)

from comfyui_app.background import (  # noqa: E402,F401
    BORDER_FRACTION,
    HIGH_THRESHOLD_FACTOR,
    LOW_THRESHOLD_FACTOR,
    MIN_CANDIDATE_RATIO,
    MIN_EXCESS,
    MIN_UNMIX_ALPHA,
    SPILL_REACH,
    KeyColor,
    NoGreenScreenDetectedError,
    UnsupportedImageError,
    compute_alpha,
    decode_to_rgb,
    decontaminate,
    detect_key_color,
    dilate,
    encode_png_rgba,
    feather_alpha,
    key_rgb_to_rgba,
    remove_green_screen,
    suppress_spill,
)


def transparent_path_for(source: Path) -> Path:
    return source.with_name(f"{source.stem}-transparent.png")


def remove_green_screen_file(source: str | Path, target: str | Path | None = None) -> Path:
    """Key `source` and write the transparent PNG. The greenscreen original is kept.

    Default target: `<stem>-transparent.png` next to the source.
    """
    source = Path(source)
    target = Path(target) if target is not None else transparent_path_for(source)
    png = remove_green_screen(source.read_bytes())
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(png)
    return target


def validate_remove_background(value: object) -> bool:
    """Validate the optional `remove_background` job field before ComfyUI is queued."""
    if not isinstance(value, bool):
        raise TypeError("remove_background must be a boolean")
    return value


def remove_backgrounds(paths: list[Path]) -> list[Path]:
    """Key every downloaded image; returns the transparent PNG paths (originals are kept).

    Raises NoGreenScreenDetectedError if any image has no detectable greenscreen;
    never report transparency that did not happen.
    """
    return [remove_green_screen_file(path) for path in paths]


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit("usage: python3 clearframe.example.py INPUT [OUTPUT.png]")
    try:
        print(remove_green_screen_file(sys.argv[1], sys.argv[2] if len(sys.argv) == 3 else None))
    except (NoGreenScreenDetectedError, UnsupportedImageError) as error:
        sys.exit(f"{type(error).__name__}: {error}")
