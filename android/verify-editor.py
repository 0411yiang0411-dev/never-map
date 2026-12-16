"""Fail closed before publication if the signed APK has an incomplete or mixed editor."""
import json
import re
import sys
from pathlib import Path
from zipfile import ZipFile
from zlib import compress

DIST = Path(__file__).resolve().parent.parent / "dist"
PREFIX = "assets/editor/"


def files():
    manifest = json.loads((DIST / ".vite/manifest.json").read_text(encoding="utf8"))
    entries = [item for item in manifest.values() if item.get("isEntry")]
    if not entries:
        raise ValueError("Missing Vite entry")
    source = (DIST / "index.html").read_text(encoding="utf8")
    paths = {"index.html", "THIRD-PARTY-NOTICES.txt"}
    for entry in entries:
        if "/" + entry["file"] not in source:
            raise ValueError("Mismatch between index.html and current build")
    for item in manifest.values():
        for path in [item["file"], *item.get("css", []), *item.get("assets", [])]:
            if not re.fullmatch(r"assets/[A-Za-z0-9_.-]+\.(js|css|woff2)", path):
                raise ValueError(f"Unhandled resource {path}")
            paths.add(path)
    fonts = {f.relative_to(DIST).as_posix() for f in (DIST / "fonts").rglob("*.woff2")}
    if not fonts or not any(path.endswith(".css") for path in paths):
        raise ValueError("Missing fonts or CSS")
    return paths | fonts


def verify(apk=None):
    paths = files()
    if apk:
        with ZipFile(apk) as archive:
            actual = {p[len(PREFIX):] for p in archive.namelist() if p.startswith(PREFIX)}
            if actual != paths:
                raise ValueError(f"Mismatched editor assets {actual ^ paths}")
            for path in paths:
                if archive.read(PREFIX + path) != (DIST / path).read_bytes():
                    raise ValueError(f"Stale or corrupt resource {path}")
        print(f"Verified {len(paths)} editor files in {Path(apk).name}")
    else:
        size = sum(len(compress((DIST / path).read_bytes())) for path in paths)
        print(f"Editor source verified. {len(paths)} files, estimated compressed size {size} bytes")


if __name__ == "__main__":
    verify(sys.argv[1] if len(sys.argv) > 1 else None)
