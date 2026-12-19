"""Offline regression checks. Run: python -m unittest discover -s <script directory>"""

import io
import json
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.client import IncompleteRead
from unittest.mock import MagicMock, patch
from urllib.error import HTTPError

import check_site as site


def fixture():
    assets = [
        {"state": "uploaded", "browser_download_url":
         f"{site.RELEASES}/download/v1.6.3/AI.Account.Manager_1.6.3_{suffix}"}
        for suffix in ["x64-setup.exe", "x64-portable.zip", "arm64-setup.exe", "x64_zh-CN.msi"]
    ]
    release = {"tag_name": "v1.6.3", "html_url": site.RELEASES + "/tag/v1.6.3", "assets": assets}
    links = [f'<a href="{asset["browser_download_url"]}">download</a>' for asset in assets]
    return release, links


def response(data, size=None):
    obj = MagicMock()
    obj.__enter__.return_value = obj
    obj.status = 200
    obj.headers = {"Content-Length": str(size if size is not None else len(data))}
    obj.read.return_value = data
    return obj


class LinkTests(unittest.TestCase):
    def setUp(self):
        self.release, self.links = fixture()

    def test_all_required(self):
        _, rows = site.check("".join(self.links), self.release, True)
        self.assertEqual([r[0] for r in rows], ["MATCH"] * 4)

    def test_optional_msi(self):
        html = "".join(self.links[:-1])
        self.assertEqual(site.check(html, self.release)[1][-1][0], "OPTIONAL")
        self.assertEqual(site.check(html, self.release, True)[1][-1][0], "MISSING")

    def test_stale_link(self):
        html = "".join(self.links).replace("1.6.3", "1.6.2")
        _, rows = site.check(html, self.release, True)
        self.assertEqual([r[0] for r in rows], ["MISSING"] * 4 + ["UNEXPECTED"] * 4)

    def test_unpublished(self):
        self.release["assets"][0]["state"] = "starter"
        self.assertEqual(site.check("".join(self.links), self.release)[1][0][0], "UNPUBLISHED")

    def test_nonmatching_repo(self):
        self.release["html_url"] = "https://github.com/another/repo/releases/tag/v1.6.3"
        with self.assertRaises(ValueError):
            site.check("", self.release)

    def test_offline_exit_codes(self):
        with patch("sys.argv", ["check_site.py", "--html", "page", "--release-json", "meta"]), \
                patch.object(site, "build_opener") as new, redirect_stdout(io.StringIO()):
            for html, expected in [("".join(self.links), 0), ("", 1)]:
                with patch.object(site.Path, "read_text", side_effect=[html, json.dumps(self.release)]):
                    self.assertEqual(site.main(), expected)
            new.assert_not_called()


class RetryTests(unittest.TestCase):
    def setUp(self):
        fake = patch.object(site, "build_opener")
        self.open = fake.start().return_value.open
        self.addCleanup(fake.stop)
        sleep = patch.object(site.time, "sleep")
        self.sleep = sleep.start()
        self.addCleanup(sleep.stop)

    def test_incomplete_read_and_silent_truncation(self):
        broken = response(b"")
        broken.read.side_effect = IncompleteRead(b"bad", 20)
        self.open.side_effect = [broken, response(b"short", 100), response(b"ok")]
        self.assertEqual(site.read(None, site.SITE, 1), "ok")
        self.assertEqual(self.open.call_count, 3)
        self.assertEqual(self.sleep.call_count, 2)

    def test_transient_errors_recover(self):
        self.open.side_effect = [HTTPError(site.SITE, 503, "unavailable", {}, None),
                                 TimeoutError(), response(b"ok")]
        self.assertEqual(site.read(None, site.SITE, 1), "ok")
        self.assertEqual(self.open.call_count, 3)

    def test_permanent_error_not_retried(self):
        self.open.side_effect = HTTPError(site.SITE, 404, "not found", {}, None)
        with self.assertRaises(OSError):
            site.read(None, site.SITE, 1)
        self.assertEqual(self.open.call_count, 1)
        self.sleep.assert_not_called()

    def test_failed_request_returns_2(self):
        self.open.side_effect = IncompleteRead(b"partial", 45)
        with patch("sys.argv", ["check_site.py"]), redirect_stderr(io.StringIO()) as stderr:
            self.assertEqual(site.main(), 2)
        self.assertIn("after 3 attempts", stderr.getvalue())
        self.assertEqual(self.open.call_count, 3)


if __name__ == "__main__":
    unittest.main()
