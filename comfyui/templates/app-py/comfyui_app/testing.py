"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

Test helpers: import from `comfyui_app.testing` (tests and local smoke checks only).
start_stub_server is a small ComfyUI stand-in (threaded http.server; no WebSocket) for unit tests and
for pointing the app's ComfyUI endpoint setting at during checks without a GPU. It mirrors
testing.ts: jobs, polls, outcomes, reject modes and fail_next.

    stub = start_stub_server()
    cfg = ComfyConfig(endpoint=stub.url)
    ...
    stub.close()      # or: with start_stub_server() as stub:
"""
from __future__ import annotations

import json
import socket
import struct
import threading
import zlib
from dataclasses import dataclass, field
from email.parser import BytesParser
from email.policy import default as _default_policy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Callable, Optional
from urllib.parse import parse_qs, unquote, urlsplit

STUB_ROUTES = ("upload", "prompt", "history", "queue", "view", "object_info", "interrupt", "delete")

#: A valid MP4 header (ftyp box) and MP3 (ID3 tag + frame sync), enough for the module's validation.
STUB_MP4 = bytes([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6F, 0x6D, 0, 0, 2, 0, 0x69, 0x73, 0x6F, 0x6D, 0x6D, 0x70, 0x34, 0x31])
STUB_MP3 = bytes([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0, 0xFF, 0xFB, 0x90, 0x64, 0, 0, 0, 0])


def make_png(width: int, height: int, pixel: Optional[Callable[[int, int], tuple]] = None) -> bytes:
    """A valid RGBA PNG; pixel(x, y) gives (r, g, b, a)."""
    pixel = pixel or (lambda x, y: (200, 120, 80, 255))
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for x in range(width):
            raw += bytes(pixel(x, y))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw))) + chunk(b"IEND", b"")


@dataclass
class StubJob:
    id: str
    graph: dict
    client_id: str
    state: str = "pending"  # pending | running | done | gone | deleted | interrupted
    polls: int = 0
    plan: dict = field(default_factory=dict)  # polls, outcome, outputs


@dataclass
class StubRequestLog:
    method: str
    path: str
    route: str  # a STUB_ROUTES name or 'other'


def _default_outputs(graph: dict, job_id: str) -> dict:
    out = {}
    for node_id, node in graph.items():
        kind = node.get("class_type")
        if kind == "SaveImage":
            out[node_id] = {
                "images": [
                    {"filename": f"img_{job_id}_{node_id}.png", "subfolder": "out", "type": "output"},
                    {"filename": f"preview_{job_id}.png", "subfolder": "", "type": "temp"},
                ]
            }
        elif kind == "SaveVideo":
            out[node_id] = {"images": [{"filename": f"vid_{job_id}.mp4", "subfolder": "LTX-I2V", "type": "output"}], "animated": [True]}
        elif kind == "SaveAudioAdvanced":
            out[node_id] = {"audio": [{"filename": f"song_{job_id}.mp3", "subfolder": "audio", "type": "output"}]}
    return out


def _default_file(name: str) -> Optional[bytes]:
    if name.endswith(".png"):
        return make_png(4, 4)
    if name.endswith(".mp4"):
        return STUB_MP4
    if name.endswith(".mp3"):
        return STUB_MP3
    return None


class ComfyStub:
    """The running stub: url, requests, jobs, uploads, fail_next(), count(), close()."""

    def __init__(self, on_prompt, files, object_info) -> None:
        self._on_prompt = on_prompt
        self._files = files or {}
        self._object_info = object_info or {}
        self._lock = threading.RLock()
        self._failures: list = []
        self.jobs: list = []
        self.requests: list = []
        self.uploads: list = []
        self.url = ""
        self._server: Optional[ThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None

    # -- test API ------------------------------------------------------------------------------

    def fail_next(self, route: str, count: int, failure) -> None:
        """The next `count` requests to `route` fail with an HTTP status (int), 'reset' or 'bad-json'."""
        with self._lock:
            self._failures.append({"route": route, "left": count, "failure": failure})

    def count(self, route: str) -> int:
        with self._lock:
            return sum(1 for r in self.requests if r.route == route)

    def close(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None
        if self._thread is not None:
            self._thread.join(timeout=5)
            self._thread = None

    def __enter__(self) -> "ComfyStub":
        return self

    def __exit__(self, *exc) -> None:
        self.close()

    # -- job simulation (called with the lock held) -----------------------------------------------

    def _advance(self, job: StubJob) -> None:
        if job.state not in ("pending", "running"):
            return
        job.polls += 1
        total = job.plan.get("polls", 2)
        if job.plan.get("outcome") == "vanish":
            job.state = "gone"
        elif job.polls >= total:
            job.state = "done"
        elif job.state == "pending":
            job.state = "running"

    def _history_entry(self, job: StubJob) -> dict:
        outcome = job.plan.get("outcome")
        if outcome in ("error", "error-transient"):
            message = "CUDA out of memory. Tried to allocate 512.00 MiB: secret prompt text" if outcome == "error" else "Connection reset by peer (ECONNRESET)"
            return {
                "status": {"status_str": "error", "completed": False, "messages": [["execution_error", {"prompt_id": job.id, "exception_message": message}]]},
                "outputs": {},
            }
        outputs = job.plan.get("outputs")
        return {
            "status": {"status_str": "success", "completed": True, "messages": []},
            "outputs": outputs if outputs is not None else _default_outputs(job.graph, job.id),
        }

    # -- request handling --------------------------------------------------------------------------

    @staticmethod
    def _route_of(method: str, path: str) -> str:
        if method == "POST" and path == "/upload/image":
            return "upload"
        if method == "POST" and path == "/prompt":
            return "prompt"
        if method == "GET" and path.startswith("/history/"):
            return "history"
        if method == "GET" and path == "/queue":
            return "queue"
        if method == "POST" and path == "/queue":
            return "delete"
        if method == "GET" and path == "/view":
            return "view"
        if method == "GET" and path == "/object_info":
            return "object_info"
        if method == "POST" and path == "/interrupt":
            return "interrupt"
        return "other"

    def _handle(self, h: BaseHTTPRequestHandler, method: str) -> None:
        u = urlsplit(h.path)
        route = self._route_of(method, u.path)
        length = int(h.headers.get("Content-Length") or 0)
        body = h.rfile.read(length) if length else b""

        def send(status: int, payload=None, raw: Optional[bytes] = None, ctype: str = "application/json") -> None:
            data = raw if raw is not None else json.dumps(payload).encode("utf-8")
            h.send_response(status)
            h.send_header("Content-Type", ctype)
            h.send_header("Content-Length", str(len(data)))
            h.end_headers()
            h.wfile.write(data)

        with self._lock:
            self.requests.append(StubRequestLog(method, u.path + (f"?{u.query}" if u.query else ""), route))
            failure = None
            if route != "other":
                for f in self._failures:
                    if f["route"] == route and f["left"] > 0:
                        f["left"] -= 1
                        failure = f["failure"]
                        break
        if failure == "reset":
            try:
                h.connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            h.close_connection = True
            return
        if failure == "bad-json":
            return send(200, raw=b'{"broken')
        if failure is not None:
            return send(failure, {"error": "stub failure with server details"})

        if route == "upload":
            msg = BytesParser(policy=_default_policy).parsebytes(
                b"Content-Type: " + (h.headers.get("Content-Type") or "").encode() + b"\r\n\r\n" + body
            )
            name, subfolder, size = "upload.png", "", 0
            for part in msg.iter_parts():
                field_name = part.get_param("name", header="content-disposition")
                payload = part.get_payload(decode=True) or b""
                if field_name == "image":
                    name = part.get_filename() or name
                    size = len(payload)
                elif field_name == "subfolder":
                    subfolder = payload.decode("utf-8")
            with self._lock:
                self.uploads.append({"name": name, "subfolder": subfolder, "size": size})
            return send(200, {"name": name, "subfolder": subfolder, "type": "input"})
        if route == "prompt":
            payload = json.loads(body.decode("utf-8"))
            with self._lock:
                plan = self._on_prompt(payload["prompt"], len(self.jobs)) if self._on_prompt else None
                plan = plan or {}
                if "reject" in plan:
                    reject = plan["reject"]
                    if reject == 400:
                        return send(400, {"error": {"message": "invalid prompt"}, "node_errors": {"1": {}}})
                    if reject == "no-id":
                        return send(200, {"number": 1})
                    return send(200, {"prompt_id": "x", "number": 1, "node_errors": {"95": {"errors": ["bad"]}}})
                job_id = f"p-{len(self.jobs) + 1}"
                self.jobs.append(StubJob(job_id, payload["prompt"], payload.get("client_id", ""), plan=plan))
                number = len(self.jobs)
            return send(200, {"prompt_id": job_id, "number": number, "node_errors": {}})
        if route == "history":
            job_id = unquote(u.path[len("/history/"):])
            with self._lock:
                job = next((j for j in self.jobs if j.id == job_id), None)
                if job is None:
                    return send(200, {})
                self._advance(job)
                if job.state == "done":
                    return send(200, {job_id: self._history_entry(job)})
            return send(200, {})
        if route == "queue":
            with self._lock:
                def row(i, j):
                    return [i, j.id, {}, {"client_id": j.client_id}, []]

                running = [row(i, j) for i, j in enumerate(j for j in self.jobs if j.state == "running")]
                pending = [row(i, j) for i, j in enumerate(j for j in self.jobs if j.state == "pending")]
            return send(200, {"queue_running": running, "queue_pending": pending})
        if route == "delete":
            ids = (json.loads(body.decode("utf-8") or "{}")).get("delete") or []
            with self._lock:
                for j in self.jobs:
                    if j.id in ids and j.state == "pending":
                        j.state = "deleted"
            return send(200, {})
        if route == "interrupt":
            want = (json.loads(body.decode("utf-8") or "{}")).get("prompt_id")
            with self._lock:
                for j in self.jobs:
                    if j.state == "running" and (not want or j.id == want):
                        j.state = "interrupted"
            return send(200, {})
        if route == "view":
            name = (parse_qs(u.query).get("filename") or [""])[0]
            data = self._files.get(name)
            if data is None:
                data = _default_file(name)
            if data is None:
                return send(404, {})
            return send(200, raw=bytes(data), ctype="application/octet-stream")
        if route == "object_info":
            return send(200, self._object_info)
        return send(404, {})


def start_stub_server(on_prompt=None, files=None, object_info=None) -> ComfyStub:
    """Starts the stub on a free 127.0.0.1 port (threaded; call .close() when done).

    on_prompt(graph, index) may return None, a plan dict {polls?, outcome?, outputs?} or
    {'reject': 'node_errors' | 'no-id' | 400}. outcome: 'success' (default), 'error',
    'error-transient' (connection-like message) or 'vanish' (forgotten by the server).
    polls: history polls until the job is done (default 2; the first poll shows it running).
    files: /view bytes by filename (default a valid PNG / MP4 / MP3 by extension).
    object_info: the /object_info answer (default {}).
    """
    stub = ComfyStub(on_prompt, files, object_info)

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            stub._handle(self, "GET")

        def do_POST(self):  # noqa: N802
            stub._handle(self, "POST")

        def log_message(self, *args):  # silence
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.daemon_threads = True
    stub._server = server
    stub.url = f"http://127.0.0.1:{server.server_address[1]}"
    stub._thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
    stub._thread.start()
    return stub
