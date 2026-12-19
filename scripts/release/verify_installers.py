"""Validate manual downloads before publishing a draft. No installers are run."""
import json
import os
from pathlib import Path
import sys
from zipfile import ZipFile

TAURI = Path(__file__).resolve().parents[2] / "src-tauri"


def verify(directory):
    config = json.loads((TAURI / "tauri.conf.json").read_text(encoding="utf-8"))
    version = config["version"]
    if version != os.getenv("VERSION", version):
        raise ValueError("Installer version differs from Tauri configuration")

    def require(pattern, count=1):
        matches = sorted(directory.glob(pattern))
        if len(matches) != count or any(not p.is_file() or p.stat().st_size == 0 for p in matches):
            raise ValueError(f"Expected {count} nonempty files matching {pattern}, got {matches}")
        return matches[0]

    require(f"*_{version}_x64-setup.exe")
    require(f"*_{version}_arm64-setup.exe")
    require(f"*_{version}_x64*.msi")
    portable = require(f"*_{version}_x64-portable.zip")
    if os.getenv("RELEASE_MACOS") == "true":
        require("*.dmg", 3)
    if os.getenv("RELEASE_LINUX") == "true":
        for ext in ("AppImage", "rpm", "deb"):
            require(f"*.{ext}", 2)
        for arch in ("x86_64", "aarch64"):
            require(f"cockpit-cli_{version}_linux_{arch}.tar.gz")

    with ZipFile(portable) as archive:
        entries = archive.namelist()
        if len({n.casefold() for n in entries}) != len(entries) or archive.testzip():
            raise ValueError("Corrupt or duplicate ZIP entries")
        root = portable.stem + "/"
        app_names = ("cockpit_tools.exe", "cockpit-tools.exe", "Cockpit.Tools.exe", "Cockpit Tools.exe")
        if not any(root + name in entries and archive.getinfo(root + name).file_size for name in app_names):
            raise ValueError("Missing desktop executable")
        if not archive.getinfo(root + "cockpit-cli-bundled.exe").file_size:
            raise ValueError("Empty bundled CLI")
        resources = config["bundle"]["resources"]
        for source, destination in resources.items():
            if archive.read(root + destination) != (TAURI / source).read_bytes():
                raise ValueError(f"Incorrect resource {destination}")
        print(f"Verified {len(resources)} portable resources for {version}")


if __name__ == "__main__":
    verify(Path(sys.argv[1]))
