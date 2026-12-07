# ComfyUI app module, Python (comfyui skill 6.0)

The Python edition of the ComfyUI app module: ComfyUI transport, workflow builders, a capability check, a stateless job runner, deterministic prompt checks and the ClearFrame background removal. **Python 3.10+, standard library only.** It mirrors the TypeScript module (`../app-ts`) except for LLM calls and WebSocket progress (see the parity table).

Everything is imported from `comfyui_app`; test helpers come from `comfyui_app.testing`.

**Never edited in a project.** A needed change goes back to the comfyui skill (new version, fresh copy). `comfyui_app/MANIFEST.json` lists the sha256 of every skill-owned file; the development-workflow audit checks the project copy against it, and the copied test checks it too. The module is stateless: your app keeps its own task table and saves state through the runner's hooks.

## What gets copied

`S` is this folder, `comfyui/templates/app-py` in the skill. Do not copy this README over the project's own `README.md`.

| From `S` | To the project | Owner |
|---|---|---|
| `comfyui_app/` (code, `workflows/*.json`, `MANIFEST.json`) | `comfyui_app/` | Skill. Never edited |
| `tests/test_comfyui_app.py` | `tests/` | Skill. Never edited |
| `tests/fixtures/comfyui/` (`builders.json`, `checks.json`) | `tests/fixtures/comfyui/` | Skill. Shared with the TypeScript module |

```sh
S=<path to the skill>/comfyui/templates/app-py
mkdir -p tests/fixtures
cp -r "$S/comfyui_app" .
cp "$S/tests/test_comfyui_app.py" tests/
cp -r "$S/tests/fixtures/comfyui" tests/fixtures/
```

The builders read the seven workflow JSON files from `COMFY_WORKFLOWS_DIR` if set, else from `comfyui_app/workflows` next to the code, else from `./comfyui_app/workflows` under the working directory. Make sure the `workflows/` folder is deployed with the package.

Prompt-writing tasks (the app's own LLM writing ComfyUI prompts) are **TypeScript only**, because the shared LLM module is TypeScript only. A Python app can still use `check_prompt_fields` and `validate_submitted_prompt` on prompts written by the user or by its own model code, and the model-facing guides `model-prompt-*.md` at the skill root.

## API overview

```python
from comfyui_app import (
    ComfyConfig, ComfyError, ComfyCancelled, ComfyJob, RunHooks, RunOptions, Upload,
    run_job, cancel_job, new_client_id, check_capabilities, validate_submitted_prompt,
)
import threading

cfg = ComfyConfig(endpoint=settings["comfy_endpoint"], request_timeout_s=30.0)  # http(s)://host[:port][/path]
problems = check_capabilities(cfg, "LTX23_IMAGE_TO_VIDEO", model="10Eros_v1-Q4_K_M.gguf", use_lora=True)  # [] = OK

cancel = threading.Event()
job = ComfyJob(
    task="TEXT_TO_IMAGE",
    build={"model": "flux", "prompt": prompt, "aspect_ratio": "2:3", "use_lora": True},
    client_id=new_client_id(),
    # known_prompt_id=saved["prompt_id"],   # resume: never queues again
    # background="greenscreen",             # image tasks only; default "none"
)
result = run_job(
    cfg,
    job,
    RunHooks(
        on_prompt_id=lambda pid: db.save(task_id, prompt_id=pid),  # persist BEFORE waiting
        on_status=lambda s: db.save(task_id, status=s),            # "queued" | "running"
    ),
    RunOptions(retry_attempts=3, wait_limit_s=900, poll_s=2, cancel_event=cancel),
)
png = result.files[0].bytes   # result.prompt_id, result.attempts, result.background
```

- **Config:** `ComfyConfig(endpoint, request_timeout_s=30.0)`.
- **Errors:** `ComfyError` with `code`, `transient`, `retryable`, `status`, `prompt_id`, `problems` and fixed, content-free messages. The codes, and which are transient or retryable, are those of the TypeScript module (`unavailable`, `http`, `rejected`, `execution`, `missing-job`, `no-output`, `invalid-output`, `wait-limit`, `capability`, `config`). `ComfyCancelled` is raised when `cancel_event` is set (it is not a `ComfyError`).
- **Client:** `upload_image`, `queue_prompt`, `get_history`, `get_queue`, `download_output`, `interrupt`, `delete_queued`, `get_object_info`; each takes `cfg` first and an optional keyword `cancel_event`.
- **Builders:** one per atomic task, taking a dict with snake_case keys: `build_text_to_image`, `build_edit_one_image`, `build_combine_two_images`, `build_combine_three_images`, `build_image_to_video`, `build_music`. `TASK_BUILDERS` maps a task name from `COMFY_TASKS` to its builder and image count. Same rules as the TypeScript README (aspect ratios in `ASPECT_RATIOS` / `size_for`; `use_lora` defaults to `True`; LTX models `LTX_MODELS`, duration 0 < d ≤ `LTX_MAX_SECONDS`, frames `frames_for`, fixed 1280×720; unresolved `<…>` is fatal).
- **Runner:** `run_job(cfg, job, hooks, opts)` and `cancel_job(cfg, prompt_id)`; same flow, retry rules and results as `runJob` / `cancelJob`.
  - `ComfyJob(task, build, client_id, uploads=[], known_prompt_id=None, background=None)`. `uploads` are `Upload(bytes, name)` (or `(bytes, name)` tuples) in role order; `build` never carries image names.
  - `RunHooks(on_uploaded, on_prompt_id, on_status, on_attempt)`, all synchronous. A hook that raises stops the run.
  - `RunOptions(retry_attempts=3, backoff_s=lambda n: n, wait_limit_s=900, poll_s=2, cancel_event=None)`. A video job needs `wait_limit_s >= 600` (`MIN_VIDEO_WAIT_LIMIT_S`), else `config`.
  - `JobResult(prompt_id, files, attempts, background)`; `ComfyFile(bytes, filename, mime, kind)`; with `background="greenscreen"`, `background` holds `BackgroundResult(original, transparent)` per image.
  - Only transient errors are retried, one HTTP operation at a time; a download failure retries the download only; `execution` and `wait-limit` are never retried inside `run_job`; a lost `/prompt` answer may duplicate a job (accepted).
- **Background:** `apply_background_treatment(prompt, "greenscreen")` and `remove_green_screen(png_bytes)` (the ClearFrame engine moved from `clearframe.example.py`; stdlib PNG codec, Pillow only if it happens to be installed). `GREENSCREEN_CLAUSE`, `NoGreenScreenDetectedError`, `UnsupportedImageError`.
- **Checks:**

```python
from comfyui_app import validate_submitted_prompt

verdict = validate_submitted_prompt(
    "edit",
    {"prompt": user_text},
    {"roles": ["image 1", "image 2"], "avoid_terms": ["Dae"], "background": "none"},
)
if not verdict.ok:
    return reject(verdict.errors)      # CheckIssue(path, severity, code, message)
show(verdict.warnings)
```

  `kind` is `"image" | "edit" | "video" | "instrumental" | "song"`; fields are dicts with `prompt`, `style`, `arrangement`, `lyrics`; the context keys are `roles`, `background`, `avoid_terms`, `manual`, `targets` (`prompt`, `style`, `sections`, `lyric_lines`). Hard checks, warnings, codes and message texts are identical to the TypeScript module. `check_prompt_fields` returns the raw issue list; `DEFAULT_TARGETS` holds the word targets. For an edited or hand-written prompt `manual` defaults to `True`: count deviations are warnings only.

## Parity table (TypeScript ↔ Python)

| Topic | TypeScript (`@/lib/comfyui`) | Python (`comfyui_app`) |
|---|---|---|
| Naming | camelCase functions and fields (`runJob`, `aspectRatio`, `useLora`, `knownPromptId`) | snake_case (`run_job`, `aspect_ratio`, `use_lora`, `known_prompt_id`). Same builder keys, check codes and messages |
| Config | `ComfyConfig { endpoint, fetch?, requestTimeoutMs? }` | `ComfyConfig(endpoint, request_timeout_s)` (no custom fetch) |
| Time units | milliseconds: `requestTimeoutMs`, `waitLimitMs` (900 000), `pollMs` (2 000), `retry.backoffMs(n)` (`n × 1000`) | **seconds**: `request_timeout_s` (30), `wait_limit_s` (900), `poll_s` (2), `backoff_s(n)` (`n`) |
| Cancel | `abortSignal` (`AbortSignal`) in `RunOptions` and client calls; stops waiting with an `AbortError` | `cancel_event` (`threading.Event`) in `RunOptions` and client calls; raises `ComfyCancelled`. Checked before each request and between polls |
| Retry options | `retry: { attempts, backoffMs }` | `retry_attempts`, `backoff_s` |
| Progress | `onProgress({ value, max })` from WebSocket; `watchProgress` | **None.** No stdlib WebSocket client, so progress is polling only: `on_status` ("queued" / "running") is the only signal |
| Hooks | async, awaited | synchronous |
| Runner types | `ComfyJob` (a union per task), `RunHooks`, `ComfyRunOptions`, `JobResult` | dataclasses `ComfyJob`, `Upload`, `RunHooks`, `RunOptions`, `JobResult`, `ComfyFile`, `BackgroundResult` |
| Bytes | `Uint8Array` | `bytes` |
| Background | `removeGreenScreen` needs `sharp` (loaded lazily) | `remove_green_screen`: standard library; Pillow optional (allows JPEG/WebP input). A non-PNG input without Pillow raises `UnsupportedImageError`, which the runner reports as `invalid-output` |
| Capability check | `checkCapabilities(cfg, task, { model, useLora })` | `check_capabilities(cfg, task, model=…, use_lora=…)` |
| Prompt checks | `checkPromptFields`, `validateSubmittedPrompt` (`{ ok, errors, warnings }`) | `check_prompt_fields`, `validate_submitted_prompt` (`SubmittedResult(ok, errors, warnings)`); context keys snake_case (`avoid_terms`, `targets.lyric_lines`) |
| **Prompt-writing tasks** | `writeImagePrompt`, `writeEditPrompt`, `writeVideoPrompt`, `writeMusicPrompt`, `_comfy-*` templates, `COMFY_PROMPT_TASKS` | **None** (the LLM module is TypeScript only). Use the checks and the `model-prompt-*.md` guides |
| Stub server | `startComfyStubServer` (HTTP + WebSocket) | `start_stub_server` (HTTP; also a context manager) |
| Shared tests | `test/fixtures/comfyui/builders.json`, `checks.json` | the same fixtures (`tests/fixtures/comfyui/`): both languages assert identical builder graphs and check results |
| LTX frames | `max(1, floor(d × 24 + 0.5))` | the same (half up in both languages) |
| Errors | `ComfyError` (`promptId`) | `ComfyError` (`prompt_id`) |

## Running the tests

From the project root (the test reads `comfyui_app/MANIFEST.json`, `comfyui_app/workflows/` and `tests/fixtures/comfyui/` relative to it):

```sh
python3 -m unittest discover -s tests -v
```

The tests use `comfyui_app.testing.start_stub_server`; no live ComfyUI is needed:

```python
from comfyui_app.testing import start_stub_server

with start_stub_server() as stub:
    cfg = ComfyConfig(endpoint=stub.url)
    ...
    assert stub.count("prompt") == 1
```

`start_stub_server(on_prompt=None, files=None, object_info=None)`: `on_prompt(graph, index)` may reject a graph or plan a run (`polls`, `outcome` of `success`, `error`, `error-transient`, `vanish`); `stub.fail_next(route, count, failure)` injects HTTP errors, resets or broken JSON. `make_png` is exported from `testing` too.

## Migration notes

Same five steps as the TypeScript migration guide (`../app-ts/README.md` → Migrating an existing app), without the prompt-writing step:

1. Copy `comfyui_app/` and the tests; point the settings at the existing endpoint; run `check_capabilities` where the app shows its settings.
2. Replace hand-written graph patching with builders and the submit, poll and download loop with `run_job`. Keep the app's own task table and map `on_prompt_id`, `on_status` to it. Resume with `known_prompt_id`; use `cancel_job` for Cancel.
3. The app's own prompt writing stays in the app (no LLM calls in this module).
4. Route edited and hand-written prompts through `validate_submitted_prompt`.
5. Move background and negative policy to code options (`background="greenscreen"`, the app's fixed `negative_prompt`, `use_lora`, `retry_attempts`). Delete prompt text about them.

Scripts that used the old runners are unaffected: the `*.example.py` runners in the skill root are now thin wrappers over this package and produce the same graphs for the same job fields (their golden JSON lives in the skill's `tests/golden/`). Differences from the old runners: errors are `ComfyError` instead of bare `urllib` errors, and LTX frame counts round half up (the old runner used banker's rounding, which only differs at exact halves).
