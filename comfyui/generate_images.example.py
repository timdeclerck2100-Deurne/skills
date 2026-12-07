"""TEXT_TO_IMAGE only. Never merge this entry point with image-edit scripts.

The graph is built by the app module (templates/app-py, comfyui_app.build_text_to_image); this
runner keeps the job fields, defaults, task guard, prints and output handling.
"""
from __future__ import annotations

import importlib.util
import secrets
import sys
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "templates" / "app-py"))

from comfyui_app import ASPECT_RATIOS, build_text_to_image  # noqa: E402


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

# Workflow file per model (the module's builder reads its own byte copy of the same file).
WORKFLOWS = {"flux": "flux.json", "krea2": "krea2.json"}


def main() -> None:
    model = JOB.get("model")
    if model not in WORKFLOWS:
        raise ValueError("model must be exactly 'flux' or 'krea2'.")
    if JOB.get("aspect_ratio") not in ASPECT_RATIOS:
        raise ValueError(f"Unsupported aspect ratio: {JOB.get('aspect_ratio')!r}")

    workflow_path = HERE / WORKFLOWS[model]

    guard.assert_task_contract(
        task_type=TASK_TYPE,
        script_path=__file__,
        workflow_path=workflow_path,
        job=JOB,
    )

    remove_background = clearframe.validate_remove_background(JOB.get("remove_background", False))
    now = datetime.now()
    seed = secrets.randbelow(2**31)

    # The module fills the workflow's documented placeholders, applies the LoRA choice and the
    # workflow's own filename prefix (<root>/<date>/<time>); see templates/app-py.
    workflow = build_text_to_image(
        {
            "model": model,
            "prompt": JOB["prompt"],
            "aspect_ratio": JOB["aspect_ratio"],
            "seed": seed,
            "use_lora": JOB.get("use_lora", True),
            "now": now,
        }
    ).graph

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
