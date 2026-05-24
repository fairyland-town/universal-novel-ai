"""Package project into deploy.zip for Windows server deployment."""

import zipfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent
OUTPUT = PROJECT_ROOT / "deploy.zip"

INCLUDE_DIRS = [
    "backend",
    "engine",
    "shared",
    "style_system",
    "deploy",
    "server_data",
]

INCLUDE_FILES = [
    "requirements.txt",
    ".env",
    "start.bat",
]

EXCLUDE_DIRS = {
    "venv",
    ".venv",
    "__pycache__",
    ".git",
    ".vscode",
    "node_modules",
    "dist",
}

EXCLUDE_SUFFIXES = {".pyc"}


def should_exclude(rel: Path) -> bool:
    parts = rel.parts
    for p in parts:
        if p in EXCLUDE_DIRS:
            return True
        if any(p.endswith(s) for s in EXCLUDE_SUFFIXES):
            return True
    return False


def main():
    count = 0
    with zipfile.ZipFile(OUTPUT, "w", zipfile.ZIP_DEFLATED) as zf:
        # Pack directories
        for d in INCLUDE_DIRS:
            dirpath = PROJECT_ROOT / d
            if not dirpath.is_dir():
                print(f"[SKIP] {d}/ not found")
                continue
            for f in dirpath.rglob("*"):
                if not f.is_file():
                    continue
                rel = f.relative_to(PROJECT_ROOT)
                if should_exclude(rel):
                    continue
                zf.write(f, rel)
                count += 1
                print(f"  + {rel}")

        # Pack individual files
        for f in INCLUDE_FILES:
            fp = PROJECT_ROOT / f
            if not fp.is_file():
                print(f"[SKIP] {f} not found")
                continue
            zf.write(fp, f)
            count += 1
            print(f"  + {f}")

    size_kb = OUTPUT.stat().st_size / 1024
    print(f"\n[DONE] {OUTPUT}")
    print(f"       {count} files, {size_kb:.1f} KB")


if __name__ == "__main__":
    main()
