"""Read-only check for the public AI Account Manager download page (Python 3.10+)."""

import argparse
import json
import re
import sys
import time
from html.parser import HTMLParser
from http.client import HTTPException, IncompleteRead
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urldefrag, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


SITE = "https://ai-account-manager.malehaamshf.workers.dev/"
REPO = "solivansprvill-droid/ai-account-manager"
RELEASES = f"https://github.com/{REPO}/releases"
LATEST = f"https://api.github.com/repos/{REPO}/releases/latest"
MAX_BYTES = 4 * 1024 * 1024
ATTEMPTS = 3


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read(path, url, timeout):
    if path:
        return path.read_text(encoding="utf-8-sig")
    req = Request(url, headers={"User-Agent": "AI-Account-Manager-site-check/1.0"})
    opener = build_opener(NoRedirect)
    for attempt in range(1, ATTEMPTS + 1):
        try:
            with opener.open(req, timeout=timeout) as response:
                if response.status != 200:
                    raise ValueError(f"unexpected status {response.status} for {url}")
                data = response.read(MAX_BYTES + 1)
                if len(data) > MAX_BYTES:
                    raise ValueError(f"response larger than 4 MiB: {url}")
                # HTTPResponse.read(limit) may return short data without raising.
                expected = response.headers.get("Content-Length")
                if expected and len(data) < int(expected):
                    raise IncompleteRead(data, int(expected) - len(data))
                return data.decode("utf-8-sig")
        except (OSError, HTTPException) as err:
            if isinstance(err, HTTPError):
                err.close()
                if err.code not in (408, 429) and not 500 <= err.code < 600:
                    raise OSError(f"{url}: {err}") from err
            if attempt == ATTEMPTS:
                raise OSError(f"{url}: {err} after {attempt} attempts") from err
            time.sleep(attempt)


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.base = None
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        href = dict(attrs).get("href")
        if href and tag == "base" and self.base is None:
            self.base = urljoin(SITE, href)
        if href and tag == "a":
            self.hrefs.append(href.strip())


def check(html, release, require_msi=False):
    tag = release["tag_name"]
    if not re.fullmatch(r"v\d+\.\d+\.\d+", tag) or release.get("draft") or release.get("prerelease"):
        raise ValueError("expected a public stable vX.Y.Z release")
    if release["html_url"] != f"{RELEASES}/tag/{tag}":
        raise ValueError("unexpected repository or release URL")
    assets = {item["browser_download_url"] for item in release["assets"] if item["state"] == "uploaded"}
    parser = Links()
    parser.feed(html)
    parser.close()
    urls = {urldefrag(urljoin(parser.base or SITE, a)).url for a in parser.hrefs}
    results = []
    for suffix in ("x64-setup.exe", "x64-portable.zip", "arm64-setup.exe", "x64_zh-CN.msi"):
        name = f"AI.Account.Manager_{tag[1:]}_{suffix}"
        url = f"{RELEASES}/download/{tag}/{name}"
        optional = suffix.endswith(".msi") and not require_msi
        if url not in urls:
            results.append(("OPTIONAL" if optional else "MISSING", url))
        elif url not in assets:
            results.append(("UNPUBLISHED", url))
        else:
            results.append(("MATCH", url))
    for url in sorted(urls):
        path = urlsplit(url).path.lower()
        if "/releases/download/" in path and path.endswith((".exe", ".zip", ".msi")) and url not in assets:
            results.append(("UNEXPECTED", url))
    return tag, results


def main():
    parser = argparse.ArgumentParser(
        description="Compare static homepage links with GitHub's latest stable release. "
                    "Does not run page JavaScript, follow redirects or download installers.",
        epilog="Exit 0: matched; 1: mismatch; 2: input/network error. "
               "Pass both file options to work completely offline.")
    parser.add_argument("--html", type=Path, help="saved homepage HTML instead of the live site")
    parser.add_argument("--release-json", type=Path, help="saved GitHub release API response instead of /latest")
    parser.add_argument("--require-msi", action="store_true", help="also require the optional x64 MSI link")
    parser.add_argument("--timeout", type=int, default=15,
                        help="timeout per attempt in seconds (default: 15; up to 3 attempts per URL)")
    args = parser.parse_args()
    if args.timeout <= 0:
        parser.error("--timeout must be positive")
    try:
        html = read(args.html, SITE, args.timeout)
        release = json.loads(read(args.release_json, LATEST, args.timeout))
        tag, rows = check(html, release, args.require_msi)
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as err:
        print(f"ERROR: {err}", file=sys.stderr)
        return 2
    print(f"Release: {tag} | homepage: {args.html or SITE} | metadata: {args.release_json or LATEST}")
    for status, url in rows:
        print(f"{status}: {url}")
    return int(any(status not in ("MATCH", "OPTIONAL") for status, _ in rows))


if __name__ == "__main__":
    sys.exit(main())
