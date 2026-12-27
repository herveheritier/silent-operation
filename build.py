#!/usr/bin/env python3
"""Construit le site prêt à publier dans dist/ (aucune dépendance externe).

Usage : python3 build.py
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"

# Fichiers et dossiers qui composent le jeu.
FILES = ["index.html", "style.css"]
DIRS = ["js"]


def main() -> int:
    missing = [f for f in FILES if not (ROOT / f).is_file()]
    missing += [d for d in DIRS if not (ROOT / d).is_dir()]
    if missing:
        print("Fichiers manquants : " + ", ".join(missing), file=sys.stderr)
        return 1

    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir()

    for name in FILES:
        shutil.copy2(ROOT / name, DIST / name)
    for name in DIRS:
        shutil.copytree(ROOT / name, DIST / name)

    # GitHub Pages : empêche le traitement Jekyll si le dossier est publié tel quel.
    (DIST / ".nojekyll").write_text("", encoding="utf-8")

    total = sum(p.stat().st_size for p in DIST.rglob("*") if p.is_file())
    count = sum(1 for p in DIST.rglob("*") if p.is_file())
    print(f"Build OK : {count} fichiers, {total / 1024:.1f} Ko dans {DIST.relative_to(ROOT)}/")
    return 0


if __name__ == "__main__":
    sys.exit(main())
