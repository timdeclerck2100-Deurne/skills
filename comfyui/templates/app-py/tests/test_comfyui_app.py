"""ComfyUI app module tests (comfyui skill). Copied unchanged; never edited in a project.

Builders, client, capabilities, runner and checks against the stub server (comfyui_app.testing).
No live ComfyUI. Run from the project root that holds comfyui_app/ and tests/:

    python3 -m unittest discover -s tests -v
"""
from __future__ import annotations

import copy
import hashlib
import http.server
import json
import os
import re
import socket
import sys
import tempfile
import threading
import unittest
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from comfyui_app import (  # noqa: E402
    COMFY_MODULE_VERSION,
    GREENSCREEN_CLAUSE,
    ComfyCancelled,
    ComfyConfig,
    ComfyError,
    ComfyJob,
    OutputFile,
    RunHooks,
    RunOptions,
    TASK_BUILDERS,
    Upload,
    build_edit_one_image,
    build_image_to_video,
    build_music,
    build_text_to_image,
    cancel_job,
    capability_problems,
    check_capabilities,
    check_prompt_fields,
    DEFAULT_TARGETS,
    delete_queued,
    download_output,
    get_history,
    get_queue,
    image_info,
    interrupt,
    queue_prompt,
    run_job,
    select_outputs,
    set_optional_lora,
    size_for,
    upload_image,
    validate_output,
    validate_submitted_prompt,
)
from comfyui_app.testing import STUB_MP3, STUB_MP4, make_png, start_stub_server  # noqa: E402

FIXTURES = ROOT / "tests" / "fixtures" / "comfyui"


def fixture(name: str):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def snake(key: str) -> str:
    return re.sub(r"([A-Z])", lambda m: "_" + m.group(1).lower(), key)


def snake_keys(obj: dict) -> dict:
    return {snake(k): v for k, v in obj.items()}


def with_now(inp: dict) -> dict:
    out = snake_keys(inp)
    if isinstance(out.get("now"), str):
        out["now"] = datetime.fromisoformat(out["now"])
    return out


def build(task: str, inp: dict):
    return TASK_BUILDERS[task].build(with_now(inp))


class ComfyTestCase(unittest.TestCase):
    def expect_error(self, code: str, fn, *args, **kwargs) -> ComfyError:
        with self.assertRaises(ComfyError) as cm:
            fn(*args, **kwargs)
        self.assertEqual(cm.exception.code, code)
        return cm.exception


class ModuleCopyTest(unittest.TestCase):
    def test_every_skill_owned_file_matches_manifest(self):
        manifest = json.loads((ROOT / "comfyui_app" / "MANIFEST.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["module"], "comfyui-app-py")
        self.assertEqual(COMFY_MODULE_VERSION, "6.0.0")
        self.assertGreater(len(manifest["files"]), 10)
        for rel, sha in manifest["files"].items():
            actual = hashlib.sha256((ROOT / rel).read_bytes()).hexdigest()
            self.assertEqual(actual, sha, rel)

    def test_stdlib_only(self):
        for path in (ROOT / "comfyui_app").glob("*.py"):
            for line in path.read_text(encoding="utf-8").splitlines():
                m = re.match(r"\s*(?:import|from)\s+([A-Za-z_][\w]*)", line)
                if m and not line.lstrip().startswith("from ."):
                    mod = m.group(1)
                    self.assertTrue(mod in sys.stdlib_module_names or mod in ("comfyui_app", "PIL"), f"{path.name}: {mod}")


class BuildersTest(ComfyTestCase):
    data = fixture("builders.json")

    def test_shared_fixture_cases(self):
        for c in self.data["cases"]:
            with self.subTest(c["name"]):
                built = build(c["task"], c["input"])
                for node, inputs in (c.get("expect") or {}).items():
                    self.assertIn(node, built.graph, f"node {node}")
                    for k, v in inputs.items():
                        self.assertEqual(built.graph[node]["inputs"][k], v, f"{node}.{k}")
                self.assertIsNone(re.search(r'<[^<>"]*>', json.dumps(built.graph)))

    def test_shared_fixture_errors(self):
        for c in self.data["errors"]:
            with self.subTest(c["name"]):
                self.expect_error("config", build, c["task"], c["input"])

    def test_output_selector_and_kind_per_task(self):
        img = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1})
        self.assertEqual(img.expected_kind, "image")
        self.assertEqual((img.output_selector.kind, img.output_selector.class_types, img.output_selector.type), ("image", ["SaveImage"], "output"))
        vid = build_image_to_video({"prompt": "x", "duration_seconds": 2, "seed": 1, "image": "a.png"})
        self.assertEqual((vid.output_selector.kind, vid.output_selector.nodes, vid.output_selector.extensions), ("video", ["75"], [".mp4"]))
        mus = build_music({"style": "x", "lyrics": "", "seed": 1})
        self.assertEqual((mus.output_selector.kind, mus.output_selector.nodes, mus.output_selector.extensions), ("audio", ["10"], [".mp3"]))

    def test_random_seed_when_none_given(self):
        a = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1"})
        seed = a.graph["106"]["inputs"]["seed"]
        self.assertIsInstance(seed, int)
        self.assertTrue(0 <= seed < 2**31)

    def test_never_changes_the_workflow_file_on_disk(self):
        path = ROOT / "comfyui_app" / "workflows" / "flux-image-edit.json"
        before = path.read_bytes()
        build_edit_one_image({"prompt": "image 1", "aspect_ratio": "1:1", "seed": 1, "images": ["a.png"], "use_lora": False})
        self.assertEqual(path.read_bytes(), before)

    def test_workflow_copies_are_valid_json(self):
        # the shipped copies keep their placeholders (not valid JSON for the raw numeric ones), so only check the plain graphs
        for name in ("flux-image-edit.json", "flux-2-image-edit.json", "flux-3-image-edit.json", "audio_yue2_text2music.json"):
            json.loads((ROOT / "comfyui_app" / "workflows" / name).read_text(encoding="utf-8").replace("<", "").replace(">", ""))

    def test_frames_round_half_up_and_prefix_rules(self):
        self.assertEqual(build_image_to_video({"prompt": "x", "duration_seconds": 0.0625, "seed": 1, "image": "a.png"}).graph["112"]["inputs"]["value"], 2)
        self.assertEqual(build_image_to_video({"prompt": "x", "duration_seconds": 15, "seed": 1, "image": "a.png"}).graph["112"]["inputs"]["value"], 360)
        built = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1, "prefix": "app/out_1-a"})
        self.assertEqual(built.graph["105"]["inputs"]["filename_prefix"], "app/out_1-a")

    def test_sizes_come_from_the_approved_table_only(self):
        self.assertEqual(size_for("9:16"), (752, 1328))
        self.expect_error("config", size_for, "toString")
        self.expect_error("config", size_for, "5:4")

    def test_bool_is_not_a_seed_or_a_number(self):
        self.expect_error("config", build_text_to_image, {"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": True})
        self.expect_error("config", build_image_to_video, {"prompt": "x", "duration_seconds": True, "seed": 1, "image": "a.png"})


class WorkflowPlaceholderTest(ComfyTestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = os.environ.get("COMFY_WORKFLOWS_DIR")
        os.environ["COMFY_WORKFLOWS_DIR"] = self.tmp.name
        self.flux = (ROOT / "comfyui_app" / "workflows" / "flux.json").read_text(encoding="utf-8")

    def tearDown(self):
        if self.old is None:
            os.environ.pop("COMFY_WORKFLOWS_DIR", None)
        else:
            os.environ["COMFY_WORKFLOWS_DIR"] = self.old
        self.tmp.cleanup()

    def build(self):
        return build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1})

    def write(self, text: str):
        (Path(self.tmp.name) / "flux.json").write_text(text, encoding="utf-8")

    def test_an_unknown_placeholder_left_in_the_template_is_fatal(self):
        self.assertIn('"euler"', self.flux)
        self.write(self.flux.replace('"euler"', '"<sampler>"'))
        e = self.expect_error("config", self.build)
        self.assertIn("unresolved placeholder", str(e))

    def test_a_missing_placeholder_is_fatal(self):
        self.write(self.flux.replace("<Enter text prompt>", "fixed"))
        self.expect_error("config", self.build)

    def test_a_repeated_placeholder_is_fatal(self):
        self.write(self.flux.replace('"euler"', '"<Enter text prompt>"'))
        self.expect_error("config", self.build)

    def test_a_node_that_changed_class_is_fatal(self):
        self.write(self.flux.replace('"KSampler"', '"KSamplerAdvanced"'))
        self.expect_error("config", self.build)

    def test_a_missing_workflow_file_is_a_config_error(self):
        self.expect_error("config", self.build)

    def test_the_env_override_is_used(self):
        self.write(self.flux)
        self.assertEqual(self.build().graph["106"]["inputs"]["seed"], 1)


class LoraTest(ComfyTestCase):
    def test_rewires_every_consumer_and_keeps_the_node(self):
        g = {
            "1": {"class_type": "UNETLoader", "inputs": {}},
            "2": {"class_type": "LoraLoaderModelOnly", "inputs": {"model": ["1", 0]}},
            "3": {"class_type": "KSampler", "inputs": {"model": ["2", 0]}},
            "4": {"class_type": "CFGGuider", "inputs": {"model": ["2", 0]}},
        }
        set_optional_lora(g, "2", False)
        self.assertEqual(g["3"]["inputs"]["model"], ["1", 0])
        self.assertEqual(g["4"]["inputs"]["model"], ["1", 0])
        self.assertIn("2", g)

    def test_enabled_leaves_the_graph_alone_wrong_node_or_no_consumer_is_config(self):
        g = {"2": {"class_type": "LoraLoaderModelOnly", "inputs": {"model": ["1", 0]}}, "3": {"class_type": "X", "inputs": {}}}
        copy_ = copy.deepcopy(g)
        set_optional_lora(g, "2", True)
        self.assertEqual(g, copy_)
        self.expect_error("config", set_optional_lora, g, "3", False)
        self.expect_error("config", set_optional_lora, g, "2", False)
        self.expect_error("config", set_optional_lora, g, "2", "no")

    def test_ltx_use_lora_false_bypasses_only_node_184(self):
        graph = build_image_to_video({"prompt": "x", "duration_seconds": 1, "seed": 1, "image": "a.png", "use_lora": False}).graph
        refs = [v for n in graph.values() for v in n["inputs"].values() if isinstance(v, list)]
        self.assertGreaterEqual(sum(1 for v in refs if v and v[0] == "132"), 2)
        self.assertFalse(any(v and v[0] == "184" for v in refs))

    def test_every_image_workflow_bypass_removes_all_consumers(self):
        for task, extra, node in (
            ("TEXT_TO_IMAGE", {"model": "flux"}, "103"),
            ("TEXT_TO_IMAGE", {"model": "krea2"}, "3"),
            ("EDIT_ONE_IMAGE", {"images": ["a"]}, "16"),
            ("COMBINE_TWO_IMAGES", {"images": ["a", "b"]}, "126"),
            ("COMBINE_THREE_IMAGES", {"images": ["a", "b", "c"]}, "126"),
        ):
            graph = TASK_BUILDERS[task].build({"prompt": "x", "aspect_ratio": "1:1", "seed": 1, "use_lora": False, **extra}).graph
            self.assertIn(node, graph)
            self.assertFalse(any(isinstance(v, list) and v and v[0] == node for n in graph.values() for v in n["inputs"].values()), task)


class ClientTest(ComfyTestCase):
    def setUp(self):
        self.stub = start_stub_server()
        self.cfg = ComfyConfig(endpoint=self.stub.url, request_timeout_s=2)

    def tearDown(self):
        self.stub.close()

    def test_uploads_queues_reads_queue_and_history_downloads(self):
        name = upload_image(self.cfg, b"\x01\x02\x03", "face.png")
        self.assertEqual(name, "comfyui-app/face.png")
        self.assertEqual(self.stub.uploads[0], {"name": "face.png", "subfolder": "comfyui-app", "size": 3})
        built = build_edit_one_image({"prompt": "image 1", "aspect_ratio": "1:1", "seed": 1, "images": [name]})
        pid = queue_prompt(self.cfg, built.graph, "client-1")
        self.assertEqual(self.stub.jobs[0].graph["4"]["inputs"]["image"], "comfyui-app/face.png")
        self.assertEqual(get_queue(self.cfg), {"running": [], "pending": [pid]})
        self.assertIsNone(get_history(self.cfg, pid))
        self.assertEqual(get_queue(self.cfg)["running"], [pid])
        entry = get_history(self.cfg, pid)
        self.assertEqual(entry["status"]["status_str"], "success")
        data = download_output(self.cfg, OutputFile(f"img_{pid}_11.png", "out", "output"))
        self.assertEqual(data[1:4], b"PNG")

    def test_classifies_http_failures(self):
        for status, transient in ((500, True), (503, True), (408, True), (429, True), (404, False), (403, False)):
            self.stub.fail_next("queue", 1, status)
            e = self.expect_error("http", get_queue, self.cfg)
            self.assertEqual(e.status, status)
            self.assertEqual(e.transient, transient)
            self.assertEqual(e.retryable, transient)
            self.assertNotIn("stub failure", str(e))

    def test_a_dropped_connection_or_refused_port_is_unavailable(self):
        self.stub.fail_next("history", 1, "reset")
        e = self.expect_error("unavailable", get_history, self.cfg, "p-1")
        self.assertTrue(e.transient)
        self.expect_error("unavailable", get_queue, ComfyConfig(endpoint="http://127.0.0.1:1"))

    def test_a_broken_json_body_is_unavailable(self):
        self.stub.fail_next("queue", 1, "bad-json")
        self.expect_error("unavailable", get_queue, self.cfg)

    def test_a_request_timeout_is_unavailable(self):
        srv = socket.socket()
        srv.bind(("127.0.0.1", 0))
        srv.listen(5)  # accepts connections in the kernel but never answers
        try:
            cfg = ComfyConfig(endpoint=f"http://127.0.0.1:{srv.getsockname()[1]}", request_timeout_s=0.1)
            e = self.expect_error("unavailable", get_queue, cfg)
            self.assertTrue(e.transient)
        finally:
            srv.close()

    def test_a_redirect_is_not_followed(self):
        class Redirect(http.server.BaseHTTPRequestHandler):
            hits = 0

            def do_GET(self):  # noqa: N802
                if self.path.startswith("/other"):
                    Redirect.hits += 1
                    self.send_response(200)
                    self.send_header("Content-Length", "2")
                    self.end_headers()
                    self.wfile.write(b"{}")
                    return
                self.send_response(302)
                self.send_header("Location", "/other")
                self.send_header("Content-Length", "0")
                self.end_headers()

            def log_message(self, *a):
                pass

        srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Redirect)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            self.expect_error("unavailable", get_queue, ComfyConfig(endpoint=f"http://127.0.0.1:{srv.server_address[1]}"))
            self.assertEqual(Redirect.hits, 0)
        finally:
            srv.shutdown()
            srv.server_close()

    def test_prompt_400_node_errors_and_missing_id_are_rejected(self):
        n = [0]
        self.stub.close()

        def on_prompt(graph, index):
            n[0] += 1
            return {"reject": [400, "node_errors", "no-id"][n[0] - 1]}

        self.stub = start_stub_server(on_prompt=on_prompt)
        cfg = ComfyConfig(endpoint=self.stub.url)
        g = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1}).graph
        for _ in range(3):
            e = self.expect_error("rejected", queue_prompt, cfg, g, "c")
            self.assertFalse(e.transient)

    def test_a_cancel_event_raises_cancelled_before_the_request(self):
        ev = threading.Event()
        ev.set()
        with self.assertRaises(ComfyCancelled):
            get_queue(self.cfg, cancel_event=ev)
        self.assertEqual(self.stub.requests, [])

    def test_interrupts_a_running_job_and_deletes_a_pending_one(self):
        g = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1}).graph
        a = queue_prompt(self.cfg, g, "c")
        b = queue_prompt(self.cfg, g, "c")
        get_history(self.cfg, a)  # a -> running
        interrupt(self.cfg, a)
        delete_queued(self.cfg, [b])
        self.assertEqual([j.state for j in self.stub.jobs], ["interrupted", "deleted"])

    def test_refuses_endpoints_with_credentials_other_schemes_or_garbage(self):
        self.expect_error("config", get_queue, ComfyConfig(endpoint="http://user:pw@host:8188"))
        self.expect_error("config", get_queue, ComfyConfig(endpoint="ftp://host"))
        self.expect_error("config", get_queue, ComfyConfig(endpoint="not a url"))
        self.expect_error("config", get_queue, ComfyConfig(endpoint="http://host:8188?x=1"))
        self.expect_error("config", get_queue, ComfyConfig(endpoint=""))

    def test_trailing_slashes_in_the_endpoint_are_fine(self):
        self.assertEqual(get_queue(ComfyConfig(endpoint=self.stub.url + "//")), {"running": [], "pending": []})


class CapabilitiesTest(ComfyTestCase):
    @staticmethod
    def info(extra=None):
        base = {}
        graph = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1}).graph
        for n in graph.values():
            base[n["class_type"]] = {"input": {"required": {}}}
        base["UNETLoader"] = {"input": {"required": {"unet_name": [["flux-2-klein-9b.safetensors"]]}}}
        base["CLIPLoader"] = {"input": {"required": {"clip_name": ["COMBO", {"options": ["qwen_3_8b_fp8mixed.safetensors"]}]}}}
        base["VAELoader"] = {"input": {"required": {"vae_name": [["flux2-vae.safetensors"]]}}}
        base["LoraLoaderModelOnly"] = {"input": {"required": {"lora_name": [[]]}}}
        base.update(extra or {})
        return base

    def test_lists_missing_node_classes_and_model_files_from_the_workflow_itself(self):
        stub = start_stub_server(object_info=self.info())
        try:
            cfg = ComfyConfig(endpoint=stub.url)
            self.assertEqual(
                check_capabilities(cfg, "TEXT_TO_IMAGE", model="flux"),
                ["Missing model file klein_snofs_v1_4.safetensors (LoraLoaderModelOnly.lora_name)."],
            )
            self.assertEqual(check_capabilities(cfg, "TEXT_TO_IMAGE", model="flux", use_lora=False), [])
            ltx = check_capabilities(cfg, "LTX23_IMAGE_TO_VIDEO")
            self.assertIn("Missing node class UnetLoaderGGUF.", ltx)
            self.assertTrue(all("probe" not in p for p in ltx))
        finally:
            stub.close()

    def test_the_ltx_model_filename_is_checked_against_the_gguf_options(self):
        graph = build_image_to_video(
            {"prompt": "x", "duration_seconds": 1, "seed": 1, "image": "a.png", "model": "ltx-2.3-22b-dev-Q4_K_M.gguf"}
        ).graph
        every = {n["class_type"]: {"input": {"required": {}}} for n in graph.values()}
        every["UnetLoaderGGUF"] = {"input": {"required": {"unet_name": [["10Eros_v1-Q4_K_M.gguf"]]}}}
        self.assertEqual(
            capability_problems(graph, ["75"], every),
            ["Missing model file ltx-2.3-22b-dev-Q4_K_M.gguf (UnetLoaderGGUF.unet_name)."],
        )

    def test_an_unreachable_server_is_an_error_not_an_empty_list(self):
        self.expect_error("unavailable", check_capabilities, ComfyConfig(endpoint="http://127.0.0.1:1"), "MUSIC_GENERATION")

    def test_unknown_task_is_config(self):
        self.expect_error("config", check_capabilities, ComfyConfig(endpoint="http://127.0.0.1:1"), "NOPE")


FAST = dict(poll_s=0.005, retry_attempts=3, backoff_s=lambda n: 0.001)


def fast(**over) -> RunOptions:
    return RunOptions(**{**FAST, **over})


def t2i(**extra) -> ComfyJob:
    return ComfyJob(
        task="TEXT_TO_IMAGE",
        build={"model": "flux", "prompt": "A fox in snow.", "aspect_ratio": "1:1", "seed": 1},
        client_id="c1",
        **extra,
    )


class RunnerTest(ComfyTestCase):
    stub = None

    def start(self, **kw):
        if self.stub:
            self.stub.close()
        self.stub = start_stub_server(**kw)
        self.cfg = ComfyConfig(endpoint=self.stub.url, request_timeout_s=2)

    def setUp(self):
        self.start()

    def tearDown(self):
        self.stub.close()

    def test_runs_a_text_to_image_job_end_to_end(self):
        events = []
        hooks = RunHooks(
            on_prompt_id=lambda i: events.append(f"id:{i}"),
            on_status=lambda s: events.append(f"status:{s}"),
            on_attempt=lambda n, e=None: events.append(f"attempt:{n}"),
        )
        r = run_job(self.cfg, t2i(), hooks, fast())
        self.assertEqual(r.prompt_id, "p-1")
        self.assertEqual(len(r.files), 1)  # the temp preview is not an output
        f = r.files[0]
        self.assertEqual((f.mime, f.kind, f.filename), ("image/png", "image", "img_p-1_105.png"))
        self.assertEqual(r.attempts, 1)
        self.assertEqual(events[:2], ["attempt:1", "id:p-1"])
        self.assertIn("status:running", events)
        self.assertIsNone(r.background)

    def test_persists_the_prompt_id_before_waiting(self):
        reads = []

        def hook(_id):
            import time

            time.sleep(0.02)
            reads.append(self.stub.count("history") + self.stub.count("queue"))

        run_job(self.cfg, t2i(), RunHooks(on_prompt_id=hook), fast())
        self.assertEqual(reads, [0])

    def test_a_failing_on_prompt_id_hook_stops_the_run_before_waiting(self):
        def boom(_id):
            raise RuntimeError("db down")

        with self.assertRaisesRegex(RuntimeError, "db down"):
            run_job(self.cfg, t2i(), RunHooks(on_prompt_id=boom), fast())
        self.assertEqual(self.stub.count("history"), 0)

    def test_uploads_edit_images_in_role_order(self):
        names = []
        job = ComfyJob(
            task="COMBINE_THREE_IMAGES",
            build={"prompt": "image 1 image 2 image 3", "aspect_ratio": "1:1", "seed": 1},
            uploads=[Upload(make_png(2, 2), "a.png"), (make_png(2, 2), "b.png"), Upload(make_png(2, 2), "c.png")],
            client_id="c1",
        )
        run_job(self.cfg, job, RunHooks(on_uploaded=names.append), fast())
        self.assertEqual(names, [["comfyui-app/a.png", "comfyui-app/b.png", "comfyui-app/c.png"]])
        g = self.stub.jobs[0].graph
        self.assertEqual([g["76"]["inputs"]["image"], g["81"]["inputs"]["image"], g["136"]["inputs"]["image"]], names[0])

    def test_rejects_bad_input_before_any_request(self):
        self.expect_error("config", run_job, self.cfg, t2i(uploads=[Upload(make_png(1, 1), "x.png")]), RunHooks(), fast())
        edit = ComfyJob("EDIT_ONE_IMAGE", {"prompt": "image 1", "aspect_ratio": "1:1"}, "c")
        self.expect_error("config", run_job, self.cfg, edit, RunHooks(), fast())
        smuggled = ComfyJob("EDIT_ONE_IMAGE", {"prompt": "image 1", "aspect_ratio": "1:1", "images": ["x"]}, "c", uploads=[Upload(make_png(1, 1), "x.png")])
        self.expect_error("config", run_job, self.cfg, smuggled, RunHooks(), fast())
        self.expect_error("config", run_job, self.cfg, ComfyJob("TEXT_TO_IMAGE", t2i().build, ""), RunHooks(), fast())
        self.expect_error("config", run_job, self.cfg, ComfyJob("NOPE", {}, "c"), RunHooks(), fast())
        empty = ComfyJob("EDIT_ONE_IMAGE", {"prompt": "image 1", "aspect_ratio": "1:1"}, "c", uploads=[Upload(b"", "x.png")])
        self.expect_error("config", run_job, self.cfg, empty, RunHooks(), fast())
        self.expect_error("config", run_job, self.cfg, t2i(), RunHooks(), fast(retry_attempts=0))
        self.assertEqual(self.stub.requests, [])

    def test_resumes_from_a_known_prompt_id_without_uploading_or_queueing(self):
        first = run_job(self.cfg, t2i(), RunHooks(), fast())
        before = (self.stub.count("prompt"), self.stub.count("upload"))

        def not_called(_id):
            raise AssertionError("not called")

        again = run_job(self.cfg, t2i(known_prompt_id=first.prompt_id), RunHooks(on_prompt_id=not_called), fast())
        self.assertEqual(again.prompt_id, first.prompt_id)
        self.assertEqual(again.files[0].filename, first.files[0].filename)
        self.assertEqual((self.stub.count("prompt"), self.stub.count("upload")), before)

    def test_a_known_id_in_neither_queue_nor_history_is_missing_job(self):
        e = self.expect_error("missing-job", run_job, self.cfg, t2i(known_prompt_id="p-unknown"), RunHooks(), fast())
        self.assertEqual(e.prompt_id, "p-unknown")
        self.assertFalse(e.transient)
        self.assertTrue(e.retryable)
        self.assertEqual(self.stub.count("queue"), 2)  # checked twice
        self.assertEqual(self.stub.count("prompt"), 0)

    def test_a_job_the_server_forgets_while_running_is_missing_job_never_requeued(self):
        self.start(on_prompt=lambda g, i: {"outcome": "vanish"})
        self.expect_error("missing-job", run_job, self.cfg, t2i(), RunHooks(), fast())
        self.assertEqual(self.stub.count("prompt"), 1)

    def test_retries_a_failed_download_only(self):
        self.stub.fail_next("view", 2, 503)
        attempts = []
        r = run_job(self.cfg, t2i(), RunHooks(on_attempt=lambda n, e=None: e and attempts.append(n)), fast())
        self.assertEqual(len(r.files), 1)
        self.assertEqual(r.attempts, 3)
        self.assertEqual(attempts, [2, 3])
        self.assertEqual(self.stub.count("prompt"), 1)
        self.assertEqual(self.stub.count("view"), 3)

    def test_transient_retries_stop_at_the_limit_and_keep_the_prompt_id(self):
        self.stub.fail_next("history", 5, "reset")
        e = self.expect_error("unavailable", run_job, self.cfg, t2i(), RunHooks(), fast(retry_attempts=2))
        self.assertEqual(e.prompt_id, "p-1")
        self.assertEqual(self.stub.count("history"), 2)

    def test_attempts_1_means_no_retry_and_queueing_failures_retry_before_an_id_exists(self):
        self.stub.fail_next("prompt", 1, 502)
        self.expect_error("http", run_job, self.cfg, t2i(), RunHooks(), fast(retry_attempts=1))
        self.stub.fail_next("prompt", 1, 502)
        r = run_job(self.cfg, t2i(), RunHooks(), fast())
        self.assertEqual(r.attempts, 2)

    def test_final_errors_fail_at_once(self):
        self.start(on_prompt=lambda g, i: {"reject": "node_errors"})
        self.expect_error("rejected", run_job, self.cfg, t2i(), RunHooks(), fast())
        self.assertEqual(self.stub.count("prompt"), 1)

        self.start(on_prompt=lambda g, i: {"outcome": "error"})
        e = self.expect_error("execution", run_job, self.cfg, t2i(), RunHooks(), fast())
        self.assertFalse(e.transient)
        self.assertNotIn("secret", str(e))

        self.start(on_prompt=lambda g, i: {"outcome": "error-transient"})
        e = self.expect_error("execution", run_job, self.cfg, t2i(), RunHooks(), fast())
        self.assertTrue(e.transient)
        self.assertEqual(self.stub.count("prompt"), 1)  # never re-queued automatically

        self.start(on_prompt=lambda g, i: {"outputs": {"105": {"images": [{"filename": "x.mp3", "subfolder": "", "type": "output"}]}}})
        self.expect_error("no-output", run_job, self.cfg, t2i(), RunHooks(), fast())

        self.start(files={"img_p-1_105.png": b"\x01\x02\x03"})
        self.expect_error("invalid-output", run_job, self.cfg, t2i(), RunHooks(), fast())
        self.assertEqual(self.stub.count("view"), 1)

    def test_wait_limit_keeps_the_prompt_id(self):
        self.start(on_prompt=lambda g, i: {"polls": 100000})
        e = self.expect_error("wait-limit", run_job, self.cfg, t2i(), RunHooks(), fast(wait_limit_s=0.05))
        self.assertEqual(e.prompt_id, "p-1")
        self.assertTrue(e.transient)

    def test_video_and_music_selection_and_the_video_wait_limit(self):
        video = ComfyJob(
            "LTX23_IMAGE_TO_VIDEO",
            {"prompt": "She turns.", "duration_seconds": 3, "seed": 1},
            "c",
            uploads=[Upload(make_png(4, 4), "s.png")],
        )
        self.expect_error("config", run_job, self.cfg, video, RunHooks(), fast(wait_limit_s=100))
        v = run_job(self.cfg, video, RunHooks(), fast())
        self.assertEqual((v.files[0].mime, v.files[0].kind), ("video/mp4", "video"))
        self.assertEqual(self.stub.jobs[0].graph["191"]["inputs"]["image"], "comfyui-app/s.png")
        music = ComfyJob("MUSIC_GENERATION", {"style": "Instrumental, no vocals", "lyrics": "[Intro]", "seed": 1}, "c")
        m = run_job(self.cfg, music, RunHooks(), fast())
        self.assertEqual((m.files[0].mime, m.files[0].kind), ("audio/mpeg", "audio"))

    def test_polling_only_reports_progress_through_on_status(self):
        self.start(on_prompt=lambda g, i: {"polls": 4})
        statuses = []
        run_job(self.cfg, t2i(), RunHooks(on_status=statuses.append), fast())
        self.assertEqual(statuses, ["running"])  # the stub starts the job on the first history poll

    def test_cancel_event_stops_waiting_and_leaves_the_job_alone(self):
        self.start(on_prompt=lambda g, i: {"polls": 100000})
        ev = threading.Event()
        hooks = RunHooks(on_prompt_id=lambda _id: threading.Timer(0.03, ev.set).start())
        with self.assertRaises(ComfyCancelled):
            run_job(self.cfg, t2i(), hooks, fast(cancel_event=ev))
        self.assertNotEqual(self.stub.jobs[0].state, "interrupted")

    def test_cancel_job_deletes_pending_interrupts_running_reports_unknown(self):
        self.start(on_prompt=lambda g, i: {"polls": 100000})
        g = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1}).graph
        a = queue_prompt(self.cfg, g, "c")
        b = queue_prompt(self.cfg, g, "c")
        get_history(self.cfg, a)
        self.assertEqual(cancel_job(self.cfg, a), "interrupted")
        self.assertEqual(cancel_job(self.cfg, b), "deleted")
        self.assertEqual(cancel_job(self.cfg, "nope"), "not-found")
        self.expect_error("config", cancel_job, self.cfg, "")

    def test_greenscreen_clause_added_before_queueing_and_clearframe_runs_on_the_download(self):
        def pixel(x, y):
            return (200, 60, 60, 255) if 10 < x < 22 and 10 < y < 22 else (0, 100, 0, 255)

        green = make_png(32, 32, pixel)
        self.start(files={"img_p-1_105.png": green})
        r = run_job(self.cfg, t2i(background="greenscreen"), RunHooks(), fast())
        self.assertEqual(self.stub.jobs[0].graph["95"]["inputs"]["text"], f"A fox in snow. {GREENSCREEN_CLAUSE}")
        self.assertEqual(len(r.background), 1)
        t = r.background[0].transparent
        self.assertEqual((t.filename, t.mime), ("img_p-1_105-transparent.png", "image/png"))
        self.assertEqual(validate_output("image", t.bytes), "image/png")
        self.assertEqual(r.background[0].original.bytes, green)
        info = image_info(t.bytes)
        self.assertEqual((info["width"], info["height"]), (32, 32))
        # RGBA: the corner is keyed out, the centre stays opaque
        import zlib

        raw = zlib.decompress(b"".join(self._idat(t.bytes)))
        stride = 32 * 4 + 1
        self.assertEqual(raw[1 + 3], 0)
        centre = 16 * stride + 1 + 16 * 4
        self.assertEqual(raw[centre + 3], 255)

    @staticmethod
    def _idat(png: bytes):
        pos = 8
        while pos < len(png):
            length = int.from_bytes(png[pos:pos + 4], "big")
            if png[pos + 4:pos + 8] == b"IDAT":
                yield png[pos + 8:pos + 8 + length]
            pos += 12 + length

    def test_greenscreen_without_a_green_backdrop_fails_with_a_plain_problem(self):
        e = self.expect_error("invalid-output", run_job, self.cfg, t2i(background="greenscreen"), RunHooks(), fast())
        self.assertEqual(e.problems, ["No green screen detected"])

    def test_video_and_music_refuse_a_background_treatment(self):
        job = ComfyJob("MUSIC_GENERATION", {"style": "x", "lyrics": ""}, "c", background="greenscreen")
        self.expect_error("config", run_job, self.cfg, job, RunHooks(), fast())
        self.expect_error("config", run_job, self.cfg, t2i(background="sepia"), RunHooks(), fast())


class OutputValidationTest(unittest.TestCase):
    def test_accepts_real_signatures_and_refuses_empty_or_foreign_bytes(self):
        self.assertEqual(validate_output("image", make_png(3, 2)), "image/png")
        self.assertIsNone(validate_output("image", make_png(3, 2)[:10]))
        jpeg = bytes([0xFF, 0xD8, 0xFF, 0xC0, 0, 17, 8, 0, 4, 0, 6, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1])
        self.assertEqual(validate_output("image", jpeg), "image/jpeg")
        self.assertEqual(image_info(jpeg), {"mime": "image/jpeg", "width": 6, "height": 4})
        webp = bytearray(30)
        webp[0:4] = b"RIFF"
        webp[8:16] = b"WEBPVP8X"
        webp[24] = 9
        webp[27] = 4
        self.assertEqual(validate_output("image", bytes(webp)), "image/webp")
        self.assertEqual(image_info(bytes(webp))["width"], 10)
        self.assertEqual(validate_output("video", STUB_MP4), "video/mp4")
        self.assertEqual(validate_output("audio", STUB_MP3), "audio/mpeg")
        self.assertEqual(validate_output("audio", bytes([0xFF, 0xFB, 0x90])), "audio/mpeg")
        self.assertIsNone(validate_output("video", STUB_MP3))
        self.assertIsNone(validate_output("audio", b""))

    def test_select_outputs_filters_type_and_extension(self):
        graph = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1}).graph
        sel = build_text_to_image({"model": "flux", "prompt": "x", "aspect_ratio": "1:1", "seed": 1}).output_selector
        outputs = {
            "105": {"images": [{"filename": "a.png", "subfolder": "s", "type": "output"}, {"filename": "t.png", "type": "temp"}, {"filename": "b.mp3"}]},
            "1": {"images": [{"filename": "other.png", "type": "output"}]},
        }
        self.assertEqual(select_outputs(outputs, sel, graph), [OutputFile("a.png", "s", "output")])
        self.assertEqual(select_outputs(None, sel, graph), [])


# ---- checks --------------------------------------------------------------------------------------

CHECKS = fixture("checks.json")


def ctx_of(raw):
    if not raw:
        return None
    out = {}
    for k, v in raw.items():
        key = snake(k)
        out[key] = snake_keys(v) if key == "targets" else v
    return out


def brief(issues):
    return [{"path": i.path, "severity": i.severity, "code": i.code} for i in issues]


class SharedCheckFixturesTest(unittest.TestCase):
    def test_fixtures_cover_every_code(self):
        codes = {e["code"] for c in CHECKS["cases"] for e in c["expect"]}
        for code in (
            "empty", "too-long", "placeholder", "roles-missing", "roles-extra", "video-input-ref", "instrumental-style",
            "arrangement-line", "song-tags", "song-lines", "song-vocal", "count", "markdown", "filler", "out-of-task", "avoid-term",
        ):
            self.assertIn(code, codes)

    def test_every_case_gives_the_exact_expected_issues(self):
        for c in CHECKS["cases"]:
            with self.subTest(c["name"]):
                ctx = ctx_of(c.get("ctx"))
                if c.get("submitted"):
                    r = validate_submitted_prompt(c["kind"], c["fields"], ctx)
                    self.assertEqual(r.ok, not r.errors)
                    actual = [*r.errors, *r.warnings]
                else:
                    actual = check_prompt_fields(c["kind"], c["fields"], ctx)
                self.assertEqual(brief(actual), c["expect"])


class CheckConfigErrorsTest(ComfyTestCase):
    def test_rejects_an_invalid_kind_wrong_field_types_and_a_bad_context(self):
        self.expect_error("config", check_prompt_fields, "poster", {"prompt": "x"})
        self.expect_error("config", check_prompt_fields, "image", {"prompt": 5})
        self.expect_error("config", check_prompt_fields, "song", {"style": "female vocals", "lyrics": ["[Verse]"]})
        self.expect_error("config", check_prompt_fields, "image", {"prompt": "x"}, {"avoid_terms": [1]})
        self.expect_error("config", check_prompt_fields, "image", {"prompt": "x"}, {"targets": {"prompt": 0}})
        self.expect_error("config", check_prompt_fields, "image", {"prompt": "x"}, {"targets": {"lyricLines": 3}})
        self.expect_error("config", check_prompt_fields, "image", {"prompt": "x"}, {"background": "sepia"})
        self.expect_error("config", validate_submitted_prompt, "video", None)

    def test_needs_roles_for_kind_edit(self):
        self.expect_error("config", check_prompt_fields, "edit", {"prompt": "Change image 1."})
        self.expect_error("config", check_prompt_fields, "edit", {"prompt": "Change image 1."}, {"roles": []})
        self.expect_error("config", check_prompt_fields, "edit", {"prompt": "Change image 1."}, {"roles": ["image 4"]})

    def test_has_default_targets_for_every_kind(self):
        self.assertEqual(DEFAULT_TARGETS["image"]["prompt"], 100)
        self.assertEqual(DEFAULT_TARGETS["edit"]["prompt"], 120)
        self.assertEqual(DEFAULT_TARGETS["video"]["prompt"], 120)
        self.assertEqual(DEFAULT_TARGETS["instrumental"], {"style": 50, "sections": 5})
        self.assertEqual(DEFAULT_TARGETS["song"]["style"], 50)
        self.assertNotIn("lyric_lines", DEFAULT_TARGETS["song"])


class CheckBehaviourTest(unittest.TestCase):
    def test_never_modifies_the_fields_or_the_context(self):
        fields = {"prompt": "  Image prompt: a (red lantern)++ in <mist>  \n\n"}
        ctx = {"avoid_terms": ["lantern"], "roles": ["image 1"]}
        f, x = copy.deepcopy(fields), copy.deepcopy(ctx)
        check_prompt_fields("image", fields, ctx)
        validate_submitted_prompt("image", fields, ctx)
        self.assertEqual(fields, f)
        self.assertEqual(ctx, x)

    def test_messages_never_contain_avoid_terms_or_field_text(self):
        secret = "Zorblax Quimby"
        issues = check_prompt_fields("image", {"prompt": f"# Masterpiece {secret} <{secret}> image 4"}, {"avoid_terms": [secret, "Quimby"], "targets": {"prompt": 50}})
        self.assertTrue(any(i.code == "avoid-term" for i in issues))
        for i in issues:
            for word in ("Zorblax", "Quimby", "Masterpiece"):
                self.assertNotIn(word, i.message)
        self.assertEqual(next(i for i in issues if i.code == "avoid-term").message, "avoidTerms[0] appears in prompt")

    def test_issues_are_deterministic(self):
        f = {"prompt": "# Masterpiece <x> image 3"}
        self.assertEqual(check_prompt_fields("image", f, {"targets": {"prompt": 40}}), check_prompt_fields("image", f, {"targets": {"prompt": 40}}))

    def test_avoid_term_boundaries_are_unicode_aware(self):
        def hit(text, term):
            issues = check_prompt_fields("image", {"prompt": text}, {"avoid_terms": [term]})
            return any(i.code == "avoid-term" for i in issues)

        self.assertTrue(hit("a Café scene", "café"))
        self.assertFalse(hit("cafés everywhere", "café"))
        self.assertTrue(hit("the (red) door", "(red)"))


class ManualPromptsTest(unittest.TestCase):
    short = {"prompt": "A red lantern over a paper door at dusk."}

    def test_ok_with_a_warning_only_for_a_count_deviation(self):
        r = validate_submitted_prompt("image", self.short)
        self.assertTrue(r.ok)
        self.assertEqual(r.errors, [])
        self.assertEqual([w.code for w in r.warnings], ["count"])

    def test_not_ok_with_a_hard_error_and_errors_listed_apart(self):
        r = validate_submitted_prompt("video", {"prompt": "The image comes alive, best quality."})
        self.assertFalse(r.ok)
        self.assertEqual([e.code for e in r.errors], ["video-input-ref"])
        self.assertEqual([w.code for w in r.warnings], ["count", "filler"])

    def test_the_caller_can_turn_manual_off(self):
        self.assertFalse(validate_submitted_prompt("image", self.short, {"manual": False}).ok)


if __name__ == "__main__":
    unittest.main()
