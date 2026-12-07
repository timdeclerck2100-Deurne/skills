"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

check_capabilities reads /object_info and lists plain problems (empty = OK): node classes the
workflow uses that the server lacks, and model files missing from the loaders' option lists.
Both lists come from the workflow JSON itself (built with placeholder inputs), never a hand-kept list.
"""
from __future__ import annotations

import re
from typing import Optional

from .client import get_object_info
from .config import ComfyConfig
from .errors import config_error
from .workflows import DEFAULT_LTX_MODEL, TASK_BUILDERS

_MODEL_FILE = re.compile(r"\.(safetensors|gguf|ckpt|pt|pth|bin|sft)$", re.I)


def probe_graph(task: str, *, model: Optional[str] = None, use_lora: bool = True) -> tuple:
    """Builds the task's graph with neutral inputs, exactly as a job would (no I/O). Returns (graph, outputs)."""
    entry = TASK_BUILDERS.get(task)
    if entry is None:
        raise config_error("Unknown ComfyUI task.")
    images = [f"probe-{i + 1}.png" for i in range(entry.images)]
    base = {"prompt": "probe", "aspect_ratio": "1:1", "seed": 1, "use_lora": use_lora}
    if task == "TEXT_TO_IMAGE":
        built = entry.build({**base, "model": model or "flux"})
    elif task in ("EDIT_ONE_IMAGE", "COMBINE_TWO_IMAGES", "COMBINE_THREE_IMAGES"):
        built = entry.build({**base, "images": images})
    elif task == "LTX23_IMAGE_TO_VIDEO":
        built = entry.build(
            {"prompt": "probe", "duration_seconds": 1, "seed": 1, "use_lora": use_lora, "image": images[0], "model": model or DEFAULT_LTX_MODEL}
        )
    else:
        built = entry.build({"style": "probe", "lyrics": "", "seed": 1})
    sel = built.output_selector
    if sel.nodes:
        outputs = list(sel.nodes)
    else:
        outputs = [nid for nid, n in built.graph.items() if n.get("class_type") in sel.class_types]
    return built.graph, outputs


def reachable_nodes(graph: dict, outputs: list) -> set:
    """Nodes the output nodes depend on (what ComfyUI actually validates and runs)."""
    seen: set = set()
    stack = list(outputs)
    while stack:
        nid = stack.pop()
        if nid in seen or nid not in graph:
            continue
        seen.add(nid)
        for v in (graph[nid].get("inputs") or {}).values():
            if isinstance(v, list) and len(v) == 2 and isinstance(v[1], int) and not isinstance(v[1], bool):
                stack.append(str(v[0]))
    return seen


def input_options(info, input_name: str) -> Optional[list]:
    """The option list of one input in /object_info (old `[[...]]` and new `["COMBO", {options}]` formats)."""
    definition = info.get("input") if isinstance(info, dict) else None
    if not isinstance(definition, dict):
        return None
    spec = None
    for group in ("required", "optional"):
        g = definition.get(group)
        if isinstance(g, dict) and g.get(input_name) is not None:
            spec = g[input_name]
            break
    if not isinstance(spec, list) or not spec:
        return None
    if isinstance(spec[0], list):
        return [v for v in spec[0] if isinstance(v, str)]
    if spec[0] == "COMBO" and len(spec) > 1 and isinstance(spec[1], dict) and isinstance(spec[1].get("options"), list):
        return [v for v in spec[1]["options"] if isinstance(v, str)]
    return None


def capability_problems(graph: dict, outputs: list, object_info: dict) -> list:
    """Problems for one graph against an /object_info answer. Pure; shared by the app's settings page and tests."""
    problems = []
    missing_classes = set()
    for nid in sorted(reachable_nodes(graph, outputs)):
        node = graph[nid]
        info = object_info.get(node["class_type"])
        if not info:
            missing_classes.add(node["class_type"])
            continue
        for name, value in (node.get("inputs") or {}).items():
            if not isinstance(value, str) or not _MODEL_FILE.search(value):
                continue
            options = input_options(info, name)
            if options is not None and value not in options:
                problems.append(f"Missing model file {value} ({node['class_type']}.{name}).")
    return [f"Missing node class {c}." for c in sorted(missing_classes)] + problems


def check_capabilities(cfg: ComfyConfig, task: str, *, model: Optional[str] = None, use_lora: bool = True, cancel_event=None) -> list:
    """Plain problem lines for the task on this server; an empty list means OK."""
    graph, outputs = probe_graph(task, model=model, use_lora=use_lora)
    return capability_problems(graph, outputs, get_object_info(cfg, cancel_event=cancel_event))
