"""Small reusable ComfyUI Server API helper for the example scripts.

Since comfyui 6.0 this file is a thin wrapper over the app module in templates/app-py
(`comfyui_app`, stdlib only): the HTTP, LoRA and graph code lives there once. The old public names
keep working for the example runners:

    upload_image(server_url, path, subfolder)      queue_prompt(server_url, workflow)
    wait_for_outputs(server_url, prompt_id, timeout)
    download_outputs(server_url, outputs, output_dir, stem)
    set_optional_lora_enabled(workflow, node_id, enabled)      multipart_body(fields, file_field, file_path)

Failures are now `comfyui_app.ComfyError` (a fixed message and a `code`) instead of bare
urllib / RuntimeError errors; a wait that runs out of time still raises TimeoutError.
"""
from __future__ import annotations

import sys
import time
import uuid
from pathlib import Path

_APP = str(Path(__file__).resolve().parent / "templates" / "app-py")
if _APP not in sys.path:
    sys.path.insert(0, _APP)

from comfyui_app import (  # noqa: E402
    ComfyConfig,
    ComfyError,
    OutputFile,
    download_output,
    get_history,
    queue_prompt as _queue_prompt,
    set_optional_lora,
    upload_image as _upload_image,
)
from comfyui_app.client import multipart_body as _multipart_body  # noqa: E402


def _cfg(server_url: str, timeout: float = 60) -> ComfyConfig:
    return ComfyConfig(endpoint=server_url, request_timeout_s=timeout)


def multipart_body(fields: dict[str, str], file_field: str, file_path: Path) -> tuple[bytes, str]:
    return _multipart_body(fields, file_field, file_path.name, file_path.read_bytes())


def upload_image(server_url: str, path: Path, subfolder: str = "ai-agent-edits") -> str:
    if not path.is_file():
        raise FileNotFoundError(path)
    return _upload_image(_cfg(server_url), path.read_bytes(), path.name, subfolder=subfolder)


def set_optional_lora_enabled(workflow: dict, lora_node_id: str, enabled: bool) -> None:
    """Enable or bypass one user-facing LoraLoaderModelOnly node (see comfyui_app.set_optional_lora)."""
    set_optional_lora(workflow, str(lora_node_id), enabled)


def queue_prompt(server_url: str, workflow: dict) -> str:
    return _queue_prompt(_cfg(server_url, 30), workflow, str(uuid.uuid4()))


def wait_for_outputs(server_url: str, prompt_id: str, timeout: int = 900) -> dict:
    deadline = time.time() + timeout
    cfg = _cfg(server_url, 30)
    while time.time() < deadline:
        entry = get_history(cfg, prompt_id)
        if entry is not None:
            status = entry.get("status") if isinstance(entry.get("status"), dict) else {}
            if status.get("status_str") == "error":
                raise ComfyError("execution", prompt_id=prompt_id)
            if "outputs" in entry:
                return entry["outputs"]
        time.sleep(2)
    raise TimeoutError(f"Timed out waiting for {prompt_id}")


def download_outputs(server_url: str, outputs: dict, output_dir: Path, stem: str) -> list[Path]:
    output_dir.mkdir(parents=True, exist_ok=True)
    cfg = _cfg(server_url)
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
                content = download_output(
                    cfg, OutputFile(item["filename"], item.get("subfolder", ""), item.get("type", "output"))
                )
                suffix = Path(item["filename"]).suffix
                if not suffix:
                    suffix = ".png" if key == "images" else ".wav" if key == "audio" else ".mp4"
                target = output_dir / f"{stem}-{len(saved)+1}{suffix}"
                target.write_bytes(content)
                saved.append(target)
    if not saved:
        raise RuntimeError("Workflow completed but returned no downloadable image, audio, or video output.")
    return saved
