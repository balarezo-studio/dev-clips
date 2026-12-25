"""Builds build/icon.ico and build/icon.png from the two SVG masters. Needs cairosvg and Pillow."""
import io, struct, sys
from pathlib import Path
import cairosvg
B = Path(__file__).resolve().parent.parent / "build"
def png(svg, size):
    return cairosvg.svg2png(url=str(B / svg), output_width=size, output_height=size)
sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
images = [png("icon-small.svg" if s < 32 else "icon.svg", s) for s in sizes]
offset = 6 + 16 * len(sizes)
out = struct.pack("<HHH", 0, 1, len(sizes))
for s, data in zip(sizes, images):
    out += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(data), offset)
    offset += len(data)
(B / "icon.ico").write_bytes(out + b"".join(images))
(B / "icon.png").write_bytes(png("icon.svg", 512))
