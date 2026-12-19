"""Create an offline Sandbox kit for this build, separate from public assets."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil

HERE = Path(__file__).resolve().parent
TAURI = HERE.parents[1] / "src-tauri"


def digest(file):
    value = sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def build(packages, output):
    config = json.loads((TAURI / "tauri.conf.json").read_text(encoding="utf8"))
    version = config["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Need a stable version")
    sums = (packages / "SHA256SUMS.txt").read_text(encoding="utf-8-sig").splitlines()
    items = {}
    for kind, suffix in {"Exe": "x64-setup.exe", "Msi": "x64*.msi", "Portable": "x64-portable.zip",
                         "Arm64": "arm64-setup.exe"}.items():
        files = list(packages.glob(f"*_{version}_{suffix}"))
        if len(files) != 1 or not files[0].is_file() or files[0].stat().st_size == 0:
            raise ValueError(f"Expected one non-empty {kind} package")
        file = files[0]
        value = digest(file)
        if sums.count(f"{value}  {file.name}") != 1:
            raise ValueError(f"Unexpected checksum for {file.name}")
        items[kind] = {"name": file.name, "sha256": value}
    resources = {dest: digest(TAURI / src) for src, dest in config["bundle"]["resources"].items()}
    manifest = {"version": version, "product": config["productName"], "assets": items, "resources": resources}
    output.mkdir(parents=True, exist_ok=False)
    for name in ("Guest.ps1", "Prepare.ps1", "README.md"):
        shutil.copyfile(HERE / "windows-smoke" / name, output / name)
    (output / "release.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="ascii")
    print(f"Prepared (not executed): {version}, {len(items)} packages, {len(resources)} resources.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packages", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.packages, args.output)
