"""Skill-internal: the example runners still produce the same ComfyUI graphs (design phase 5, golden JSON).

The goldens in tests/golden/ were captured from the pre-6.0 runners (their own graph code) with a
fixed seed and datetime and the network stubbed. The refactored runners (built on
templates/app-py) must produce byte-identical graphs for the bundled JOB(S) and variants.

    python3 -m unittest discover -s tests -v        (from the comfyui skill folder)
"""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import golden_harness as harness  # noqa: E402


class RunnerGoldenTest(unittest.TestCase):
    def test_each_runner_matches_its_golden_graphs(self):
        for runner in harness.RUNNERS:
            with self.subTest(runner):
                golden = json.loads((harness.GOLDEN / f"{runner}.json").read_text(encoding="utf-8"))
                actual = harness.capture(runner)
                self.assertEqual(list(actual), list(golden), "variants")
                for variant, graphs in golden.items():
                    self.assertEqual(len(actual[variant]), len(graphs), variant)
                    for new, old in zip(actual[variant], graphs):
                        self.assertEqual(new, old, f"{runner}/{variant}")
                        self.assertEqual(json.dumps(new), json.dumps(old), f"{runner}/{variant} (key order)")

    def test_goldens_contain_the_fixed_seed_and_time(self):
        for runner in harness.RUNNERS:
            text = (harness.GOLDEN / f"{runner}.json").read_text(encoding="utf-8")
            self.assertIn(str(harness.FIXED_SEED), text, runner)

    def test_old_public_helper_names_still_work(self):
        import importlib.util

        skill = harness.SKILL
        for name, file in (("api", "comfyui_api.example.py"), ("cf", "clearframe.example.py")):
            spec = importlib.util.spec_from_file_location(f"golden_{name}", skill / file)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            globals()[name] = mod
        for fn in ("upload_image", "queue_prompt", "wait_for_outputs", "download_outputs", "set_optional_lora_enabled", "multipart_body"):
            self.assertTrue(callable(getattr(api, fn)), fn)  # noqa: F821
        for fn in ("validate_remove_background", "remove_backgrounds", "remove_green_screen", "remove_green_screen_file"):
            self.assertTrue(callable(getattr(cf, fn)), fn)  # noqa: F821
        self.assertTrue(issubclass(cf.NoGreenScreenDetectedError, ValueError))  # noqa: F821
        self.assertTrue(cf.validate_remove_background(True))  # noqa: F821
        with self.assertRaises(TypeError):
            cf.validate_remove_background("yes")  # noqa: F821


if __name__ == "__main__":
    unittest.main()
