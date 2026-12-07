"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project.

Every failure the module reports is a ComfyError with a fixed, content-free message: never a
server response body, a prompt or a file name sent by the server.
"""
from __future__ import annotations

from typing import Optional

CODES = (
    "unavailable",
    "http",
    "rejected",
    "execution",
    "missing-job",
    "no-output",
    "invalid-output",
    "wait-limit",
    "capability",
    "config",
)

MESSAGES = {
    "unavailable": "ComfyUI is not reachable (connection failed or timed out).",
    "http": "ComfyUI answered with an HTTP error.",
    "rejected": "ComfyUI rejected the workflow.",
    "execution": "ComfyUI failed while running the workflow.",
    "missing-job": "ComfyUI no longer knows this job (not queued and not in its history).",
    "no-output": "The job finished without the expected output.",
    "invalid-output": "The downloaded output is not a valid file of the expected kind.",
    "wait-limit": "The job did not finish within the waiting limit. It may still be running.",
    "capability": "ComfyUI is missing a node or model file this workflow needs.",
    "config": "Invalid ComfyUI job input.",
}

# code -> (transient, retryable)
DEFAULT_FLAGS = {
    "unavailable": (True, True),
    "http": (False, False),
    "rejected": (False, False),
    "execution": (False, False),
    "missing-job": (False, True),
    "no-output": (False, False),
    "invalid-output": (False, False),
    "wait-limit": (True, True),
    "capability": (False, False),
    "config": (False, False),
}


class ComfyError(Exception):
    """A failure with a stable `code`, `transient` and `retryable` flags and a fixed message."""

    def __init__(
        self,
        code: str,
        *,
        transient: Optional[bool] = None,
        retryable: Optional[bool] = None,
        status: Optional[int] = None,
        prompt_id: Optional[str] = None,
        problems: Optional[list] = None,
        detail: Optional[str] = None,
    ) -> None:
        if code not in MESSAGES:
            raise ValueError(f"Unknown ComfyError code {code!r}")
        text = f"{MESSAGES[code]} {detail}" if detail and code in ("config", "capability") else MESSAGES[code]
        super().__init__(text)
        default_transient, default_retryable = DEFAULT_FLAGS[code]
        self.code = code
        #: A temporary condition: retrying the same step may succeed.
        self.transient = default_transient if transient is None else transient
        #: The user may retry (Retry button). Automatic retries happen only for transient errors.
        self.retryable = default_retryable if retryable is None else retryable
        self.status = status
        #: The prompt ID, when one exists: the app keeps it to resume or cancel the job.
        self.prompt_id = prompt_id
        self.problems = list(problems) if problems else None


class ComfyCancelled(Exception):
    """The caller's cancel_event was set. The job on the server is left alone (use cancel_job)."""

    def __init__(self) -> None:
        super().__init__("The operation was cancelled.")


def http_error(status: int, prompt_id: Optional[str] = None) -> ComfyError:
    """HTTP status -> error: 408, 429 and 5xx are transient; every other status is final."""
    transient = status in (408, 429) or status >= 500
    return ComfyError("http", status=status, transient=transient, retryable=transient, prompt_id=prompt_id)


def config_error(detail: str) -> ComfyError:
    return ComfyError("config", detail=detail)
