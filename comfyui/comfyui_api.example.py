"""Small reusable ComfyUI Server API helper for the example scripts."""
from __future__ import annotations

import json
import mimetypes
import time
import urllib.parse
import urllib.request
import uuid
from pathlib import Path


def multipart_body(fields: dict[str, str], file_field: str, file_path: Path) -> tuple[bytes, str]:
    boundary = f"----ComfyUIAgent{uuid.uuid4().hex}"
    chunks: list[bytes] = []
    for name, value in fields.items():
        chunks += [
            f"--{boundary}\r\n".encode(),
            f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode(),
            value.encode(), b"\r\n",
        ]
    mime = mimetypes.guess_type(file_path.name)[0] or "application/octet-stream"
    chunks += [
        f"--{boundary}\r\n".encode(),
        f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\n'.encode(),
        f"Content-Type: {mime}\r\n\r\n".encode(), file_path.read_bytes(), b"\r\n",
        f"--{boundary}--\r\n".encode(),
    ]
    return b"".join(chunks), boundary


def upload_image(server_url: str, path: Path, subfolder: str = "ai-agent-edits") -> str:
    if not path.is_file():
        raise FileNotFoundError(path)
    body, boundary = multipart_body(
        {"type": "input", "subfolder": subfolder, "overwrite": "true"}, "image", path
    )
    request = urllib.request.Request(
        f"{server_url}/upload/image", data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"}, method="POST"
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        payload = json.loads(response.read())
    name = payload.get("name")
    if not name:
        raise RuntimeError(f"Unexpected upload response: {payload}")
    subfolder = payload.get("subfolder", "")
    return f"{subfolder}/{name}" if subfolder else name



def set_optional_lora_enabled(
    workflow: dict,
    lora_node_id: str,
    enabled: bool,
) -> None:
    """Enable or bypass one user-facing LoraLoaderModelOnly node.

    Disabling rewires every downstream MODEL input that consumes the LoRA output
    to the LoRA node's own upstream model input. The workflow JSON remains the
    source of truth and the LoRA node is not deleted or rewritten.
    """
    if not isinstance(enabled, bool):
        raise TypeError("use_lora must be a boolean")
    if enabled:
        return

    node = workflow.get(str(lora_node_id))
    if not isinstance(node, dict) or node.get("class_type") != "LoraLoaderModelOnly":
        raise ValueError(f"Node {lora_node_id!r} is not a LoraLoaderModelOnly node")

    upstream = node.get("inputs", {}).get("model")
    if not (isinstance(upstream, list) and len(upstream) == 2):
        raise ValueError(f"LoRA node {lora_node_id!r} has no valid upstream model link")

    output_link = [str(lora_node_id), 0]
    rewired = 0
    for other in workflow.values():
        if not isinstance(other, dict):
            continue
        inputs = other.get("inputs", {})
        if not isinstance(inputs, dict):
            continue
        for key, value in list(inputs.items()):
            if value == output_link or value == [lora_node_id, 0]:
                inputs[key] = list(upstream)
                rewired += 1

    if rewired == 0:
        raise ValueError(f"LoRA node {lora_node_id!r} is not connected to any downstream node")

def queue_prompt(server_url: str, workflow: dict) -> str:
    data = json.dumps({"prompt": workflow, "client_id": str(uuid.uuid4())}).encode()
    request = urllib.request.Request(
        f"{server_url}/prompt", data=data, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = json.loads(response.read())
    prompt_id = payload.get("prompt_id")
    if not prompt_id:
        raise RuntimeError(f"ComfyUI did not return prompt_id: {payload}")
    return prompt_id


def wait_for_outputs(server_url: str, prompt_id: str, timeout: int = 900) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        with urllib.request.urlopen(f"{server_url}/history/{prompt_id}", timeout=30) as response:
            payload = json.loads(response.read())
        entry = payload.get(prompt_id, payload)
        status = entry.get("status", {}) if isinstance(entry, dict) else {}
        if status.get("status_str") == "error":
            raise RuntimeError(f"ComfyUI execution failed: {status}")
        if isinstance(entry, dict) and "outputs" in entry:
            return entry["outputs"]
        time.sleep(2)
    raise TimeoutError(f"Timed out waiting for {prompt_id}")


def download_outputs(server_url: str, outputs: dict, output_dir: Path, stem: str) -> list[Path]:
    output_dir.mkdir(parents=True, exist_ok=True)
    saved: list[Path] = []
    for node in outputs.values():
        if not isinstance(node, dict):
            continue
        for key in ("images", "audio", "videos", "video"):
            items = node.get(key, [])
            if isinstance(items, dict):
                items = [items]
            if not isinstance(items, list):
                continue
            for item in items:
                if not isinstance(item, dict) or "filename" not in item:
                    continue
                query = urllib.parse.urlencode({
                    "filename": item["filename"],
                    "subfolder": item.get("subfolder", ""),
                    "type": item.get("type", "output"),
                })
                with urllib.request.urlopen(f"{server_url}/view?{query}", timeout=60) as response:
                    content = response.read()
                suffix = Path(item["filename"]).suffix
                if not suffix:
                    suffix = ".png" if key == "images" else ".wav" if key == "audio" else ".mp4"
                target = output_dir / f"{stem}-{len(saved)+1}{suffix}"
                target.write_bytes(content)
                saved.append(target)
    if not saved:
        raise RuntimeError("Workflow completed but returned no downloadable image, audio, or video output.")
    return saved
