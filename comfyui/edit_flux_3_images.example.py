"""COMBINE_THREE_IMAGES only. Never merge this entry point with text-to-image or other edit scripts.

The graph is built by the app module (templates/app-py, comfyui_app.build_combine_three_images); this runner keeps
the job fields, defaults, task guard, prints and output handling.
"""
from __future__ import annotations
import importlib.util, secrets, sys
from datetime import datetime
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "templates" / "app-py"))
from comfyui_app import build_combine_three_images  # noqa: E402


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, HERE / filename)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load {filename}")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


api = load("comfyui_api", "comfyui_api.example.py")
guard = load("task_guard", "task_guard.example.py")
clearframe = load("clearframe", "clearframe.example.py")
TASK_TYPE = "COMBINE_THREE_IMAGES"
WORKFLOW = HERE / "flux-3-image-edit.json"
SERVER_URL = "http://127.0.0.1:8140"
OUTPUT_DIR = Path("public/comfyui-results")
JOB = {"task_type":TASK_TYPE,"name":"flux-edit-3","prompt":"Preserve the person from image 1, apply the outfit design from image 2, and place the result in the environment from image 3 with coherent lighting and perspective.","aspect_ratio":"2:3","input_images":["subject.png","outfit-reference.png","background-reference.png"],"use_lora":True,"remove_background":False}


def main():
    guard.assert_task_contract(task_type=TASK_TYPE, script_path=__file__, workflow_path=WORKFLOW, job=JOB)
    remove_background = clearframe.validate_remove_background(JOB.get("remove_background", False))
    # Upload the source images in role order (image 1, image 2, ...), then let the module build the graph.
    uploaded = [api.upload_image(SERVER_URL, Path(v)) for v in JOB["input_images"]]
    now = datetime.now()
    seed = secrets.randbelow(2**31)
    workflow = build_combine_three_images(
        {
            "prompt": JOB["prompt"],
            "aspect_ratio": JOB["aspect_ratio"],
            "images": uploaded,
            "seed": seed,
            "use_lora": JOB.get("use_lora", True),
            "now": now,
        }
    ).graph
    pid = api.queue_prompt(SERVER_URL, workflow)
    saved = api.download_outputs(SERVER_URL, api.wait_for_outputs(SERVER_URL, pid), OUTPUT_DIR, JOB["name"])
    for path in saved:
        print(path)
    if remove_background:
        for path in clearframe.remove_backgrounds(saved):
            print(path)


if __name__ == "__main__":
    main()
