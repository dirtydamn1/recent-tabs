#!/usr/bin/env python3
"""生成 MRU for Safari 图标：蓝底圆角方块，叠放标签页 + 白色 ⇥ 键帽。
纯 Python + 超采样抗锯齿，无第三方依赖。"""
import struct, zlib, math, os

BASE = (0, 118, 255)          # 苹果蓝
DARK = (0, 84, 196)
WHITE = (255, 255, 255)
LIGHT = (200, 226, 255)

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def inside_round(x, y, w, h, r):
    # 圆角矩形内部判断（含抗锯齿边界返回 0..1 覆盖）
    if x < r and y < r: return _corner(x, y, r, r, r)
    if x > w-1-r and y < r: return _corner(x, y, w-1-r, r, r)
    if x < r and y > h-1-r: return _corner(x, y, r, h-1-r, r)
    if x > w-1-r and y > h-1-r: return _corner(x, y, w-1-r, h-1-r, r)
    return 1.0

def _corner(x, y, cx, cy, r):
    d = math.hypot(x-cx, y-cy)
    if d <= r-1: return 1.0
    if d >= r+1: return 0.0
    return (r+1-d)/2.0

def render(size, supersample=4):
    S = size * supersample
    img = []
    for sy in range(S):
        row = []
        for sx in range(S):
            x, y = sx/supersample, sy/supersample
            u, v = x/size, y/size
            # 背景圆角方块（垂直渐变 蓝→深蓝）
            bg = inside_round(x, y, size, size, size*0.23)
            if bg <= 0:
                row.append((0,0,0,0)); continue
            col = lerp(BASE, DARK, v)
            # 标签页卡片（两个叠放：后片浅色 + 前片白）
            # 卡片区域：左侧 0.14..0.86, 垂直 0.30..0.86
            def card(x0,y0,x1,y1,r,color,aa=1.0):
                # 卡片圆角
                if x<x0 or x>x1 or y<y0 or y>y1: return None
                cr = r
                cd = 0.0
                # 简单 inside: 圆角四角
                if x-x0<cr and y-y0<cr: d=math.hypot(x-(x0+cr),y-(y0+cr))
                elif x1-x<cr and y-y0<cr: d=math.hypot(x-(x1-cr),y-(y0+cr))
                elif x-x0<cr and y1-y<cr: d=math.hypot(x-(x0+cr),y-(y1-cr))
                elif x1-x<cr and y1-y<cr: d=math.hypot(x-(x1-cr),y-(y1-cr))
                else:
                    return (color, 1.0*aa)
                if d<=cr-1: return (color,1.0*aa)
                if d>=cr+1: return None
                return (color,(cr+1-d)/2.0*aa)
            # 后片标签页（浅蓝，微错位）
            back = card(size*0.20, size*0.24, size*0.82, size*0.80, size*0.09, LIGHT, 0.95)
            # 前片（白）
            front = card(size*0.15, size*0.34, size*0.79, size*0.86, size*0.055, WHITE)
            # 标签凸起（前片顶部两个小标签形状）
            # ⇥ 键帽符号（中心）：
            #   顶部箭头行：向右三角 + 竖线
            #   底部键帽：圆角矩形带向下的竖线
            # 先画两个小标签页叠放三角（开关符号）
            col_out = col
            if back:
                col_out = _mix(col_out, back[0], back[1])
            if front:
                col_out = _mix(col_out, front[0], front[1])
            # ⇥ 符号（白色，居中）
            # 用矢量重心测试画一个"右转箭头 + 竖线"：
            if _tab_arrow(u, v, size):
                col_out = _mix(col_out, WHITE, 1.0)
            imgrow = (col_out[0], col_out[1], col_out[2], 255)
            row.append(imgrow)
        img.append(row)
    # 降采样
    out = []
    for y in range(size):
        row = []
        for x in range(size):
            rs=gs=bs=al=0.0
            for j in range(supersample):
                for i in range(supersample):
                    r,g,b,a = img[y*supersample+j][x*supersample+i]
                    w = a/255.0
                    rs+=r*w; gs+=g*w; bs+=b*w; al+=w
            alpha = int(al/(supersample*supersample)*255)
            if al > 0:
                row.append((int(rs/al), int(gs/al), int(bs/al), alpha))
            else:
                row.append((0, 0, 0, 0))
        out.append(row)
    return out

def _mix(base, top, a):
    return tuple(int(base[i]*(1-a)+top[i]*a) for i in range(3))

def _tab_arrow(u, v, size):
    """⇥ 符号：竖柄 + 向右箭头。u,v 归一化。"""
    # 竖柄：x 0.42..0.46, y 0.40..0.66
    if 0.40 <= u <= 0.46 and 0.40 <= v <= 0.66:
        return True
    # 箭头：横线 y 0.62..0.66, x 0.42..0.62
    if 0.44 <= u <= 0.62 and 0.62 <= v <= 0.665:
        return True
    # 箭头三角：顶点 (0.62,0.56) (0.72,0.6425) (0.62,0.725)
    tx = 0.62; ty = 0.6425
    if u >= tx and abs(v - ty) <= (u - tx) * 0.9:
        return True
    # 顶部横线 y 0.44..0.48, x 0.50..0.62（与竖柄组成"
    if 0.50 <= u <= 0.62 and 0.44 <= v <= 0.48:
        return True
    return False

def write_png(path, img):
    h = len(img); w = len(img[0])
    raw = b''
    for row in img:
        raw += b'\x00'
        for px in row:
            raw += bytes(px)
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t+d)&0xffffffff)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
    open(path, 'wb').write(data)
    print("wrote", path, f"{w}x{h}")

if __name__ == '__main__':
    base = os.path.dirname(os.path.abspath(__file__))
    for s in (16, 32, 48, 128, 256, 512, 1024):
        ss = 4 if s <= 256 else 2
        img = render(s, ss)
        write_png(os.path.join(base, f"icon_{s}.png"), img)
