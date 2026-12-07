"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
Approved aspect ratios (skill 06-aspect-ratios.md): near one megapixel, divisible by 16."""
from __future__ import annotations

from .errors import config_error

ASPECT_RATIOS = {
    "1:1": (1008, 1008),
    "2:3": (832, 1248),
    "3:2": (1248, 832),
    "3:4": (864, 1152),
    "4:3": (1152, 864),
    "9:16": (752, 1328),
    "16:9": (1328, 752),
}


def size_for(ratio: str) -> tuple:
    """(width, height) for an approved ratio; anything else is a config error."""
    if not isinstance(ratio, str) or ratio not in ASPECT_RATIOS:
        raise config_error(f"Unsupported aspect ratio; use one of {', '.join(ASPECT_RATIOS)}.")
    return ASPECT_RATIOS[ratio]
