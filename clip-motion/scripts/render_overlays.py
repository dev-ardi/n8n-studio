#!/usr/bin/env python3
"""
Clip-Motion PIL RGBA PNG Overlay Generator (`clip-motion/scripts/render_overlays.py`).
Renders a crystal-clear 1080x1920 transparent PNG overlay per clip containing:
  1. Top Category Badge (PODCAST CLIP / EDUCATIONAL CLIP / MOVIE CLIP — zero Cimosphere promo)
  2. Top Hook Headline in category-specific bundled font (Bodoni Moda/Vogue, Press Start 2P, Luckiest Guy)
  3. Bottom Source Attribution Pill ("Source: <Speaker> · <URL>") positioned safely below main subtitles

Replaces fragile FFmpeg `drawtext` filters (which suffer from Windows font/colon escaping issues)
with a deterministic RGBA PNG composited via FFmpeg `overlay=0:0`.
"""
import argparse
import json
import sys
import textwrap
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = Path(__file__).resolve().parents[2]
FONTS_DIR = ROOT_DIR / "clip-motion" / "assets" / "fonts"


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont:
    for name in candidates:
        p = FONTS_DIR / name
        if p.is_file():
            try:
                return ImageFont.truetype(str(p), size=size)
            except Exception:
                pass
        win_p = Path("C:/Windows/Fonts") / name
        if win_p.is_file():
            try:
                return ImageFont.truetype(str(win_p), size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def draw_rounded_pill(draw: ImageDraw.ImageDraw, cx: int, y_top: int, text: str, font, text_color, bg_color, pad_x=24, pad_y=10, radius=14, border_color=None):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    x1 = int(cx - tw / 2 - pad_x)
    y1 = int(y_top)
    x2 = int(cx + tw / 2 + pad_x)
    y2 = int(y_top + th + pad_y * 2)
    draw.rounded_rectangle([x1, y1, x2, y2], radius=radius, fill=bg_color, outline=border_color, width=2 if border_color else 0)
    tx = int(cx - tw / 2 - bbox[0])
    ty = int(y_top + pad_y - bbox[1])
    draw.text((tx, ty), text, font=font, fill=text_color)
    return y2


def render_overlay_png(
    output_path: Path,
    category_style: str,
    badge_label: str,
    hook_text: str,
    source_attribution: str,
) -> dict:
    W, H = 1080, 1920
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Category color & typography palette
    if category_style == "movie":
        accent = (250, 204, 21, 255)      # #FACC15
        badge_bg = (9, 9, 11, 225)
        hook_font = load_font(["LuckiestGuy-Regular.ttf", "Impact.ttf", "arialbd.ttf"], 42)
        wrap_width = 28
    elif category_style == "educational":
        accent = (0, 212, 255, 255)       # #00D4FF
        badge_bg = (6, 11, 25, 230)
        hook_font = load_font(["PressStart2P-Regular.ttf", "consolab.ttf", "arialbd.ttf"], 24)
        wrap_width = 26
    else:
        accent = (255, 229, 0, 255)       # #FFE500
        badge_bg = (15, 23, 42, 230)
        hook_font = load_font(["Vogue.ttf", "Vogue.otf", "BodoniModa-Bold.ttf", "PlayfairDisplay-Bold.ttf", "georgia.ttf"], 42)
        wrap_width = 30

    badge_font = load_font(["arialbd.ttf", "Impact.ttf"], 22)
    source_font = load_font(["arialbd.ttf", "arial.ttf"], 21)

    # 1. Top Category Badge (y=138)
    clean_badge = (badge_label or "VIDEO CLIP").strip().upper()
    badge_bottom = draw_rounded_pill(
        draw,
        cx=W // 2,
        y_top=138,
        text=clean_badge,
        font=badge_font,
        text_color=accent,
        bg_color=badge_bg,
        pad_x=22,
        pad_y=9,
        radius=12,
        border_color=(accent[0], accent[1], accent[2], 140),
    )

    # 2. Top Hook Headline (wrapped max 2 lines, centered below badge)
    clean_hook = (hook_text or "HIGHLIGHT UTAMA").strip().upper()
    lines = textwrap.wrap(clean_hook, width=wrap_width)[:2]
    cur_y = badge_bottom + 14
    for line in lines:
        bbox = draw.textbbox((0, 0), line, font=hook_font)
        tw = bbox[2] - bbox[0]
        th = bbox[3] - bbox[1]
        tx = int((W - tw) / 2 - bbox[0])
        ty = int(cur_y - bbox[1])
        # Crisp dark stroke for readability over any video background
        draw.text(
            (tx, ty),
            line,
            font=hook_font,
            fill=(255, 255, 255, 255),
            stroke_width=4,
            stroke_fill=(9, 10, 15, 240),
        )
        cur_y += th + 12

    # 3. Bottom Source Attribution Pill (y=1688, cleanly below main subtitles, inside safe zone)
    clean_src = (source_attribution or "Source: Video Asli").strip()
    if len(clean_src) > 84:
        clean_src = clean_src[:81] + "..."
    draw_rounded_pill(
        draw,
        cx=W // 2,
        y_top=1688,
        text=clean_src,
        font=source_font,
        text_color=(226, 232, 240, 255),
        bg_color=(9, 10, 15, 205),
        pad_x=20,
        pad_y=8,
        radius=10,
        border_color=(148, 163, 184, 90),
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(str(output_path), format="PNG", optimize=True)
    return {
        "success": True,
        "overlay_png_path": str(output_path),
        "width": W,
        "height": H,
        "size_bytes": output_path.stat().st_size,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Clip-Motion PIL RGBA Overlay Generator")
    parser.add_argument("--output", required=True)
    parser.add_argument("--category-style", default="podcast")
    parser.add_argument("--badge", default="PODCAST CLIP")
    parser.add_argument("--hook", default="HIGHLIGHT UTAMA")
    parser.add_argument("--source", default="Source: Video Asli")
    args = parser.parse_args()

    res = render_overlay_png(
        output_path=Path(args.output),
        category_style=args.category_style,
        badge_label=args.badge,
        hook_text=args.hook,
        source_attribution=args.source,
    )
    print(json.dumps(res))
    return 0


if __name__ == "__main__":
    sys.exit(main())
