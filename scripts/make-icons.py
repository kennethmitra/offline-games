"""Generate the PWA icon sizes from its master PNG using ffmpeg."""
from pathlib import Path
from subprocess import run
import sys

icons = Path(__file__).resolve().parents[1] / "public/icons"
master = Path(sys.argv[1]) if len(sys.argv) > 1 else icons / "icon-512.png"
for filename, size in [("icon-512.png", 512), ("icon-192.png", 192), ("icon-512-maskable.png", 512), ("apple-touch-icon.png", 180)]:
    output = icons / filename
    if output.resolve() != master.resolve():
        run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(master), "-vf", f"scale={size}:{size}", str(output)], check=True)
