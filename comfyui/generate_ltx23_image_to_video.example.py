"""LTX-2.3 image-to-video runner for the bundled ComfyUI API workflow.

The graph is built by the app module (templates/app-py, comfyui_app.build_image_to_video); this
runner keeps the job fields, defaults, task guard, prints and output handling.
"""
from __future__ import annotations

import importlib.util
import os
import re
import sys
from datetime import datetime
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR / "templates" / "app-py"))

from comfyui_app import LTX_SIZE, build_image_to_video  # noqa: E402

def load_module(name: str, filename: str):
    spec = importlib.util.spec_from_file_location(name, SCRIPT_DIR / filename)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load {filename}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

api = load_module("comfyui_api", "comfyui_api.example.py")
guard = load_module("task_guard", "task_guard.example.py")

SERVER_URL = "http://127.0.0.1:8140"
WORKFLOW_PATH = SCRIPT_DIR / "LTX23_Image2video.json"
OUTPUT_DIR = Path("public/comfyui-results")
TASK_TYPE = "LTX23_IMAGE_TO_VIDEO"
MAX_DURATION_SECONDS = 15.0
# 15-second LTX-2.3 generations can take up to about 500 seconds.
# Never configure an app or wrapper timeout below 500 seconds. This runner uses 600 seconds.
GENERATION_TIMEOUT_SECONDS = 600

# Application UIs can build a model selector directly from this mapping.
# The dictionary key is the exact value expected in job["model"].
SUPPORTED_MODELS = {
    "10Eros_v1-Q4_K_M.gguf": "10Eros v1 (custom LTX-2.3, Q4_K_M)",
    "ltx-2.3-22b-dev-Q4_K_M.gguf": "LTX-2.3 22B Dev (Q4_K_M)",
}

JOBS = [
    {
        "task_type": "LTX23_IMAGE_TO_VIDEO",
        "name": "ltx23-video",
        "prompt": "The subject begins moving naturally while the camera slowly tracks the action. Keep identity, clothing, scene layout, and lighting consistent throughout the shot.",
        "negative_prompt": "flicker, jitter, warped anatomy, duplicate limbs, identity drift, changing clothes, object duplication, sudden camera jump",
        "width": 1280,
        "height": 720,
        "duration_seconds": 6.0,
        "model": "10Eros_v1-Q4_K_M.gguf",
        "input_images": ["input.png"],
        "use_lora": True,  # Toggles only node 184, "Optional LoRAs".
    }
]

SAFE_NAME = re.compile(r"^[A-Za-z0-9_-]+$")


def validate_job(job: dict) -> None:
    guard.assert_task_contract(
        task_type=TASK_TYPE,
        script_path=__file__,
        workflow_path=WORKFLOW_PATH,
        job=job,
    )
    if not SAFE_NAME.fullmatch(job["name"]):
        raise ValueError("name must use only letters, numbers, _ or -")
    for field in ("prompt", "negative_prompt"):
        if not isinstance(job[field], str):
            raise ValueError(f"{field} must be a string")
        if "<" in job[field] or ">" in job[field]:
            raise ValueError(f"{field} must not contain workflow placeholders")
    if not isinstance(job["width"], int) or job["width"] <= 0:
        raise ValueError("width must be a positive integer")
    if not isinstance(job["height"], int) or job["height"] <= 0:
        raise ValueError("height must be a positive integer")
    duration = float(job["duration_seconds"])
    if not (0 < duration <= MAX_DURATION_SECONDS):
        raise ValueError("duration_seconds must be greater than 0 and at most 15")
    model = job.get("model")
    if model not in SUPPORTED_MODELS:
        supported = ", ".join(SUPPORTED_MODELS)
        raise ValueError(f"Unsupported LTX-2.3 model {model!r}. Supported models: {supported}")
    if not isinstance(job.get("use_lora", True), bool):
        raise ValueError("use_lora must be a boolean")
    source = Path(job["input_images"][0]).expanduser()
    if not source.is_file():
        raise FileNotFoundError(source)


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for index, job in enumerate(JOBS, 1):
        validate_job(job)
        source = Path(job["input_images"][0]).expanduser()
        seed = int.from_bytes(os.urandom(8), "big") % (2**31)
        print(f"[{index}/{len(JOBS)}] LTX-2.3 image-to-video: {job['name']}")
        print(f"  Model: {SUPPORTED_MODELS[job['model']]} [{job['model']}]")
        uploaded = api.upload_image(SERVER_URL, source, subfolder="ai-agent-ltx23")
        # The module fills the workflow placeholders. LTX node 132 is the distilled LoRA and stays
        # enabled; use_lora toggles only node 184 ("Optional LoRAs").
        workflow = build_image_to_video(
            {
                "prompt": job["prompt"],
                "negative_prompt": job["negative_prompt"],
                "duration_seconds": float(job["duration_seconds"]),
                "model": job["model"],
                "seed": seed,
                "use_lora": job.get("use_lora", True),
                "image": uploaded,
                "now": datetime.now(),
            }
        ).graph
        # The job's width and height are required fields (task-routing.json); the module's default
        # is 1280x720. Only a different size changes the EmptyImage node (111).
        if (job["width"], job["height"]) != (LTX_SIZE["width"], LTX_SIZE["height"]):
            workflow["111"]["inputs"].update(width=job["width"], height=job["height"])
        prompt_id = api.queue_prompt(SERVER_URL, workflow)
        print(f"  Queued: {prompt_id}")
        outputs = api.wait_for_outputs(
            SERVER_URL,
            prompt_id,
            timeout=GENERATION_TIMEOUT_SECONDS,
        )
        files = api.download_outputs(SERVER_URL, outputs, OUTPUT_DIR, job["name"])
        print(f"  Seed: {seed}")
        for path in files:
            print(f"  Saved: {path}")


if __name__ == "__main__":
    main()
