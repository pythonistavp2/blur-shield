# -*- coding: utf-8 -*-
"""Собирает AMO-ready ZIP расширения Blur Shield (manifest.json в корне архива)."""
import json
import os
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")

FILES = [
    "manifest.json",
    "background.js",
    "options/options.html",
    "options/options.css",
    "options/options.js",
    "icons/icon-16.png",
    "icons/icon-32.png",
    "icons/icon-48.png",
    "icons/icon-96.png",
    "icons/icon-128.png",
]


def manifest_version():
    with open(os.path.join(ROOT, "manifest.json"), encoding="utf-8") as f:
        return json.load(f)["version"]


def main():
    os.makedirs(DIST, exist_ok=True)
    version = manifest_version()
    out = os.path.join(DIST, f"blur-shield-{version}.zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for rel in FILES:
            src = os.path.join(ROOT, rel)
            if not os.path.exists(src):
                raise SystemExit("missing file: " + rel)
            z.write(src, rel)
    print("built:", out, os.path.getsize(out), "bytes")
    with zipfile.ZipFile(out) as z:
        for info in z.infolist():
            print(" ", info.filename, info.file_size)


if __name__ == "__main__":
    main()
