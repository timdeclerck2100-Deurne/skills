"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

run_job: the stateless job runner (design 7). Uploads, builds, queues, watches, recovers by a known
prompt ID, downloads, validates and returns bytes. The app persists state through the hooks; the
module never touches its database, routes or UI. Synchronous: run it in a worker thread or process.

Retries: only transient errors, only for one HTTP operation at a time (upload and queue before a
prompt ID exists; history, queue and download reads after). A completed job is never re-rendered;
a lost /prompt answer may queue a duplicate job (accepted under the single-user risk level).

Watching is polling only (no WebSocket in the Python module): progress is reported through
on_status ('queued' / 'running'). Cancelling: set the optional `cancel_event` (threading.Event) in
RunOptions; run_job then raises ComfyCancelled and leaves the server job alone. cancel_job deletes
a pending job or interrupts a running one.
"""
from __future__ import annotations

import re
import time
import uuid
from dataclasses import dataclass, field
from typing import Callable, Optional

from .background import NoGreenScreenDetectedError, UnsupportedImageError, apply_background_treatment, remove_green_screen
from .client import delete_queued, download_output, get_history, get_queue, interrupt, queue_prompt, upload_image
from .config import ComfyConfig
from .errors import ComfyCancelled, ComfyError, config_error
from .outputs import select_outputs, validate_output
from .workflows import TASK_BUILDERS, BuiltWorkflow

DEFAULT_WAIT_LIMIT_S = 900
MIN_VIDEO_WAIT_LIMIT_S = 600
DEFAULT_POLL_S = 2

_TRANSIENT_EXECUTION = re.compile(
    r"connection|timed? ?out|timeout|ECONN|EPIPE|socket hang up|\b(?:HTTP|status(?: code)?)[\s:/]*5\d\d\b|internal server error|service unavailable|bad gateway|gateway timeout", re.I | re.ASCII
)
_IMAGE_TASKS = ("TEXT_TO_IMAGE", "EDIT_ONE_IMAGE", "COMBINE_TWO_IMAGES", "COMBINE_THREE_IMAGES")


@dataclass
class Upload:
    bytes: bytes
    name: str


@dataclass
class ComfyJob:
    """task: one of COMFY_TASKS. build: the builder input (a dict) without the uploaded image names."""

    task: str
    build: dict
    #: The app's ComfyUI client ID (any non-empty string; new_client_id() makes one).
    client_id: str
    #: Source images in role order (image 1, 2, 3) as Upload or (bytes, name); not uploaded again
    #: when known_prompt_id is set.
    uploads: list = field(default_factory=list)
    #: A prompt ID the app saved earlier: resume watching it, never queue again.
    known_prompt_id: Optional[str] = None
    #: Image tasks only; 'none' (default) or 'greenscreen'.
    background: Optional[str] = None


@dataclass
class RunHooks:
    """All optional, all called synchronously; an exception from one stops the run."""

    on_uploaded: Optional[Callable[[list], object]] = None
    #: Persist the ID here: run_job waits for this hook before it starts waiting.
    on_prompt_id: Optional[Callable[[str], object]] = None
    on_status: Optional[Callable[[str], object]] = None  # 'queued' | 'running'
    #: n = 1 at the start, then before every automatic retry with the error that caused it.
    on_attempt: Optional[Callable[..., object]] = None  # (n, error=None)


@dataclass
class RunOptions:
    retry_attempts: int = 3  # 1 means no automatic retry
    backoff_s: Callable[[int], float] = lambda n: n  # noqa: E731
    wait_limit_s: float = DEFAULT_WAIT_LIMIT_S  # video needs at least MIN_VIDEO_WAIT_LIMIT_S (skill rule)
    poll_s: float = DEFAULT_POLL_S
    cancel_event: Optional[object] = None  # threading.Event


@dataclass
class ComfyFile:
    bytes: bytes
    filename: str
    mime: str
    kind: str


@dataclass
class BackgroundResult:
    original: ComfyFile
    transparent: ComfyFile


@dataclass
class JobResult:
    prompt_id: str
    files: list
    #: 1 + automatic retries used in this run.
    attempts: int
    #: background 'greenscreen' only: the original and its ClearFrame result, per image.
    background: Optional[list] = None


def _sleep(seconds: float, cancel_event) -> None:
    if cancel_event is not None:
        if cancel_event.wait(max(0.0, seconds)):
            raise ComfyCancelled()
    elif seconds > 0:
        time.sleep(seconds)


def build_job(job: ComfyJob, uploaded_names: list) -> BuiltWorkflow:
    """Builds the job's graph with the uploaded names in role order (no I/O)."""
    entry = TASK_BUILDERS.get(job.task) if isinstance(job.task, str) else None
    if entry is None:
        raise config_error("Unknown ComfyUI task.")
    build = job.build
    if not isinstance(build, dict):
        raise config_error("Missing build input.")
    if "images" in build or "image" in build:
        raise config_error("Pass source images as uploads; the runner fills in their names.")
    if len(uploaded_names) != entry.images:
        raise config_error(f"{job.task} needs exactly {entry.images} upload(s).")
    background = job.background or "none"
    if background != "none" and job.task not in _IMAGE_TASKS:
        raise config_error("Background treatment applies to image tasks only.")
    data = dict(build)
    if background != "none":
        data["prompt"] = apply_background_treatment(str(build.get("prompt") or ""), background)
    if job.task == "LTX23_IMAGE_TO_VIDEO":
        data["image"] = uploaded_names[0]
    elif entry.images > 0:
        data["images"] = list(uploaded_names)
    return entry.build(data)


def _execution_error(entry: dict, prompt_id: str) -> ComfyError:
    status = entry.get("status") if isinstance(entry.get("status"), dict) else {}
    messages = status.get("messages") if isinstance(status.get("messages"), list) else []
    texts = []
    for m in messages:
        data = m[1] if isinstance(m, list) and len(m) > 1 else None
        msg = data.get("exception_message") if isinstance(data, dict) else None
        if isinstance(msg, str):
            texts.append(msg)
    # The server's text only decides transient or not; it never reaches the error message.
    transient = any(_TRANSIENT_EXECUTION.search(t) for t in texts)
    return ComfyError("execution", transient=transient, retryable=transient, prompt_id=prompt_id)


def _normalize_uploads(uploads) -> list:
    out = []
    for i, u in enumerate(uploads or []):
        if isinstance(u, Upload):
            data, name = u.bytes, u.name
        elif isinstance(u, (tuple, list)) and len(u) == 2:
            data, name = u
        else:
            raise config_error(f"Upload {i + 1} needs bytes and a name.")
        if not isinstance(data, (bytes, bytearray)) or len(data) == 0 or not isinstance(name, str) or not name.strip():
            raise config_error(f"Upload {i + 1} needs bytes and a name.")
        out.append(Upload(bytes(data), name))
    return out


def run_job(cfg: ComfyConfig, job: ComfyJob, hooks: Optional[RunHooks] = None, opts: Optional[RunOptions] = None) -> JobResult:
    hooks = hooks or RunHooks()
    opts = opts or RunOptions()
    cancel = opts.cancel_event
    attempts_max = opts.retry_attempts
    if isinstance(attempts_max, bool) or not isinstance(attempts_max, int) or attempts_max < 1:
        raise config_error("retry_attempts must be a whole number of at least 1.")
    if not isinstance(job, ComfyJob):
        raise config_error("Missing job.")
    if not isinstance(job.client_id, str) or not job.client_id.strip():
        raise config_error("client_id is required.")
    wait_limit = opts.wait_limit_s
    if job.task == "LTX23_IMAGE_TO_VIDEO" and wait_limit < MIN_VIDEO_WAIT_LIMIT_S:
        raise config_error(f"Video jobs need a waiting limit of at least {MIN_VIDEO_WAIT_LIMIT_S} s.")
    if job.known_prompt_id is not None and (not isinstance(job.known_prompt_id, str) or not job.known_prompt_id):
        raise config_error("known_prompt_id must be a non-empty string.")
    entry = TASK_BUILDERS.get(job.task) if isinstance(job.task, str) else None
    if entry is None:
        raise config_error("Unknown ComfyUI task.")

    state = {"attempts": 1, "prompt_id": job.known_prompt_id}
    if hooks.on_attempt:
        hooks.on_attempt(1)

    def retrying(op):
        """One HTTP operation with transient retries; the error keeps the prompt ID once there is one."""
        n = 1
        while True:
            try:
                return op()
            except ComfyError as e:
                if state["prompt_id"] and not e.prompt_id:
                    e.prompt_id = state["prompt_id"]
                if not e.transient or n >= attempts_max:
                    raise
                state["attempts"] += 1
                if hooks.on_attempt:
                    hooks.on_attempt(state["attempts"], e)
                _sleep(opts.backoff_s(n), cancel)
                n += 1

    # 1. Validate, upload in order, build, queue.
    if state["prompt_id"]:
        # Resume: build with neutral names only to know which outputs to collect; nothing is uploaded or queued.
        built = build_job(job, [f"resume-{i + 1}.png" for i in range(entry.images)])
    else:
        uploads = _normalize_uploads(job.uploads)
        if len(uploads) != entry.images:
            raise config_error(f"{job.task} needs exactly {entry.images} upload(s).")
        build_job(job, [f"check-{i + 1}.png" for i in range(len(uploads))])  # input errors before any upload
        names = []
        for u in uploads:
            names.append(retrying(lambda u=u: upload_image(cfg, u.bytes, u.name, cancel_event=cancel)))
        if names and hooks.on_uploaded:
            hooks.on_uploaded(list(names))
        built = build_job(job, names)
        state["prompt_id"] = retrying(lambda: queue_prompt(cfg, built.graph, job.client_id, cancel_event=cancel))
        if hooks.on_prompt_id:
            hooks.on_prompt_id(state["prompt_id"])
    pid = state["prompt_id"]

    # 2. Watch: queue and history polling (authoritative; there is no WebSocket in this module).
    status = {"value": None}

    def set_status(s: str) -> None:
        if status["value"] == s or (status["value"] == "running" and s == "queued"):
            return
        status["value"] = s
        if hooks.on_status:
            hooks.on_status(s)

    deadline = time.monotonic() + wait_limit
    misses = 0
    done = None
    while True:
        if cancel is not None and cancel.is_set():
            raise ComfyCancelled()
        h = retrying(lambda: get_history(cfg, pid, cancel_event=cancel))
        if h is not None:
            st = h.get("status")
            if isinstance(st, dict) and st.get("status_str") == "error":
                raise _execution_error(h, pid)
            done = h
            break
        q = retrying(lambda: get_queue(cfg, cancel_event=cancel))
        if pid in q["running"]:
            misses = 0
            set_status("running")
        elif pid in q["pending"]:
            misses = 0
            set_status("queued")
        else:
            misses += 1
            if misses >= 2:
                raise ComfyError("missing-job", prompt_id=pid)
        if time.monotonic() >= deadline:
            raise ComfyError("wait-limit", prompt_id=pid)
        _sleep(min(opts.poll_s, max(0.0, deadline - time.monotonic())), cancel)

    # 4. Collect: download only, retried on its own; the job is never queued again.
    refs = select_outputs(done.get("outputs"), built.output_selector, built.graph)
    if not refs:
        raise ComfyError("no-output", prompt_id=pid)
    files = []
    for ref in refs:
        data = retrying(lambda ref=ref: download_output(cfg, ref, cancel_event=cancel))
        # 5. Validate.
        mime = validate_output(built.expected_kind, data)
        if not mime:
            raise ComfyError("invalid-output", prompt_id=pid)
        files.append(ComfyFile(data, ref.filename, mime, built.expected_kind))

    # 6. Background: ClearFrame on every downloaded image.
    background = None
    if (job.background or "none") == "greenscreen":
        background = []
        for original in files:
            try:
                out = remove_green_screen(original.bytes)
            except NoGreenScreenDetectedError:
                raise ComfyError("invalid-output", prompt_id=pid, problems=["No green screen detected"]) from None
            except UnsupportedImageError:
                raise ComfyError("invalid-output", prompt_id=pid, problems=["The image could not be decoded for background removal"]) from None
            stem = re.sub(r"\.[^.]+$", "", original.filename)
            background.append(BackgroundResult(original, ComfyFile(out, f"{stem}-transparent.png", "image/png", "image")))
    return JobResult(pid, files, state["attempts"], background)


def cancel_job(cfg: ComfyConfig, prompt_id: str, *, cancel_event=None) -> str:
    """Deletes a pending job or interrupts a running one. The app decides when to call it.
    Returns 'deleted', 'interrupted' or 'not-found'."""
    if not isinstance(prompt_id, str) or not prompt_id:
        raise config_error("prompt_id is required.")
    q = get_queue(cfg, cancel_event=cancel_event)
    if prompt_id in q["pending"]:
        delete_queued(cfg, [prompt_id], cancel_event=cancel_event)
        return "deleted"
    if prompt_id in q["running"]:
        interrupt(cfg, prompt_id, cancel_event=cancel_event)
        return "interrupted"
    return "not-found"


def new_client_id() -> str:
    """A fresh client ID for apps that don't keep one per user."""
    return str(uuid.uuid4())
