"""Package already built local extensions, with the source needed to rebuild them."""
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
import os
import re
import subprocess

if os.environ.get("NODUS_ORIGIN"):
    raise SystemExit("Public pilot packaging is local-only. Unset NODUS_ORIGIN and rebuild.")

out = Path("artifacts")
out.mkdir(exist_ok=True)
checksums = []
def pack(name, root, files):
    dest = out / f"nodus-{name}.zip"
    with ZipFile(dest, "w") as archive:
        for file in sorted(files):
            if file.is_symlink() or file.name.startswith(".env") and file.name != ".env.example":
                raise ValueError(f"Unexpected input {file}")
            data = file.read_bytes()
            info = ZipInfo(file.relative_to(root).as_posix())
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED)
    with ZipFile(dest) as archive:
        if archive.testzip() is not None:
            raise ValueError("Archive failed verification")
    checksums.append(f"{sha256(dest.read_bytes()).hexdigest()}  {dest.name}")
    print(dest)

allowed_origins = {
    b"https://*", b"https://www.google.com", b"https://google.com",
    b"https://dev.wxt", b"https://www.youtube.com",
}
version = None
for target in ("firefox", "chrome", "edge", "safari"):
    base = Path(f"apps/extension/.output/{target}-mv3")
    manifest = json.loads((base/"manifest.json").read_text())
    if version and version != manifest["version"]:
        raise ValueError("Browser builds disagree on version")
    version = manifest["version"]
    files = [p for p in base.rglob("*") if p.is_file()]
    if any(p.suffix not in {".png",".js",".html",".json",".css"} for p in files):
        raise ValueError("Unexpected file type in extension")
    if target=="firefox" and "wss:" in str(manifest):
        raise ValueError("Rebuild Firefox without hosted configuration")
    for path in files:
        if path.suffix != ".js":
            continue
        origins = set(re.findall(rb"""https://[^/"'\s`]*""", path.read_bytes()))
        if origins - allowed_origins:
            raise ValueError(f"Unexpected embedded HTTPS origin in {path}")
    pack(f"{version}-{target}" + ("-assets" if target=="safari" else ""),base,files)

tracked = subprocess.check_output(["git","ls-files","-z"]).decode().split("\0")
pack(f"{version}-source",Path("."),[Path(p) for p in tracked if p])
(out/"SHA256SUMS").write_text("\n".join(checksums)+"\n")
