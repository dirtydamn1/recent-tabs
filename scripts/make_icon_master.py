#!/usr/bin/env python3
"""把透明背景的 SVG 线稿渲染，合成进 macOS 风格圆角渐变容器，生成 App 图标 1024 母版。

用法: python3 make_icon_master.py <lineart.png> <output_1024.png>
"""
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageOps

LINE_SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/svg_render/card-exchange-1024.svg.png"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/rt_icon_master_1024.png"
SIZE = 1024
RADIUS = 232          # 圆角半径（macOS squircle 观感）
PAD_RATIO = 0.16      # 线稿占画布的边距比例（内容区 68% 左右）

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def rounded_gradient(size, r, top, bottom):
    """垂直渐变圆角方块（带 alpha 圆角遮罩）"""
    img = Image.new("RGBA", (size, size))
    px = img.load()
    for y in range(size):
        t = y / (size - 1)
        col = lerp(top, bottom, t)
        for x in range(size):
            # 圆角外剔除
            cx = min(x, size - 1 - x)
            cy = min(y, size - 1 - y)
            if cx < r and cy < r:
                d = ((r - cx) ** 2 + (r - cy) ** 2) ** 0.5
                if d > r:
                    continue
                a = 255 if d <= r - 1 else int(255 * (r - d))
                px[x, y] = (col[0], col[1], col[2], a)
            else:
                px[x, y] = (col[0], col[1], col[2], 255)
    return img

def extract_lineart(src, size, color=(255,255,255)):
    """qlmanage 输出是『白底+蓝线』不透明图：色键抠出线稿，指定颜色化，居中缩放到内容区。"""
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    px = im.load()
    # 色键：蓝色像素(stroke)保留，白色/近白背景(含浅灰)变透明
    min_x, min_y, max_x, max_y = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            is_blue = (b > 100) and (b > r + 30) and (b > g + 15)
            if is_blue:
                px[x, y] = (color[0], color[1], color[2], 255)
                min_x = min(min_x, x); min_y = min(min_y, y)
                max_x = max(max_x, x); max_y = max(max_y, y)
            else:
                px[x, y] = (0, 0, 0, 0)           # 背景透明
    if max_x < 0:
        raise SystemExit("未找到蓝色线稿")
    content = im.crop((min_x, min_y, max_x + 1, max_y + 1))
    # 保持宽高比缩放到内容区
    cw, ch = content.size
    target = size * (1 - 2 * PAD_RATIO)
    scale = target / max(cw, ch)
    nw, nh = max(1, int(cw * scale)), max(1, int(ch * scale))
    line = content.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(line, ((size - nw) // 2, (size - nh) // 2), line)
    return canvas

def main():
    bg = rounded_gradient(SIZE, RADIUS, (18, 96, 216), (10, 48, 128))  # 深蓝渐变
    line = extract_lineart(LINE_SRC, SIZE)
    # 轻描边加深对比（可选：用 GaussianBlur 做外发光）
    glow = line.filter(ImageFilter.GaussianBlur(2))
    out = Image.alpha_composite(bg, glow)
    out = Image.alpha_composite(out, line)
    out.save(OUT)
    print(f"wrote {OUT} {out.size[0]}x{out.size[1]}")

if __name__ == "__main__":
    main()