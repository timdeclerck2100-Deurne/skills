"""COMBINE_THREE_IMAGES only. Never merge this entry point with text-to-image or other edit scripts."""
from __future__ import annotations
import importlib.util, json, secrets
from datetime import datetime
from pathlib import Path
HERE=Path(__file__).resolve().parent

def load(name,filename):
    spec=importlib.util.spec_from_file_location(name,HERE/filename)
    if spec is None or spec.loader is None: raise RuntimeError(f"Cannot load {filename}")
    mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); return mod
api=load("comfyui_api","comfyui_api.example.py"); guard=load("task_guard","task_guard.example.py")
clearframe=load("clearframe","clearframe.example.py")
TASK_TYPE="COMBINE_THREE_IMAGES"; WORKFLOW=HERE/"flux-3-image-edit.json"
SERVER_URL="http://127.0.0.1:8140"; OUTPUT_DIR=Path("public/comfyui-results")
JOB={"task_type":TASK_TYPE,"name":"flux-edit-3","prompt":"Preserve the person from image 1, apply the outfit design from image 2, and place the result in the environment from image 3 with coherent lighting and perspective.","aspect_ratio":"2:3","input_images":["subject.png","outfit-reference.png","background-reference.png"],"use_lora":True,"remove_background":False}
SIZES={"1:1":(1008,1008),"2:3":(832,1248),"3:2":(1248,832),"3:4":(864,1152),"4:3":(1152,864),"9:16":(752,1328),"16:9":(1328,752)}

def main():
    guard.assert_task_contract(task_type=TASK_TYPE,script_path=__file__,workflow_path=WORKFLOW,job=JOB)
    remove_background=clearframe.validate_remove_background(JOB.get("remove_background",False))
    width,height=SIZES[JOB["aspect_ratio"]]; paths=[Path(v) for v in JOB["input_images"]]
    workflow=json.loads(WORKFLOW.read_text(encoding="utf-8")); uploaded=[api.upload_image(SERVER_URL,p) for p in paths]
    now=datetime.now(); seed=secrets.randbelow(2**31)
    api.set_optional_lora_enabled(workflow,"126",JOB.get("use_lora",True))
    for node,name in zip(("76","81","136"),uploaded): workflow[node]["inputs"]["image"]=name
    workflow["107"]["inputs"]["text"]=JOB["prompt"]; workflow["127"]["inputs"]["seed"]=seed
    workflow["130"]["inputs"].update(width=width,height=height); workflow["94"]["inputs"]["filename_prefix"]=f"Flux-3-image-edit/{now:%Y-%m-%d}/{now:%H%M}"
    pid=api.queue_prompt(SERVER_URL,workflow)
    saved=api.download_outputs(SERVER_URL,api.wait_for_outputs(SERVER_URL,pid),OUTPUT_DIR,JOB["name"])
    for path in saved: print(path)
    if remove_background:
        for path in clearframe.remove_backgrounds(saved): print(path)
if __name__=="__main__": main()
