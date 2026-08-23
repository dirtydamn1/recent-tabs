#!/usr/bin/env python3
"""生成 Safari 工具栏图标（透明背景纯黑线稿，模板风格）。
Safari 只对纯黑透明线稿应用主题高亮/反色 —— 这是工具栏图标的正确形态。
用法: python3 make_toolbar_icons.py <svg> <out_dir>
"""
import sys, os
from make_icon_master import extract_lineart
from PIL import Image

SRC = sys.argv[1]
OUT_DIR = sys.argv[2]
# Safari 官方要求的工具栏尺寸
SIZES = [16, 19, 32, 38, 48, 128]

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    names = {16: "icon16.png", 19: "icon19.png", 32: "icon32.png",
             38: "icon38.png", 48: "icon48.png", 128: "icon128.png"}
    for s in SIZES:
        line = extract_lineart(SRC, s, color=(0, 0, 0))  # 纯黑透明线稿
        line.save(os.path.join(OUT_DIR, names[s]))
        print(f"wrote {names[s]} {s}x{s}")
    # icon_512 保留大图（popup/管理页用，也做透明线稿）
    line512 = extract_lineart(SRC, 512, color=(0, 0, 0))
    line512.save(os.path.join(OUT_DIR, "icon_512.png"))
    print("wrote icon_512.png 512x512")

if __name__ == "__main__":
    main()