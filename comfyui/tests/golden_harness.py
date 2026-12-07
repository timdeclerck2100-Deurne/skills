"""Golden-graph harness for the bundled example runners (skill-internal).

Runs each runner's main() with a fixed seed and a fixed datetime, with the network stubbed
(upload returns a fixed name, queue_prompt captures the graph), and returns the graphs.

    python3 tests/golden_harness.py --write      # (re)writes tests/golden/<runner>.json

The goldens were captured from the pre-6.0 runners (before they moved onto templates/app-py).
Only rewrite them for an intentional graph change.
"""
from __future__ import annotations

import contextlib
import copy
import importlib.util
import io
import json
import os
import secrets
import sys
import tempfile
from datetime import datetime
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
GOLDEN = Path(__file__).resolve().parent / "golden"
FIXED_NOW = datetime(2026, 1, 2, 3, 4, 5)
FIXED_SEED = 123456789


class FakeDatetime(datetime):
    @classmethod
    def now(cls, tz=None):  # noqa: D401
        return cls(2026, 1, 2, 3, 4, 5)


def _urandom(n: int) -> bytes:
    return (0).to_bytes(max(0, n - 8), "big") + FIXED_SEED.to_bytes(8, "big") if n >= 8 else bytes(n)


def _variants(runner: str) -> list[tuple[str, callable]]:
    def job_of(mod):
        return mod.JOB if hasattr(mod, "JOB") else mod.JOBS[0]

    def set_(**kw):
        def f(mod):
            job_of(mod).update(kw)
        return f

    if runner == "generate_images":
        return [
            ("flux-default", lambda m: None),
            ("flux-no-lora", set_(use_lora=False)),
            ("krea2-default", set_(model="krea2")),
            ("krea2-no-lora-9x16", set_(model="krea2", use_lora=False, aspect_ratio="9:16")),
        ]
    if runner.startswith("edit_flux"):
        return [("default", lambda m: None), ("no-lora", set_(use_lora=False))]
    if runner == "generate_ltx23_image_to_video":
        return [
            ("default", lambda m: None),
            ("no-lora", set_(use_lora=False)),
            ("dev-model-2.5s", set_(model="ltx-2.3-22b-dev-Q4_K_M.gguf", duration_seconds=2.5)),
        ]
    if runner == "generate_music_yue2":
        return [
            ("default", lambda m: None),
            ("melody-no-planning", set_(abc_planning=False, planning_mode="melody", max_duration=90)),
            ("melody-planning", set_(planning_mode="melody", seed=77)),
        ]
    raise KeyError(runner)


RUNNERS = [
    "generate_images",
    "edit_flux_1_image",
    "edit_flux_2_images",
    "edit_flux_3_images",
    "generate_ltx23_image_to_video",
    "generate_music_yue2",
]


def _load(runner: str):
    path = SKILL / f"{runner}.example.py"
    spec = importlib.util.spec_from_file_location(f"golden_{runner}_{id(object())}", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def capture(runner: str) -> dict:
    """{variant: [graph, ...]} for one runner."""
    result: dict[str, list] = {}
    old_cwd = os.getcwd()
    old_urandom, old_randbelow = os.urandom, secrets.randbelow
    with tempfile.TemporaryDirectory() as tmp:
        os.chdir(tmp)
        try:
            for label, mutate in _variants(runner):
                mod = _load(runner)
                job = copy.deepcopy(mod.JOB if hasattr(mod, "JOB") else mod.JOBS)
                mutate(mod)
                for name in {Path(p).name for j in ([mod.JOB] if hasattr(mod, "JOB") else mod.JOBS) for p in j.get("input_images", [])}:
                    Path(name).write_bytes(b"\x89PNG\r\n\x1a\n")
                graphs: list = []
                mod.datetime = FakeDatetime
                mod.api.upload_image = lambda server_url, path, subfolder="ai-agent-edits": f"{subfolder}/{Path(path).name}"
                mod.api.queue_prompt = lambda server_url, workflow, _g=graphs: (_g.append(json.loads(json.dumps(workflow))) or f"prompt-{len(_g)}")
                mod.api.wait_for_outputs = lambda *a, **k: {}
                mod.api.download_outputs = lambda *a, **k: []
                secrets.randbelow = lambda n: FIXED_SEED % n
                os.urandom = _urandom
                try:
                    with contextlib.redirect_stdout(io.StringIO()):
                        mod.main()
                finally:
                    secrets.randbelow, os.urandom = old_randbelow, old_urandom
                result[label] = graphs
                del job
        finally:
            os.chdir(old_cwd)
    return result


if __name__ == "__main__":
    if "--write" not in sys.argv:
        sys.exit(__doc__)
    GOLDEN.mkdir(exist_ok=True)
    for name in RUNNERS:
        data = capture(name)
        (GOLDEN / f"{name}.json").write_text(json.dumps(data, indent=1, sort_keys=False) + "\n", encoding="utf-8")
        print(name, {k: len(v) for k, v in data.items()})
