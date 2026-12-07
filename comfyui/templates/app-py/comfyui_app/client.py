"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

The ComfyUI Server API: upload, queue, history, queue state, download, interrupt, delete,
object_info. urllib only. Every failure is a content-free ComfyError (errors.py); a set
cancel_event raises ComfyCancelled before a request starts. Redirects are never followed, and
proxy environment variables are ignored (ComfyUI is a direct LAN endpoint).
There is no WebSocket client: progress is polling only (design 15, item 3).
"""
from __future__ import annotations

import http.client
import json
import socket
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass
from typing import Optional

from .config import ComfyConfig, DEFAULT_REQUEST_TIMEOUT_S, endpoint_of
from .errors import ComfyCancelled, ComfyError, http_error


@dataclass
class OutputFile:
    filename: str
    subfolder: str = ""
    type: str = "output"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        return None


_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())


def _check_cancel(cancel_event) -> None:
    if cancel_event is not None and cancel_event.is_set():
        raise ComfyCancelled()


def _request(cfg: ComfyConfig, method: str, path: str, *, body: Optional[bytes] = None, content_type: Optional[str] = None, cancel_event=None) -> bytes:
    base = endpoint_of(cfg)
    _check_cancel(cancel_event)
    timeout = cfg.request_timeout_s if cfg.request_timeout_s else DEFAULT_REQUEST_TIMEOUT_S
    headers = {"Content-Type": content_type} if content_type else {}
    req = urllib.request.Request(f"{base}{path}", data=body, headers=headers, method=method)
    try:
        with _OPENER.open(req, timeout=timeout) as res:
            data = res.read()
    except urllib.error.HTTPError as e:
        try:
            e.close()
        except Exception:  # noqa: BLE001
            pass
        if 300 <= e.code < 400:  # a redirect (never followed) behaves like a failed connection
            raise ComfyError("unavailable") from None
        raise http_error(e.code) from None
    except (urllib.error.URLError, OSError, http.client.HTTPException, socket.timeout, ValueError):
        # connection refused or reset, DNS failure, timeout, cut-off body: all transient
        raise ComfyError("unavailable") from None
    _check_cancel(cancel_event)
    return data


def _read_json(data: bytes, code: str = "unavailable"):
    try:
        return json.loads(data.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        # body cut off or not JSON: treat like a broken connection (transient) unless the caller says otherwise
        raise ComfyError(code) from None


def mime_of(name: str) -> str:
    ext = name.lower().rsplit(".", 1)[-1] if "." in name else ""
    return {
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "webp": "image/webp",
        "mp4": "video/mp4",
        "mp3": "audio/mpeg",
    }.get(ext, "application/octet-stream")


def multipart_body(fields: dict, file_field: str, filename: str, data: bytes) -> tuple:
    """(body bytes, boundary) for a multipart/form-data upload."""
    boundary = f"----ComfyUIModule{uuid.uuid4().hex}"
    chunks = []
    for name, value in fields.items():
        chunks += [
            f"--{boundary}\r\n".encode(),
            f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode(),
            str(value).encode("utf-8"),
            b"\r\n",
        ]
    safe_name = filename.replace('"', "_").replace("\r", "_").replace("\n", "_")
    chunks += [
        f"--{boundary}\r\n".encode(),
        f'Content-Disposition: form-data; name="{file_field}"; filename="{safe_name}"\r\n'.encode("utf-8"),
        f"Content-Type: {mime_of(filename)}\r\n\r\n".encode(),
        bytes(data),
        b"\r\n",
        f"--{boundary}--\r\n".encode(),
    ]
    return b"".join(chunks), boundary


def upload_image(cfg: ComfyConfig, data: bytes, name: str, *, subfolder: str = "comfyui-app", cancel_event=None) -> str:
    """POST /upload/image. Returns the name to put into a LoadImage node (`subfolder/name`)."""
    body, boundary = multipart_body({"type": "input", "subfolder": subfolder, "overwrite": "true"}, "image", name, data)
    raw = _request(cfg, "POST", "/upload/image", body=body, content_type=f"multipart/form-data; boundary={boundary}", cancel_event=cancel_event)
    payload = _read_json(raw)
    if not isinstance(payload, dict) or not isinstance(payload.get("name"), str) or not payload["name"]:
        raise ComfyError("rejected")
    sub = payload.get("subfolder")
    sub = sub if isinstance(sub, str) else ""
    return f"{sub}/{payload['name']}" if sub else payload["name"]


def queue_prompt(cfg: ComfyConfig, graph: dict, client_id: str, *, cancel_event=None) -> str:
    """POST /prompt. A 400 or a body without prompt_id or with node_errors is 'rejected'."""
    body = json.dumps({"prompt": graph, "client_id": client_id}).encode("utf-8")
    try:
        raw = _request(cfg, "POST", "/prompt", body=body, content_type="application/json", cancel_event=cancel_event)
    except ComfyError as e:
        if e.code == "http" and e.status == 400:
            raise ComfyError("rejected") from None
        raise
    payload = _read_json(raw, "rejected")
    node_errors = payload.get("node_errors") if isinstance(payload, dict) else None
    if isinstance(node_errors, dict) and node_errors:
        raise ComfyError("rejected")
    prompt_id = payload.get("prompt_id") if isinstance(payload, dict) else None
    if not isinstance(prompt_id, str) or not prompt_id:
        raise ComfyError("rejected")
    return prompt_id


def get_history(cfg: ComfyConfig, prompt_id: str, *, cancel_event=None) -> Optional[dict]:
    """GET /history/{id}: the entry once the job has finished (success or error), else None."""
    raw = _request(cfg, "GET", f"/history/{urllib.parse.quote(prompt_id, safe='')}", cancel_event=cancel_event)
    payload = _read_json(raw)
    entry = payload.get(prompt_id) if isinstance(payload, dict) else None
    return entry if isinstance(entry, dict) else None


def get_queue(cfg: ComfyConfig, *, cancel_event=None) -> dict:
    """GET /queue: prompt IDs that are running and pending, as {'running': [...], 'pending': [...]}."""
    payload = _read_json(_request(cfg, "GET", "/queue", cancel_event=cancel_event))

    def ids(lst) -> list:
        if not isinstance(lst, list):
            return []
        return [item[1] for item in lst if isinstance(item, list) and len(item) > 1 and isinstance(item[1], str)]

    payload = payload if isinstance(payload, dict) else {}
    return {"running": ids(payload.get("queue_running")), "pending": ids(payload.get("queue_pending"))}


def download_output(cfg: ComfyConfig, file, *, cancel_event=None) -> bytes:
    """GET /view: the bytes of one output file (an OutputFile or a dict with the same keys)."""
    if isinstance(file, dict):
        file = OutputFile(file.get("filename", ""), file.get("subfolder", "") or "", file.get("type", "output") or "output")
    q = urllib.parse.urlencode({"filename": file.filename, "subfolder": file.subfolder or "", "type": file.type or "output"})
    return _request(cfg, "GET", f"/view?{q}", cancel_event=cancel_event)


def interrupt(cfg: ComfyConfig, prompt_id: Optional[str] = None, *, cancel_event=None) -> None:
    """POST /interrupt: stops the running job (only this prompt ID when the server supports it)."""
    body = json.dumps({"prompt_id": prompt_id} if prompt_id else {}).encode("utf-8")
    _request(cfg, "POST", "/interrupt", body=body, content_type="application/json", cancel_event=cancel_event)


def delete_queued(cfg: ComfyConfig, prompt_ids: list, *, cancel_event=None) -> None:
    """POST /queue {delete}: removes pending jobs."""
    body = json.dumps({"delete": list(prompt_ids)}).encode("utf-8")
    _request(cfg, "POST", "/queue", body=body, content_type="application/json", cancel_event=cancel_event)


def get_object_info(cfg: ComfyConfig, *, cancel_event=None) -> dict:
    """GET /object_info: node classes and their input options (capability checks)."""
    payload = _read_json(_request(cfg, "GET", "/object_info", cancel_event=cancel_event))
    if not isinstance(payload, dict):
        raise ComfyError("unavailable")
    return payload
