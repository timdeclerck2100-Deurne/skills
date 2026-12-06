"""LTX-2.3 image-to-video runner for the bundled ComfyUI API workflow."""
from __future__ import annotations

import importlib.util
import json
import os
import re
from datetime import datetime
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent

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
FPS = 24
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
PLACEHOLDERS = {
    "<Enter positive prompt>",
    "<enter negative prompt>",
    "<Enter width>",
    "<enter height>",
    "<total frames calculated runtime in seconds multiplied by 24 frames per second>",
    "<enter seed>",
    "<Enter LTX-2.3 model filename>",
    "< enter current date format YYYY-MM-DD>",
    "<enter time in hours and minutes>",
    "<location of imput image 1 after uploading it to comfyui. location will be in response from comfyui>",
}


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


def load_template() -> str:
    text = WORKFLOW_PATH.read_text(encoding="utf-8")
    for placeholder in PLACEHOLDERS:
        count = text.count(placeholder)
        if placeholder == "<enter seed>":
            if count != 2:
                raise ValueError(f"Expected {placeholder!r} twice, found {count}")
        elif count != 1:
            raise ValueError(f"Expected {placeholder!r} once, found {count}")
    return text


def fill_workflow(template: str, job: dict, uploaded_image: str, seed: int) -> dict:
    now = datetime.now()
    frames = max(1, round(float(job["duration_seconds"]) * FPS))
    replacements = {
        "<Enter positive prompt>": json.dumps(job["prompt"], ensure_ascii=False)[1:-1],
        "<enter negative prompt>": json.dumps(job["negative_prompt"], ensure_ascii=False)[1:-1],
        "<Enter width>": str(job["width"]),
        "<enter height>": str(job["height"]),
        "<total frames calculated runtime in seconds multiplied by 24 frames per second>": str(frames),
        "<enter seed>": str(seed),
        "<Enter LTX-2.3 model filename>": json.dumps(job["model"], ensure_ascii=False)[1:-1],
        "< enter current date format YYYY-MM-DD>": now.strftime("%Y-%m-%d"),
        "<enter time in hours and minutes>": now.strftime("%H%M"),
        "<location of imput image 1 after uploading it to comfyui. location will be in response from comfyui>": json.dumps(uploaded_image)[1:-1],
    }
    filled = template
    for key, value in replacements.items():
        filled = filled.replace(key, value)
    unresolved = re.findall(r"<[^<>]+>", filled)
    if unresolved:
        raise ValueError(f"Unresolved workflow placeholders: {sorted(set(unresolved))}")
    graph = json.loads(filled)
    if not isinstance(graph, dict) or not graph:
        raise ValueError("Workflow template did not produce an API-format graph")
    return graph


def main() -> None:
    template = load_template()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for index, job in enumerate(JOBS, 1):
        validate_job(job)
        source = Path(job["input_images"][0]).expanduser()
        seed = int.from_bytes(os.urandom(8), "big") % (2**31)
        print(f"[{index}/{len(JOBS)}] LTX-2.3 image-to-video: {job['name']}")
        print(f"  Model: {SUPPORTED_MODELS[job['model']]} [{job['model']}]")
        uploaded = api.upload_image(SERVER_URL, source, subfolder="ai-agent-ltx23")
        workflow = fill_workflow(template, job, uploaded, seed)
        # LTX node 132 is the distilled LoRA and stays enabled. Node 184 is explicitly optional.
        api.set_optional_lora_enabled(workflow, "184", job.get("use_lora", True))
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
