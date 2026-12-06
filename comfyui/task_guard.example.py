"""Runtime task-isolation guard shared by the ComfyUI example entry points."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
MANIFEST_PATH = HERE / "task-routing.json"


class TaskIsolationError(ValueError):
    """Raised when an entry point, workflow, schema, or input count is mixed."""


def _manifest() -> dict[str, dict[str, Any]]:
    data = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not data:
        raise TaskIsolationError("task-routing.json is missing or invalid.")
    return data


def assert_task_contract(
    *,
    task_type: str,
    script_path: str | Path,
    workflow_path: str | Path,
    job: dict[str, Any],
) -> None:
    routes = _manifest()
    if task_type not in routes:
        raise TaskIsolationError(f"Unknown task_type {task_type!r}; select exactly one declared task.")

    route = routes[task_type]
    actual_script = Path(script_path).name
    actual_workflow = Path(workflow_path).name

    if actual_script != route["script"]:
        raise TaskIsolationError(
            f"TASK ISOLATION FAILURE: {task_type} must run with {route['script']}, not {actual_script}."
        )
    if actual_workflow not in route["workflows"]:
        raise TaskIsolationError(
            f"TASK ISOLATION FAILURE: {task_type} cannot use {actual_workflow}; "
            f"allowed workflow(s): {', '.join(route['workflows'])}."
        )
    if job.get("task_type") != task_type:
        raise TaskIsolationError(
            f"Job task_type must be exactly {task_type!r}; got {job.get('task_type')!r}."
        )

    required = set(route["required_job_fields"])
    optional = set(route.get("optional_job_fields", []))
    actual = set(job)
    missing = required - actual
    unknown = actual - required - optional
    if missing:
        raise TaskIsolationError(f"Missing required fields for {task_type}: {sorted(missing)}")
    if unknown:
        raise TaskIsolationError(
            f"Fields from another task are forbidden for {task_type}: {sorted(unknown)}"
        )

    expected_images = int(route["input_images"])
    if expected_images == 0:
        if "input_images" in job or "input_image" in job:
            raise TaskIsolationError(f"{task_type} must not contain source-image fields.")
    else:
        images = job.get("input_images")
        if not isinstance(images, list) or len(images) != expected_images:
            raise TaskIsolationError(
                f"{task_type} requires exactly {expected_images} item(s) in input_images."
            )
