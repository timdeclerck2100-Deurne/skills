"""EDIT_ONE_IMAGE only. Never merge this entry point with generation or multi-image scripts."""
from __future__ import annotations
import importlib.util, json, secrets
from datetime import datetime
from pathlib import Path
HERE = Path(__file__).resolve().parent

def load(name, filename):
    spec=importlib.util.spec_from_file_location(name,HERE/filename)
    if spec is None or spec.loader is None: raise RuntimeError(f"Cannot load {filename}")
    mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod
api=load("comfyui_api","comfyui_api.example.py"); guard=load("task_guard","task_guard.example.py")
clearframe=load("clearframe","clearframe.example.py")
TASK_TYPE="EDIT_ONE_IMAGE"; WORKFLOW=HERE/"flux-image-edit.json"
SERVER_URL="http://127.0.0.1:8140"; OUTPUT_DIR=Path("public/comfyui-results")
JOB={"task_type":TASK_TYPE,"name":"flux-edit-1","prompt":"Preserve the main subject exactly while replacing the background with a clean studio green screen, evenly lit, no shadows on the backdrop.","aspect_ratio":"1:1","input_images":["input.png"],"use_lora":True,"remove_background":False}
SIZES={"1:1":(1008,1008),"2:3":(832,1248),"3:2":(1248,832),"3:4":(864,1152),"4:3":(1152,864),"9:16":(752,1328),"16:9":(1328,752)}

def main():
    guard.assert_task_contract(task_type=TASK_TYPE,script_path=__file__,workflow_path=WORKFLOW,job=JOB)
    remove_background=clearframe.validate_remove_background(JOB.get("remove_background",False))
    width,height=SIZES[JOB["aspect_ratio"]]; image=Path(JOB["input_images"][0])
    workflow=json.loads(WORKFLOW.read_text(encoding="utf-8")); uploaded=api.upload_image(SERVER_URL,image)
    now=datetime.now(); seed=secrets.randbelow(2**31)
    api.set_optional_lora_enabled(workflow,"16",JOB.get("use_lora",True))
    workflow["4"]["inputs"]["image"]=uploaded; workflow["5"]["inputs"]["text"]=JOB["prompt"]
    workflow["9"]["inputs"]["seed"]=seed; workflow["18"]["inputs"].update(width=width,height=height)
    workflow["11"]["inputs"]["filename_prefix"]=f"Flux-edit/{now:%Y-%m-%d}/{now:%H%M}"
    pid=api.queue_prompt(SERVER_URL,workflow)
    saved=api.download_outputs(SERVER_URL,api.wait_for_outputs(SERVER_URL,pid),OUTPUT_DIR,JOB["name"])
    for path in saved: print(path)
    if remove_background:
        for path in clearframe.remove_backgrounds(saved): print(path)
if __name__=="__main__": main()
