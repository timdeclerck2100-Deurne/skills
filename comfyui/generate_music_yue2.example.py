"""YuE2 text-to-music runner for the bundled ComfyUI API workflow.

The graph is built by the app module (templates/app-py, comfyui_app.build_music); this runner keeps
the job fields, defaults, task guard, prints and output handling.
"""
from __future__ import annotations

import importlib.util
import os
import re
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR / "templates" / "app-py"))

from comfyui_app import build_music  # noqa: E402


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
WORKFLOW_PATH = SCRIPT_DIR / "audio_yue2_text2music.json"
OUTPUT_DIR = Path("public/comfyui-results")
TASK_TYPE = "MUSIC_GENERATION"
GENERATION_TIMEOUT_SECONDS = 900
SAFE_NAME = re.compile(r"^[A-Za-z0-9_-]+$")

JOBS = [
    {
        "task_type": "MUSIC_GENERATION",
        "name": "yue2-song",
        "style": (
            "English, warm piano pop, expressive female lead vocal, 96 BPM, "
            "piano, rounded bass, restrained drums, clear diction, memorable "
            "chorus, natural dynamics"
        ),
        "lyrics": (
            "[Verse]\nMorning light across the window\nCity waking down below\n\n"
            "[Chorus]\nRun with me into the sunlight\nLeave the shadows far behind"
        ),
        "abc_planning": True,
        "planning_mode": "full",
        "max_duration": 120,
        "seed": None,
    }
]


def validate_job(job: dict) -> None:
    guard.assert_task_contract(
        task_type=TASK_TYPE,
        script_path=__file__,
        workflow_path=WORKFLOW_PATH,
        job=job,
    )
    if not SAFE_NAME.fullmatch(job["name"]):
        raise ValueError("name must use only letters, numbers, _ or -")
    if not isinstance(job["style"], str) or not job["style"].strip():
        raise ValueError("style must be a non-empty string")
    if not isinstance(job["lyrics"], str):
        raise ValueError("lyrics must be a string")
    if not isinstance(job.get("abc_planning", True), bool):
        raise ValueError("abc_planning must be a boolean")
    mode = job.get("planning_mode", "full")
    if mode not in {"full", "melody"}:
        raise ValueError("planning_mode must be 'full' or 'melody'")
    duration = job.get("max_duration", 120)
    if isinstance(duration, bool) or not isinstance(duration, (int, float)) or duration <= 0:
        raise ValueError("max_duration must be a positive number of seconds")
    seed = job.get("seed")
    if seed is not None and (isinstance(seed, bool) or not isinstance(seed, int) or seed < 0):
        raise ValueError("seed must be a non-negative integer or None")


def load_workflow(job: dict, seed: int) -> dict:
    """The module's builder checks the workflow's nodes and sets the documented inputs."""
    return build_music(
        {
            "style": job["style"],
            "lyrics": job["lyrics"],
            "abc_planning": job.get("abc_planning", True),
            "planning_mode": job.get("planning_mode", "full"),
            "max_duration_seconds": job.get("max_duration", 120),
            "seed": seed,
        }
    ).graph


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for index, job in enumerate(JOBS, 1):
        validate_job(job)
        seed = job.get("seed")
        if seed is None:
            seed = int.from_bytes(os.urandom(8), "big") % (2**31)

        workflow = load_workflow(job, seed)
        print(f"[{index}/{len(JOBS)}] YuE2 music generation: {job['name']}")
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
