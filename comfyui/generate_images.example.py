"""TEXT_TO_IMAGE only. Never merge this entry point with image-edit scripts."""
from __future__ import annotations

import importlib.util
import json
import secrets
from datetime import datetime
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent


def load(name: str, filename: str):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load {filename}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


api = load("comfyui_api", "comfyui_api.example.py")
guard = load("task_guard", "task_guard.example.py")
clearframe = load("clearframe", "clearframe.example.py")

TASK_TYPE = "TEXT_TO_IMAGE"
SERVER_URL = "http://127.0.0.1:8140"
OUTPUT_DIR = Path("public/comfyui-results")

# Select exactly one text-to-image model. Do not add source-image fields.
JOB = {
    "task_type": TASK_TYPE,
    "name": "generated-image",
    "prompt": "A cinematic landscape with natural lighting and detailed atmospheric depth.",
    "aspect_ratio": "16:9",
    "model": "flux",  # Exactly "flux" or "krea2".
    "use_lora": True,  # Set False to bypass the bundled optional LoRA.
    "remove_background": False,  # True only when the project's AGENTS.md requires greenscreen + ClearFrame.
}

SIZES = {
    "1:1": (1008, 1008),
    "2:3": (832, 1248),
    "3:2": (1248, 832),
    "3:4": (864, 1152),
    "4:3": (1152, 864),
    "9:16": (752, 1328),
    "16:9": (1328, 752),
}

MODEL_CONFIGS: dict[str, dict[str, Any]] = {
    "flux": {
        "workflow": "flux.json",
        "prompt_node": "95",
        "sampler_node": "106",
        "latent_node": "97",
        "save_node": "105",
        "filename_root": "Flux-image",
        "lora_node": "103",
    },
    "krea2": {
        "workflow": "krea2.json",
        "prompt_node": "4",
        "sampler_node": "6",
        "latent_node": "7",
        "save_node": "11",
        "filename_root": "Krea2_turbo",
        "lora_node": "3",
    },
}

# The bundled text-to-image templates contain raw numeric placeholders and must
# be normalized before json.loads(). This is the only structural difference
# from the image-edit examples, whose workflow files are already valid JSON.
WIDTH_PLACEHOLDER = "<Enter width>"
HEIGHT_PLACEHOLDER = "<enter height>"
SEED_PLACEHOLDER = "<enter seed>"


def load_workflow_template(path: Path) -> dict[str, Any]:
    text = path.read_text(encoding="utf-8")
    for placeholder, temporary_value in (
        (WIDTH_PLACEHOLDER, "1"),
        (HEIGHT_PLACEHOLDER, "1"),
        (SEED_PLACEHOLDER, "1"),
    ):
        if text.count(placeholder) != 1:
            raise ValueError(
                f"Expected {placeholder!r} exactly once in {path.name}; "
                "do not merge or rewrite the workflow template."
            )
        text = text.replace(placeholder, temporary_value)

    payload = json.loads(text)
    workflow = payload.get("prompt", payload)
    if not isinstance(workflow, dict) or not workflow:
        raise ValueError(f"Workflow {path.name} does not contain a valid prompt graph.")
    return workflow


def main() -> None:
    model = JOB.get("model")
    if model not in MODEL_CONFIGS:
        raise ValueError("model must be exactly 'flux' or 'krea2'.")
    if JOB.get("aspect_ratio") not in SIZES:
        raise ValueError(f"Unsupported aspect ratio: {JOB.get('aspect_ratio')!r}")

    config = MODEL_CONFIGS[model]
    workflow_path = HERE / config["workflow"]

    guard.assert_task_contract(
        task_type=TASK_TYPE,
        script_path=__file__,
        workflow_path=workflow_path,
        job=JOB,
    )

    remove_background = clearframe.validate_remove_background(JOB.get("remove_background", False))
    width, height = SIZES[JOB["aspect_ratio"]]
    workflow = load_workflow_template(workflow_path)
    now = datetime.now()
    seed = secrets.randbelow(2**31)

    api.set_optional_lora_enabled(workflow, config["lora_node"], JOB.get("use_lora", True))
    workflow[config["prompt_node"]]["inputs"]["text"] = JOB["prompt"]
    workflow[config["sampler_node"]]["inputs"]["seed"] = seed
    workflow[config["latent_node"]]["inputs"].update(width=width, height=height)
    workflow[config["save_node"]]["inputs"]["filename_prefix"] = (
        f"{config['filename_root']}/{now:%Y-%m-%d}/{now:%H%M}"
    )

    prompt_id = api.queue_prompt(SERVER_URL, workflow)
    outputs = api.wait_for_outputs(SERVER_URL, prompt_id)
    saved = api.download_outputs(SERVER_URL, outputs, OUTPUT_DIR, JOB["name"])
    for path in saved:
        print(path)
    if remove_background:
        for path in clearframe.remove_backgrounds(saved):
            print(path)


if __name__ == "__main__":
    main()
