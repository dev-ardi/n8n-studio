#!/usr/bin/env python3
"""
Module C — Cimosphere Character Cutout Processor
Removes solid black or solid white outer backgrounds from the 6 character pose JPEGs in
assets/cimosphere/ using border flood-fill alpha matting (preserving interior whites/blacks
inside the astronaut suit and helmet visor!), and saves clean transparent PNGs into both
assets/cimosphere/ and services/video-worker/public/.
"""
import os
import shutil
from collections import deque
from pathlib import Path

try:
    from PIL import Image, ImageFilter
except ImportError:
    Image = None


POSE_FILES = [
    ("explain-pose.jpeg", "explain-pose-no-bg.png", "black"),
    ("pointing-pose-left.jpeg", "pointing-pose-left-no-bg.png", "white"),
    ("pointing-pose-right.jpeg", "pointing-pose-right-no-bg.png", "black"),
    ("confusing-pose.jpeg", "confusing-pose-no-bg.png", "white"),
    ("shock-pose.jpeg", "shock-pose-no-bg.png", "black"),
    ("idle-pose.jpeg", "idle-pose-no-bg.png", "white"),
]


def is_bg_pixel(r: int, g: int, b: int, bg_mode: str) -> bool:
    if bg_mode == "black":
        return r < 34 and g < 34 and b < 38
    else:
        return r > 228 and g > 228 and b > 224


def flood_remove_background(img_path: Path, out_path: Path, bg_mode: str) -> None:
    if Image is None:
        shutil.copy2(img_path, out_path)
        return

    im = Image.open(img_path).convert("RGBA")
    w, h = im.size
    pixels = im.load()
    visited = bytearray(w * h)
    q = deque()

    # Seed from all 4 image borders
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx]:
                r, g, b, _ = pixels[x, y]
                if is_bg_pixel(r, g, b, bg_mode):
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx]:
                r, g, b, _ = pixels[x, y]
                if is_bg_pixel(r, g, b, bg_mode):
                    visited[idx] = 1
                    q.append((x, y))

    while q:
        cx, cy = q.popleft()
        pixels[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx]:
                    nr, ng, nb, _ = pixels[nx, ny]
                    if is_bg_pixel(nr, ng, nb, bg_mode):
                        visited[nidx] = 1
                        q.append((nx, ny))

    # Feather 1px fringe along background boundary
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            if not visited[y * w + x]:
                adj_bg = (
                    visited[y * w + (x - 1)]
                    + visited[y * w + (x + 1)]
                    + visited[(y - 1) * w + x]
                    + visited[(y + 1) * w + x]
                )
                if adj_bg > 0:
                    r, g, b, _ = pixels[x, y]
                    pixels[x, y] = (r, g, b, 180 if adj_bg == 1 else 100)

    im.save(out_path, "PNG")


def main() -> None:
    root = Path(__file__).resolve().parents[2]
    assets_dir = root / "assets" / "cimosphere"
    public_dir = root / "services" / "video-worker" / "public"
    public_dir.mkdir(parents=True, exist_ok=True)

    for src_name, dst_name, bg_mode in POSE_FILES:
        src_path = assets_dir / src_name
        dst_asset_path = assets_dir / dst_name
        dst_public_path = public_dir / dst_name
        raw_public_path = public_dir / src_name

        if src_path.is_file():
            shutil.copy2(src_path, raw_public_path)
            flood_remove_background(src_path, dst_asset_path, bg_mode)
            shutil.copy2(dst_asset_path, dst_public_path)
            print(f"Processed pose cutout: {src_name} -> {dst_name} ({dst_asset_path.stat().st_size} bytes)")

    for extra in os.listdir(assets_dir):
        s = assets_dir / extra
        d = public_dir / extra
        if s.is_file() and not d.is_file():
            shutil.copy2(s, d)


if __name__ == "__main__":
    main()
