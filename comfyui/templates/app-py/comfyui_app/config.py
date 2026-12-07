"""ComfyUI app module (comfyui skill). DO NOT EDIT in a project."""
from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import urlsplit

from .errors import config_error

DEFAULT_REQUEST_TIMEOUT_S = 30.0


@dataclass
class ComfyConfig:
    #: ComfyUI base URL from the app's settings, read server-side, e.g. http://192.168.1.30:8188
    endpoint: str
    #: Per HTTP request (connect and each socket read); default 30 s. Waiting for a job is
    #: limited by RunOptions.wait_limit_s instead.
    request_timeout_s: float = DEFAULT_REQUEST_TIMEOUT_S


def endpoint_of(cfg: ComfyConfig) -> str:
    """The endpoint as `scheme://host[:port][/path]` without a trailing slash; credentials are refused."""
    raw = getattr(cfg, "endpoint", None)
    try:
        if not isinstance(raw, str):
            raise ValueError
        url = urlsplit(raw)
        _ = url.port  # raises ValueError for a bad port
        if not url.scheme or not url.netloc:
            raise ValueError
    except ValueError:
        raise config_error("The ComfyUI endpoint is not a valid URL.") from None
    if url.scheme not in ("http", "https"):
        raise config_error("The ComfyUI endpoint must use http or https.")
    if not url.hostname:
        raise config_error("The ComfyUI endpoint is not a valid URL.")
    if url.username or url.password:
        raise config_error("The ComfyUI endpoint must not contain a user name or password.")
    if url.query or url.fragment or "?" in raw or "#" in raw:
        raise config_error("The ComfyUI endpoint must not contain a query or fragment.")
    return raw.rstrip("/")
