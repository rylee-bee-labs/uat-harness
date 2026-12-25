import subprocess
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
from pathlib import Path
from unittest.mock import patch

import uat


class WrapperTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(dir=".")
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name)

    def run_timeout(self, error):
        log = StringIO()
        with patch.object(subprocess, "run", side_effect=error), redirect_stderr(log):
            self.assertEqual(uat.run_one("sample", self.out), 1)
        return log.getvalue()

    def test_urls_with_one_slug_keep_their_own_folders(self):
        with patch.object(uat, "run_one", return_value=0) as run_one:
            uat.main(["http://h/a?b", "http://h/a/b", "http://h/a-b", "--out", "OUT"])
        self.assertEqual(len({call.args[1] for call in run_one.call_args_list}), 3)

    def test_out_without_a_url_is_not_a_quiet_success(self):
        log = StringIO()
        with redirect_stderr(log):
            self.assertEqual(uat.main(["--out", "OUT"]), 1)
        self.assertIn("no URL", log.getvalue())

    def test_timeout_scrubs_before_taking_tail(self):
        marker = "private" * 300
        with patch.dict("os.environ", UAT_TOKEN=marker):
            log = self.run_timeout(subprocess.TimeoutExpired(
                "driver", 1, stderr=("old" + "." * 2100 + "Login: staff " + marker + "last step").encode()))
        self.assertTrue("private" not in log and "old" not in log)
        self.assertIn("Login: staff [REDACTED]last step", log)
        self.assertEqual(log.index("last step") + len("last step"), 2000)
        self.assertLess(log.index("last step"), log.index("did not finish"))
        for hint in ("2-3 minutes", "UAT_MAX_ELEMENTS", "UAT_TIMEOUT"):
            self.assertIn(hint, log)

    def test_partial_cleanup_reports_remaining_files(self):
        stage = self.out / ".staging"
        stage.mkdir()
        for name in ("one", "two"):
            (stage / name).touch()

        def fail(path, **kwargs):
            (path / "one").unlink()
            raise PermissionError("denied")

        with patch.object(uat.shutil, "rmtree", side_effect=fail):
            log = self.run_timeout(subprocess.TimeoutExpired("driver", 1))
        self.assertIn("1 staged file(s) remain", log)
        self.assertIn("denied", log)
        self.assertNotIn("withheld", log)

    def test_reports_existing_files_and_keeps_labels(self):
        import json
        (self.out / "report.md").touch()
        (self.out / "desktop.png").touch()
        payload = {
            "ok": True, "counts": {}, "coverage": {}, "readOnly": {},
            "findings": [{"level": "note", "where": 'button "Login: staff"', "what": "no change"}],
        }
        for findings, check in (
            (payload["findings"], lambda out: self.assertIn('button "Login: staff"', out)),
            ([], lambda out: self.assertIn("see the trace/video before calling this page done", out)),
        ):
            payload["findings"] = findings
            proc = subprocess.CompletedProcess([], 0, stdout=json.dumps(payload), stderr="")
            out = StringIO()
            with patch.object(subprocess, "run", return_value=proc), redirect_stdout(out):
                self.assertEqual(uat.run_one("sample", self.out), 0)
            text = out.getvalue()
            self.assertIn("report.md", text)
            self.assertIn("desktop.png", text)
            self.assertNotIn("findings.json", text)
            self.assertNotIn("mobile.png", text)
            self.assertNotIn("trace-desktop.zip", text)
            check(text)
