"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

Optional LoRA bypass (skill 11-lora-toggle.md): never deletes or edits the LoRA node; rewires every
downstream consumer of its model output to the LoRA's own upstream model.
"""
from __future__ import annotations

from .errors import config_error


def set_optional_lora(graph: dict, node_id: str, enabled: bool) -> None:
    if not isinstance(enabled, bool):
        raise config_error("use_lora must be a boolean.")
    if enabled:
        return
    node_id = str(node_id)
    node = graph.get(node_id)
    if not isinstance(node, dict) or node.get("class_type") != "LoraLoaderModelOnly":
        raise config_error(f"Node {node_id} is not a LoraLoaderModelOnly node.")
    inputs = node.get("inputs")
    upstream = inputs.get("model") if isinstance(inputs, dict) else None
    if not (isinstance(upstream, list) and len(upstream) == 2):
        raise config_error(f"LoRA node {node_id} has no valid upstream model link.")
    rewired = 0
    for other in graph.values():
        other_inputs = other.get("inputs") if isinstance(other, dict) else None
        if not isinstance(other_inputs, dict):
            continue
        for key, value in list(other_inputs.items()):
            if (
                isinstance(value, list)
                and len(value) == 2
                and str(value[0]) == node_id
                and value[1] == 0
                and not isinstance(value[1], bool)
            ):
                other_inputs[key] = list(upstream)
                rewired += 1
    if rewired == 0:
        raise config_error(f"LoRA node {node_id} is not connected to any downstream node.")
