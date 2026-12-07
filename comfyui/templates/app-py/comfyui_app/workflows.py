"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

One builder per atomic task type (skill task-routing.json); no universal builder. Loads the skill's
workflow JSON files unchanged (byte copies in the `workflows` folder next to this file) and fills only
their documented placeholders (design 6.2). Never rebuilds a graph. A placeholder that occurs a
different number of times than expected, or any other `<...>` left in the template, is a fatal
config error. Builders never perform I/O except reading the workflow file. Input is a dict with
snake_case keys. `images` / `image` are the uploaded names, in role order.
"""
from __future__ import annotations

import json
import math
import os
import re
import secrets
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Callable, Optional

from .errors import config_error
from .lora import set_optional_lora
from .sizes import size_for

# ---------------------------------------------------------------------------------------------
# Template handling
# ---------------------------------------------------------------------------------------------


@dataclass
class OutputSelector:
    """Which history outputs are the task's result (same shape as the TypeScript module)."""

    kind: str  # 'image' | 'video' | 'audio'
    nodes: list = field(default_factory=list)  # output node IDs; empty = every node of class_types
    class_types: list = field(default_factory=list)
    extensions: list = field(default_factory=list)  # lower case, with the dot
    type: str = "output"


@dataclass
class BuiltWorkflow:
    graph: dict
    output_selector: OutputSelector
    expected_kind: str
    #: The workflow file the graph came from (for capability checks and logs).
    workflow: str
    #: The optional LoRA node of this workflow, if any.
    lora_node: Optional[str] = None


@dataclass
class Fill:
    placeholder: str
    count: int  # how often the placeholder occurs in the file
    value: object
    kind: str  # 'raw': an unquoted JSON number; 'str': inside a JSON string


_PLACEHOLDER = re.compile(r'<[^<>"\n]*>')


def workflows_dir() -> Path:
    """COMFY_WORKFLOWS_DIR, else the `workflows` folder next to this file, else ./comfyui_app/workflows."""
    env = os.environ.get("COMFY_WORKFLOWS_DIR")
    if env:
        return Path(env).resolve()
    here = Path(__file__).resolve().parent / "workflows"
    if (here / "flux.json").is_file():
        return here
    return Path.cwd() / "comfyui_app" / "workflows"


def read_workflow_text(file: str) -> str:
    full = workflows_dir() / file
    try:
        return full.read_bytes().decode("utf-8")
    except OSError:
        raise config_error(f"Workflow file missing: {file}.") from None


def materialize(file: str, fills: list) -> dict:
    """Fills the placeholders and parses the graph; a wrapped `{"prompt": {...}}` file is unwrapped."""
    text = read_workflow_text(file)
    for i, f in enumerate(fills):
        found = text.count(f.placeholder)
        if found != f.count:
            raise config_error(f"Workflow {file}: expected {f.placeholder} {f.count} time(s), found {found}.")
        text = text.replace(f.placeholder, f"\u0000{i}\u0000")
    left = _PLACEHOLDER.search(text)
    if left:
        raise config_error(f"Workflow {file}: unresolved placeholder {left.group(0)}.")

    def fill(match: re.Match) -> str:
        f = fills[int(match.group(1))]
        if f.kind == "raw":
            v = f.value
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
                raise config_error(f"Workflow {file}: {f.placeholder} needs a number.")
            return str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)
        return json.dumps(str(f.value), ensure_ascii=False)[1:-1]

    text = re.sub("\u0000(\\d+)\u0000", fill, text)
    try:
        parsed = json.loads(text)
    except ValueError:
        raise config_error(f"Workflow {file} is not valid JSON after filling its placeholders.") from None
    graph = _unwrap(parsed)
    if graph is None:
        raise config_error(f"Workflow {file} does not contain an API-format graph.")
    return graph


def _unwrap(parsed) -> Optional[dict]:
    if not isinstance(parsed, dict):
        return None
    inner = parsed.get("prompt")
    graph = inner if isinstance(inner, dict) else parsed
    if not graph or not all(isinstance(n, dict) and isinstance(n.get("class_type"), str) for n in graph.values()):
        return None
    return graph


def expect_node(graph: dict, file: str, node_id: str, class_type: str) -> dict:
    """Asserts the documented node exists with the documented class (catches a changed workflow)."""
    node = graph.get(node_id)
    if not isinstance(node, dict) or node.get("class_type") != class_type:
        raise config_error(f"Workflow {file}: node {node_id} is not {class_type}.")
    return node


# ---------------------------------------------------------------------------------------------
# Shared input checks
# ---------------------------------------------------------------------------------------------

MAX_TEXT = 10_000
_UNRESOLVED = re.compile(r"<[^<>]*>")
_SAFE_PREFIX = re.compile(r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*")


def _utf16_len(s: str) -> int:
    return len(s.encode("utf-16-le")) // 2


def check_text(name: str, value, *, allow_empty: bool = False) -> str:
    if not isinstance(value, str):
        raise config_error(f"{name} must be a string.")
    if not allow_empty and not value.strip():
        raise config_error(f"{name} must not be empty.")
    if _utf16_len(value) > MAX_TEXT:
        raise config_error(f"{name} is longer than {MAX_TEXT} characters.")
    if _UNRESOLVED.search(value):
        raise config_error(f"{name} contains an unresolved <...> placeholder.")
    return value


def check_seed(seed) -> int:
    if seed is None:
        return secrets.randbelow(2**31)
    if isinstance(seed, float) and seed.is_integer():
        seed = int(seed)
    if isinstance(seed, bool) or not isinstance(seed, int) or seed < 0 or seed > 2**53 - 1:
        raise config_error("seed must be a non-negative integer.")
    return seed


def check_bool(name: str, value, fallback: bool) -> bool:
    if value is None:
        return fallback
    if not isinstance(value, bool):
        raise config_error(f"{name} must be a boolean.")
    return value


def apply_prefix(node: dict, prefix) -> None:
    """The SaveImage/SaveVideo filename_prefix: the workflow's own (with date and time) unless the app sets one."""
    if prefix is None:
        return
    if not isinstance(prefix, str) or not _SAFE_PREFIX.fullmatch(prefix):
        raise config_error("prefix may contain only letters, digits, _, - and /.")
    node["inputs"]["filename_prefix"] = prefix


def date_parts(now: Optional[datetime]) -> tuple:
    """(YYYY-MM-DD, HHMM) of `now` (local time; default the current time)."""
    if now is None:
        d = datetime.now()
    elif isinstance(now, datetime):
        d = now.astimezone() if now.tzinfo is not None else now
    else:
        raise config_error("now must be a datetime.")
    return f"{d.year:04d}-{d.month:02d}-{d.day:02d}", f"{d.hour:02d}{d.minute:02d}"


def check_image_names(images, count: int) -> list:
    if not isinstance(images, (list, tuple)) or len(images) != count:
        raise config_error(f"This task needs exactly {count} uploaded image name(s).")
    out = []
    for i, name in enumerate(images):
        if not isinstance(name, str) or not name.strip() or _UNRESOLVED.search(name):
            raise config_error(f"Image {i + 1} needs an uploaded image name.")
        out.append(name)
    return out


def image_selector() -> OutputSelector:
    return OutputSelector("image", [], ["SaveImage"], [".png", ".jpg", ".jpeg", ".webp"], "output")


def _input_dict(input, what: str) -> dict:
    if not isinstance(input, dict):
        raise config_error(f"Missing {what} input.")
    return input


# ---------------------------------------------------------------------------------------------
# TEXT_TO_IMAGE: flux.json or krea2.json. Never takes source images.
# ---------------------------------------------------------------------------------------------

_MODELS = {
    "flux": dict(file="flux.json", prompt="95", sampler="106", latent="97", latent_class="EmptyFlux2LatentImage", save="105", lora="103"),
    "krea2": dict(file="krea2.json", prompt="4", sampler="6", latent="7", latent_class="EmptyLatentImage", save="11", lora="3"),
}


def build_text_to_image(input: dict) -> BuiltWorkflow:
    """input: model ('flux' | 'krea2'), prompt, aspect_ratio, seed?, use_lora=True, prefix?, now?"""
    input = _input_dict(input, "text-to-image")
    if "images" in input:
        raise config_error("TEXT_TO_IMAGE takes no source images.")
    model = input.get("model")
    if not isinstance(model, str) or model not in _MODELS:
        raise config_error("model must be 'flux' or 'krea2'.")
    m = _MODELS[model]
    prompt = check_text("prompt", input.get("prompt"))
    width, height = size_for(input.get("aspect_ratio"))
    seed = check_seed(input.get("seed"))
    use_lora = check_bool("use_lora", input.get("use_lora"), True)
    date, time_ = date_parts(input.get("now"))
    graph = materialize(
        m["file"],
        [
            Fill("<Enter text prompt>", 1, prompt, "str"),
            Fill("<Enter width>", 1, width, "raw"),
            Fill("<enter height>", 1, height, "raw"),
            Fill("<enter seed>", 1, seed, "raw"),
            Fill("< enter current date format YYYY-MM-DD>", 1, date, "str"),
            Fill("<enter time in hours and minutes>", 1, time_, "str"),
        ],
    )
    expect_node(graph, m["file"], m["prompt"], "CLIPTextEncode")
    expect_node(graph, m["file"], m["sampler"], "KSampler")
    expect_node(graph, m["file"], m["latent"], m["latent_class"])
    apply_prefix(expect_node(graph, m["file"], m["save"], "SaveImage"), input.get("prefix"))
    set_optional_lora(graph, m["lora"], use_lora)
    return BuiltWorkflow(graph, image_selector(), "image", m["file"], m["lora"])


# ---------------------------------------------------------------------------------------------
# EDIT_ONE_IMAGE, COMBINE_TWO_IMAGES, COMBINE_THREE_IMAGES: one builder each, fixed image counts.
# ---------------------------------------------------------------------------------------------

_LAYOUTS = {
    1: dict(file="flux-image-edit.json", prompt="5", sampler="9", latent="18", save="11", lora="16", images=["4"]),
    2: dict(file="flux-2-image-edit.json", prompt="107", sampler="127", latent="130", save="94", lora="126", images=["76", "81"]),
    3: dict(file="flux-3-image-edit.json", prompt="107", sampler="127", latent="130", save="94", lora="126", images=["76", "81", "136"]),
}


def _build_edit(count: int, input) -> BuiltWorkflow:
    input = _input_dict(input, "image-edit")
    lay = _LAYOUTS[count]
    images = check_image_names(input.get("images"), count)
    prompt = check_text("prompt", input.get("prompt"))
    width, height = size_for(input.get("aspect_ratio"))
    seed = check_seed(input.get("seed"))
    use_lora = check_bool("use_lora", input.get("use_lora"), True)
    date, time_ = date_parts(input.get("now"))
    fills = [
        Fill("<PROMPT>", 1, prompt, "str"),
        Fill("<WIDTH>", 1, width, "str"),
        Fill("<HEIGHT>", 1, height, "str"),
        Fill("<SEED>", 1, seed, "str"),
        Fill("<DATE>", 1, date, "str"),
        Fill("<TIME>", 1, time_, "str"),
    ] + [Fill(f"<COMFYUI_INPUT_IMAGE_{i + 1}>", 1, name, "str") for i, name in enumerate(images)]
    graph = materialize(lay["file"], fills)
    # Quoted numeric placeholders become real numbers, exactly as the runners set them.
    expect_node(graph, lay["file"], lay["prompt"], "CLIPTextEncode")
    expect_node(graph, lay["file"], lay["sampler"], "KSampler")["inputs"]["seed"] = seed
    expect_node(graph, lay["file"], lay["latent"], "EmptyFlux2LatentImage")["inputs"].update(width=width, height=height)
    for node_id in lay["images"]:
        expect_node(graph, lay["file"], node_id, "LoadImage")
    apply_prefix(expect_node(graph, lay["file"], lay["save"], "SaveImage"), input.get("prefix"))
    set_optional_lora(graph, lay["lora"], use_lora)
    return BuiltWorkflow(graph, image_selector(), "image", lay["file"], lay["lora"])


def build_edit_one_image(input: dict) -> BuiltWorkflow:
    """input: prompt, aspect_ratio, seed?, use_lora=True, prefix?, now?, images=[name]"""
    return _build_edit(1, input)


def build_combine_two_images(input: dict) -> BuiltWorkflow:
    """Same input, images=[name, name]."""
    return _build_edit(2, input)


def build_combine_three_images(input: dict) -> BuiltWorkflow:
    """Same input, images=[name, name, name]."""
    return _build_edit(3, input)


# ---------------------------------------------------------------------------------------------
# LTX23_IMAGE_TO_VIDEO: one uploaded image, 24 fps, 0 < duration <= 15 s, 1280x720.
# use_lora toggles only node 184 ("Optional LoRAs"); node 132 (distilled LoRA) always stays on.
# ---------------------------------------------------------------------------------------------

LTX_MODELS = ("10Eros_v1-Q4_K_M.gguf", "ltx-2.3-22b-dev-Q4_K_M.gguf")
DEFAULT_LTX_MODEL = LTX_MODELS[0]

#: The skill's fixed typical negative prompt. Code-owned: never written by a model.
DEFAULT_LTX_NEGATIVE = (
    "flicker, jitter, warped anatomy, duplicate limbs, identity drift, changing clothes, "
    "object duplication, sudden camera jump"
)

LTX_FPS = 24
LTX_MAX_SECONDS = 15
LTX_SIZE = {"width": 1280, "height": 720}
_LTX_FILE = "LTX23_Image2video.json"


def frames_for(duration_seconds: float) -> int:
    """Frames = round(duration x 24), half up, at least 1."""
    return max(1, math.floor(duration_seconds * LTX_FPS + 0.5))


def _is_number(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def build_image_to_video(input: dict) -> BuiltWorkflow:
    """input: prompt, negative_prompt?, duration_seconds, model?, seed?, use_lora=True, image, prefix?, now?"""
    input = _input_dict(input, "image-to-video")
    prompt = check_text("prompt", input.get("prompt"))
    negative = input.get("negative_prompt")
    negative = check_text("negative_prompt", DEFAULT_LTX_NEGATIVE if negative is None else negative, allow_empty=True)
    d = input.get("duration_seconds")
    if not _is_number(d) or d <= 0 or d > LTX_MAX_SECONDS:
        raise config_error(f"duration_seconds must be greater than 0 and at most {LTX_MAX_SECONDS}.")
    model = input.get("model")
    model = DEFAULT_LTX_MODEL if model is None else model
    if not isinstance(model, str) or model not in LTX_MODELS:
        raise config_error(f"Unsupported LTX-2.3 model; use one of {', '.join(LTX_MODELS)}.")
    image = check_image_names([input.get("image")], 1)[0]
    seed = check_seed(input.get("seed"))
    use_lora = check_bool("use_lora", input.get("use_lora"), True)
    date, time_ = date_parts(input.get("now"))
    f = _LTX_FILE
    graph = materialize(
        f,
        [
            Fill("<Enter positive prompt>", 1, prompt, "str"),
            Fill("<enter negative prompt>", 1, negative, "str"),
            Fill("<Enter width>", 1, LTX_SIZE["width"], "raw"),
            Fill("<enter height>", 1, LTX_SIZE["height"], "raw"),
            Fill("<total frames calculated runtime in seconds multiplied by 24 frames per second>", 1, frames_for(d), "raw"),
            Fill("<enter seed>", 2, seed, "raw"),
            Fill("<Enter LTX-2.3 model filename>", 1, model, "str"),
            Fill("< enter current date format YYYY-MM-DD>", 1, date, "str"),
            Fill("<enter time in hours and minutes>", 1, time_, "str"),
            Fill("<location of imput image 1 after uploading it to comfyui. location will be in response from comfyui>", 1, image, "str"),
        ],
    )
    expect_node(graph, f, "121", "CLIPTextEncode")
    expect_node(graph, f, "110", "CLIPTextEncode")
    expect_node(graph, f, "111", "EmptyImage")
    expect_node(graph, f, "112", "PrimitiveInt")
    expect_node(graph, f, "114", "RandomNoise")
    expect_node(graph, f, "115", "RandomNoise")
    expect_node(graph, f, "187", "UnetLoaderGGUF")
    expect_node(graph, f, "191", "LoadImage")
    expect_node(graph, f, "132", "LoraLoaderModelOnly")
    apply_prefix(expect_node(graph, f, "75", "SaveVideo"), input.get("prefix"))
    set_optional_lora(graph, "184", use_lora)
    return BuiltWorkflow(graph, OutputSelector("video", ["75"], [], [".mp4"], "output"), "video", f, "184")


# ---------------------------------------------------------------------------------------------
# MUSIC_GENERATION with YuE2: style + lyrics (or an instrumental section script). No LoRA field.
# ---------------------------------------------------------------------------------------------

_MUSIC_FILE = "audio_yue2_text2music.json"


def build_music(input: dict) -> BuiltWorkflow:
    """input: style, lyrics, abc_planning=True, planning_mode='full'|'melody', max_duration_seconds=120, seed?"""
    input = _input_dict(input, "music")
    if "use_lora" in input:
        raise config_error("MUSIC_GENERATION has no LoRA option.")
    style = check_text("style", input.get("style"))
    lyrics = check_text("lyrics", input.get("lyrics"), allow_empty=True)
    planning = check_bool("abc_planning", input.get("abc_planning"), True)
    mode = input.get("planning_mode")
    mode = "full" if mode is None else mode
    if mode not in ("full", "melody"):
        raise config_error("planning_mode must be 'full' or 'melody'.")
    max_duration = input.get("max_duration_seconds")
    max_duration = 120 if max_duration is None else max_duration
    if not _is_number(max_duration) or max_duration <= 0:
        raise config_error("max_duration_seconds must be a positive number.")
    seed = check_seed(input.get("seed"))
    f = _MUSIC_FILE
    graph = materialize(f, [])
    expect_node(graph, f, "33:36", "PrimitiveStringMultiline")["inputs"]["value"] = style
    expect_node(graph, f, "33:37", "PrimitiveStringMultiline")["inputs"]["value"] = lyrics
    expect_node(graph, f, "33:34", "SeedNode")["inputs"]["seed"] = seed
    expect_node(graph, f, "33:31", "PrimitiveBoolean")["inputs"]["value"] = planning
    abc = expect_node(graph, f, "33:24", "YuE2GenerateABC")
    gen = expect_node(graph, f, "33:25", "YuE2GenerateMusic")
    if planning:
        abc["inputs"]["mode"] = mode
        gen["inputs"]["mode"] = mode
    gen["inputs"]["max_duration"] = max_duration
    expect_node(graph, f, "10", "SaveAudioAdvanced")
    return BuiltWorkflow(graph, OutputSelector("audio", ["10"], [], [".mp3"], "output"), "audio", f)


# ---------------------------------------------------------------------------------------------
# Task table
# ---------------------------------------------------------------------------------------------

COMFY_TASKS = (
    "TEXT_TO_IMAGE",
    "EDIT_ONE_IMAGE",
    "COMBINE_TWO_IMAGES",
    "COMBINE_THREE_IMAGES",
    "LTX23_IMAGE_TO_VIDEO",
    "MUSIC_GENERATION",
)


@dataclass(frozen=True)
class TaskBuilder:
    build: Callable[[dict], BuiltWorkflow]
    images: int  # how many uploaded images the task takes


#: The builder of each task, and how many uploaded images it takes.
TASK_BUILDERS = {
    "TEXT_TO_IMAGE": TaskBuilder(build_text_to_image, 0),
    "EDIT_ONE_IMAGE": TaskBuilder(build_edit_one_image, 1),
    "COMBINE_TWO_IMAGES": TaskBuilder(build_combine_two_images, 2),
    "COMBINE_THREE_IMAGES": TaskBuilder(build_combine_three_images, 3),
    "LTX23_IMAGE_TO_VIDEO": TaskBuilder(build_image_to_video, 1),
    "MUSIC_GENERATION": TaskBuilder(build_music, 0),
}
