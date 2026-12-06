"""ClearFrame green-screen background removal — shared, in-process component.

This is the ClearFrame chroma-key engine embedded in the ComfyUI skill so that an
application can turn a dark-green greenscreen render into a transparent PNG
itself. No ClearFrame server, HTTP call, or separate process is involved.

Pure Python standard library. PNG input is decoded with a built-in codec (ComfyUI
always saves PNG). If Pillow happens to be installed it is used for decoding, which
also allows JPEG/WebP input; it is never required.

Engine rules (identical to ClearFrame's `src/lib/chroma-key.ts`):
- the key color is auto-detected per image from a 5% border band; never hardcoded;
- output width/height always equal input width/height — never resized or cropped;
- per-pixel alpha is a smoothstep on green excess relative to the key's own excess;
- the alpha edge is feathered with a 3x3 box blur confined to a narrow boundary band;
- partially transparent edge pixels are unmixed from the key color (decontamination);
- green spill is pulled toward max(r, b) within 3 px of the transparent region.

Shared helper: entry points load it with the same `load()` pattern used for
`comfyui_api.example.py`. Standalone use:

    python3 clearframe.example.py input.png output.png
"""
from __future__ import annotations

import math
import struct
import sys
import zlib
from pathlib import Path
from typing import NamedTuple


class NoGreenScreenDetectedError(ValueError):
    """The image decoded, but no green-screen background could be auto-detected."""

    def __init__(self, message: str = "No green screen detected") -> None:
        super().__init__(message)


class UnsupportedImageError(ValueError):
    """The input could not be decoded as an image."""


class KeyColor(NamedTuple):
    r: float
    g: float
    b: float
    excess: float  # mean green excess g - max(r, b) of the key-color pixels


BORDER_FRACTION = 0.05
MIN_EXCESS = 10
MIN_CANDIDATE_RATIO = 0.3
LOW_THRESHOLD_FACTOR = 0.15
HIGH_THRESHOLD_FACTOR = 0.55
MIN_UNMIX_ALPHA = 0.5  # below this opacity the unmix amplifies noise into pink specks
SPILL_REACH = 3  # spill is only suppressed this close (in pixels) to a mostly transparent pixel


def _js_round(value: float) -> int:
    """JavaScript Math.round (half up), so results match the TypeScript engine."""
    return math.floor(value + 0.5)


# ---------------------------------------------------------------------------
# Engine (pure functions over packed RGB bytes)
# ---------------------------------------------------------------------------

def detect_key_color(rgb: bytes | bytearray, width: int, height: int) -> KeyColor:
    border_x = max(1, _js_round(width * BORDER_FRACTION))
    border_y = max(1, _js_round(height * BORDER_FRACTION))

    sampled = candidates = 0
    sum_r = sum_g = sum_b = sum_excess = 0

    for y in range(height):
        full_row = y < border_y or y >= height - border_y
        row = y * width
        for x in range(width):
            if not (full_row or x < border_x or x >= width - border_x):
                continue
            sampled += 1
            i = (row + x) * 3
            r, g, b = rgb[i], rgb[i + 1], rgb[i + 2]
            excess = g - (r if r > b else b)
            if g > r and g > b and excess > MIN_EXCESS:
                candidates += 1
                sum_r += r
                sum_g += g
                sum_b += b
                sum_excess += excess

    if sampled == 0 or candidates / sampled < MIN_CANDIDATE_RATIO:
        raise NoGreenScreenDetectedError()

    return KeyColor(
        r=sum_r / candidates,
        g=sum_g / candidates,
        b=sum_b / candidates,
        excess=sum_excess / candidates,
    )


def compute_alpha(r: int, g: int, b: int, key: KeyColor) -> int:
    """Smoothstep on green excess: 255 below lowT, 0 above highT, smooth ramp between."""
    low_t = key.excess * LOW_THRESHOLD_FACTOR
    high_t = key.excess * HIGH_THRESHOLD_FACTOR
    excess = g - max(r, b)
    if excess <= low_t:
        return 255
    if excess >= high_t:
        return 0
    t = (excess - low_t) / (high_t - low_t)
    return _js_round(255 * (1 - t * t * (3 - 2 * t)))


def suppress_spill(r: float, g: float, b: float, key: KeyColor) -> tuple[float, float, float]:
    """Pull green toward max(r, b); weight grows with the pixel's own excess, full from lowT up."""
    green_excess = max(0, g - max(r, b))
    weight = min(1, green_excess / (key.excess * LOW_THRESHOLD_FACTOR))
    return r, g - weight * green_excess, b


def decontaminate(r: float, g: float, b: float, alpha: int, key: KeyColor) -> tuple[float, float, float]:
    """Remove the key color's share from a partially transparent pixel (unmix)."""
    if alpha <= 0 or alpha >= 255:
        return r, g, b
    a = max(alpha / 255, MIN_UNMIX_ALPHA)
    inv = 1 - a
    return (
        min(255, max(0, (r - inv * key.r) / a)),
        min(255, max(0, (g - inv * key.g) / a)),
        min(255, max(0, (b - inv * key.b) / a)),
    )


# Masks are one byte (0/1) per pixel. Each row is handled as one big integer, so shifting
# by 8 bits moves the whole row one pixel; OR-ing shifted rows dilates without per-pixel loops.

def _threshold(plane: bytes | bytearray, below_128: bool) -> bytes:
    table = bytes((1 if (v < 128) == below_128 else 0) for v in range(256))
    return bytes(plane).translate(table)


def dilate(mask: bytes, width: int, height: int, radius: int) -> bytes:
    """Grow the set pixels of a 0/1 byte mask by `radius` (square neighbourhood)."""
    full = (1 << (8 * width)) - 1
    rows = []
    for y in range(height):
        row = int.from_bytes(mask[y * width:(y + 1) * width], "big")
        grown = row
        for k in range(1, radius + 1):
            grown |= (row << (8 * k)) | (row >> (8 * k))
        rows.append(grown & full)
    out = bytearray()
    for y in range(height):
        acc = 0
        for ny in range(max(0, y - radius), min(height - 1, y + radius) + 1):
            acc |= rows[ny]
        out += acc.to_bytes(width, "big")
    return bytes(out)


def _and_masks(a: bytes, b: bytes) -> bytes:
    n = len(a)
    return (int.from_bytes(a, "big") & int.from_bytes(b, "big")).to_bytes(n, "big")


def feather_alpha(alpha: bytes | bytearray, width: int, height: int) -> bytearray:
    """Radius-1 box blur of the alpha plane, applied only in a narrow band around the boundary."""
    near_low = dilate(_threshold(alpha, True), width, height, 1)
    near_high = dilate(_threshold(alpha, False), width, height, 1)
    band = dilate(_and_masks(near_low, near_high), width, height, 1)

    out = bytearray(alpha)  # reads from `alpha`, writes to the copy: no feedback
    i = band.find(1)
    while i != -1:
        y, x = divmod(i, width)
        total = count = 0
        for ny in range(max(0, y - 1), min(height - 1, y + 1) + 1):
            base = ny * width
            for nx in range(max(0, x - 1), min(width - 1, x + 1) + 1):
                total += alpha[base + nx]
                count += 1
        out[i] = _js_round(total / count)
        i = band.find(1, i + 1)
    return out


def key_rgb_to_rgba(rgb: bytes | bytearray, width: int, height: int) -> bytearray:
    """Packed RGB in -> packed RGBA out, same dimensions. Raises NoGreenScreenDetectedError.

    Pipeline: per-pixel alpha -> edge-limited feather -> edge decontamination ->
    spill suppression near the outline.
    """
    key = detect_key_color(rgb, width, height)
    low_t = key.excess * LOW_THRESHOLD_FACTOR
    high_t = key.excess * HIGH_THRESHOLD_FACTOR
    span = high_t - low_t
    floor = math.floor
    pixels = width * height

    keyed = bytearray(pixels)
    for p in range(pixels):
        i = p * 3
        r, g, b = rgb[i], rgb[i + 1], rgb[i + 2]
        excess = g - (r if r > b else b)
        if excess <= low_t:
            keyed[p] = 255
        elif excess < high_t:
            t = (excess - low_t) / span
            keyed[p] = floor(255 * (1 - t * t * (3 - 2 * t)) + 0.5)

    alpha = feather_alpha(keyed, width, height)
    near_outline = dilate(_threshold(alpha, True), width, height, SPILL_REACH)

    out = bytearray(pixels * 4)
    out[0::4] = rgb[0::3]
    out[1::4] = rgb[1::3]
    out[2::4] = rgb[2::3]
    out[3::4] = alpha
    for p in range(pixels):
        k = keyed[p]
        a = alpha[p] if k == 0 else k
        partial = 0 < a < 255
        if not partial and not near_outline[p]:
            continue  # colour is unchanged
        i = p * 3
        r, g, b = rgb[i], rgb[i + 1], rgb[i + 2]
        if partial:
            r, g, b = decontaminate(r, g, b, a, key)
        if near_outline[p]:
            r, g, b = suppress_spill(r, g, b, key)
        o = p * 4
        out[o] = floor(r + 0.5)
        out[o + 1] = floor(g + 0.5)
        out[o + 2] = floor(b + 0.5)
    return out


# ---------------------------------------------------------------------------
# Minimal PNG codec (stdlib only)
# ---------------------------------------------------------------------------

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def _unfilter(raw: bytes, width: int, height: int, bpp: int) -> bytearray:
    stride = width * bpp
    out = bytearray(height * stride)
    prev = bytearray(stride)
    pos = 0
    for y in range(height):
        ftype = raw[pos]
        line = bytearray(raw[pos + 1:pos + 1 + stride])
        pos += 1 + stride
        if ftype == 1:
            for i in range(bpp, stride):
                line[i] = (line[i] + line[i - bpp]) & 0xFF
        elif ftype == 2:
            for i in range(stride):
                line[i] = (line[i] + prev[i]) & 0xFF
        elif ftype == 3:
            for i in range(stride):
                left = line[i - bpp] if i >= bpp else 0
                line[i] = (line[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif ftype == 4:
            for i in range(stride):
                a = line[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pred = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                line[i] = (line[i] + pred) & 0xFF
        elif ftype != 0:
            raise UnsupportedImageError(f"Invalid PNG filter type {ftype}.")
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return out


def _decode_png(data: bytes) -> tuple[bytearray, int, int]:
    if not data.startswith(_PNG_SIGNATURE):
        raise UnsupportedImageError("Not a PNG file (install Pillow to accept JPEG/WebP).")
    pos = len(_PNG_SIGNATURE)
    idat = bytearray()
    palette = b""
    ihdr = None
    while pos + 8 <= len(data):
        length, ctype = struct.unpack(">I4s", data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            ihdr = struct.unpack(">IIBBBBB", body)
        elif ctype == b"PLTE":
            palette = body
        elif ctype == b"IDAT":
            idat += body
        elif ctype == b"IEND":
            break
    if ihdr is None:
        raise UnsupportedImageError("PNG has no IHDR chunk.")
    width, height, depth, color_type, _, _, interlace = ihdr
    if interlace:
        raise UnsupportedImageError("Interlaced PNG is not supported without Pillow.")
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}.get(color_type)
    if channels is None or depth not in (8, 16) or (color_type == 3 and depth != 8):
        raise UnsupportedImageError(
            f"PNG color type {color_type} / bit depth {depth} is not supported without Pillow."
        )
    sample_bytes = depth // 8
    pixels = _unfilter(zlib.decompress(bytes(idat)), width, height, channels * sample_bytes)
    if sample_bytes == 2:  # 16-bit: keep the high byte
        pixels = pixels[0::2]

    n = width * height
    rgb = bytearray(n * 3)
    if color_type == 2:
        rgb[:] = pixels
    elif color_type == 6:
        rgb[0::3] = pixels[0::4]
        rgb[1::3] = pixels[1::4]
        rgb[2::3] = pixels[2::4]
    elif color_type in (0, 4):
        gray = pixels[0::channels]
        rgb[0::3] = gray
        rgb[1::3] = gray
        rgb[2::3] = gray
    else:  # palette
        for i, idx in enumerate(pixels):
            rgb[i * 3:i * 3 + 3] = palette[idx * 3:idx * 3 + 3]
    return rgb, width, height


def _png_chunk(ctype: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body)) + ctype + body + struct.pack(">I", zlib.crc32(ctype + body))


def encode_png_rgba(rgba: bytes | bytearray, width: int, height: int) -> bytes:
    stride = width * 4
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        raw += rgba[y * stride:(y + 1) * stride]
    return (
        _PNG_SIGNATURE
        + _png_chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0))
        + _png_chunk(b"IDAT", zlib.compress(bytes(raw), 6))
        + _png_chunk(b"IEND", b"")
    )


def decode_to_rgb(data: bytes) -> tuple[bytearray, int, int]:
    """Decode image bytes to packed 8-bit RGB. Uses Pillow when installed, else the PNG codec."""
    try:
        from PIL import Image  # type: ignore[import-not-found]
    except ImportError:
        return _decode_png(data)
    import io

    try:
        with Image.open(io.BytesIO(data)) as image:
            rgb = image.convert("RGB")
            return bytearray(rgb.tobytes()), rgb.width, rgb.height
    except Exception as exc:  # noqa: BLE001 - any decode failure is "unsupported"
        raise UnsupportedImageError(f"Could not decode image: {exc}") from exc


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def remove_green_screen(data: bytes) -> bytes:
    """Image bytes on a greenscreen -> transparent PNG bytes with identical dimensions."""
    rgb, width, height = decode_to_rgb(data)
    return encode_png_rgba(key_rgb_to_rgba(rgb, width, height), width, height)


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

    Raises NoGreenScreenDetectedError if any image has no detectable greenscreen —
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
