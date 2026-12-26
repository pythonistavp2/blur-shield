# -*- coding: utf-8 -*-
"""Генерирует updates.json — манифест автообновления Firefox для self-hosted XPI."""
import argparse
import json
import os


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", required=True)
    ap.add_argument("--xpi-url", required=True)
    ap.add_argument("--addon-id", default="blur-shield@pythonistavp2")
    ap.add_argument("--min-version", default="142.0")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    data = {
        "addons": {
            args.addon_id: {
                "updates": [
                    {
                        "version": args.version,
                        "update_link": args.xpi_url,
                        "applications": {
                            "gecko": {
                                "strict_min_version": args.min_version
                            }
                        }
                    }
                ]
            }
        }
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("updates manifest:", args.out)


if __name__ == "__main__":
    main()
