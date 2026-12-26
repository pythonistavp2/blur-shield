# -*- coding: utf-8 -*-
"""Копирует чистый набор файлов расширения в отдельную папку (для web-ext sign)."""
import argparse
import json
import os
import shutil

from build_zip import FILES, ROOT

DEFAULT_UPDATE_URL = "https://github.com/pythonistavp2/blur-shield/releases/latest/download/updates.json"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True, help="куда сложить чистую копию расширения")
    ap.add_argument("--selfhosted", action="store_true", help="добавить update_url для GitHub-канала")
    ap.add_argument("--update-url", default=DEFAULT_UPDATE_URL)
    args = ap.parse_args()

    out = os.path.abspath(args.out)
    if os.path.exists(out):
        shutil.rmtree(out)

    for rel in FILES:
        src = os.path.join(ROOT, rel)
        if not os.path.exists(src):
            raise SystemExit("missing file: " + rel)
        dst = os.path.join(out, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(src, dst)

    if args.selfhosted:
        mp = os.path.join(out, "manifest.json")
        with open(mp, encoding="utf-8") as f:
            manifest = json.load(f)
        manifest.setdefault("browser_specific_settings", {}).setdefault("gecko", {})["update_url"] = args.update_url
        with open(mp, "w", encoding="utf-8") as f:
            json.dump(manifest, f, ensure_ascii=False, indent=2)
            f.write("\n")

    print("staged:", out, "selfhosted=", bool(args.selfhosted))


if __name__ == "__main__":
    main()
