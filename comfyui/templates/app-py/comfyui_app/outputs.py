"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.
Output selection from history and byte validation of downloads (design 7, steps 4-5)."""
from __future__ import annotations

from typing import Optional

from .client import OutputFile
from .workflows import OutputSelector


def select_outputs(outputs, selector: OutputSelector, graph: dict) -> list:
    """The task's expected files (OutputFile) from a history entry's outputs, in node order."""
    if not isinstance(outputs, dict):
        return []
    if selector.nodes:
        nodes = list(selector.nodes)
    else:
        nodes = [nid for nid in outputs if (graph.get(nid) or {}).get("class_type", "") in selector.class_types]
    files = []
    for nid in nodes:
        node = outputs.get(nid)
        if not isinstance(node, dict):
            continue
        for lst in node.values():
            if not isinstance(lst, list):
                continue
            for item in lst:
                if not isinstance(item, dict):
                    continue
                filename = item.get("filename")
                if not isinstance(filename, str) or not filename:
                    continue
                typ = item.get("type")
                if (typ if typ is not None else "output") != selector.type:
                    continue
                dot = filename.rfind(".")
                ext = filename[dot:].lower() if dot >= 0 else filename.lower()
                if ext not in selector.extensions:
                    continue
                sub = item.get("subfolder")
                files.append(OutputFile(filename, sub if isinstance(sub, str) else "", selector.type))
    return files


def _u32(b: bytes, o: int) -> int:
    return int.from_bytes(b[o:o + 4], "big")


def _u16(b: bytes, o: int) -> int:
    return int.from_bytes(b[o:o + 2], "big")


def image_info(b: bytes) -> Optional[dict]:
    """{'mime', 'width', 'height'} of a PNG, JPEG or WebP, or None when the bytes are not one of them."""
    n = len(b)
    if n >= 24 and b[0] == 0x89 and b[1:4] == b"PNG" and b[12:16] == b"IHDR":
        return {"mime": "image/png", "width": _u32(b, 16), "height": _u32(b, 20)}
    if n >= 4 and b[0] == 0xFF and b[1] == 0xD8:
        o = 2
        while o + 9 < n:
            if b[o] != 0xFF:
                return None
            marker = b[o + 1]
            if marker == 0xD8 or marker == 0x01 or 0xD0 <= marker <= 0xD7:
                o += 2
                continue
            length = _u16(b, o + 2)
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                return {"mime": "image/jpeg", "width": _u16(b, o + 7), "height": _u16(b, o + 5)}
            o += 2 + length
        return None
    if n >= 30 and b[0:4] == b"RIFF" and b[8:12] == b"WEBP":
        chunk = b[12:16]
        if chunk == b"VP8X":
            return {
                "mime": "image/webp",
                "width": 1 + (b[24] | (b[25] << 8) | (b[26] << 16)),
                "height": 1 + (b[27] | (b[28] << 8) | (b[29] << 16)),
            }
        if chunk == b"VP8L":
            bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)
            return {"mime": "image/webp", "width": 1 + (bits & 0x3FFF), "height": 1 + ((bits >> 14) & 0x3FFF)}
        if chunk == b"VP8 ":
            return {
                "mime": "image/webp",
                "width": (b[26] | (b[27] << 8)) & 0x3FFF,
                "height": (b[28] | (b[29] << 8)) & 0x3FFF,
            }
    return None


def validate_output(kind: str, b: bytes) -> Optional[str]:
    """The MIME type when the bytes are a valid, non-empty file of the kind, else None."""
    if not b:
        return None
    b = bytes(b)
    if kind == "image":
        info = image_info(b)
        return info["mime"] if info and info["width"] > 0 and info["height"] > 0 else None
    if kind == "video":
        return "video/mp4" if len(b) >= 12 and b[4:8] == b"ftyp" else None
    # audio: ID3 tag or an MPEG audio frame sync
    if len(b) >= 3 and b[0:3] == b"ID3":
        return "audio/mpeg"
    if len(b) >= 2 and b[0] == 0xFF and (b[1] & 0xE0) == 0xE0:
        return "audio/mpeg"
    return None
