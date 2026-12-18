"""独立校验：把导出的 Gerber / 钻孔文件重新解析、画出来，和布线数据逐像素比对。
python check_gerber.py   （需先运行 build.py）
"""
import glob
import math
import os
import re
import sys

import cv2
import numpy as np

RES = 0.05


def render_gerber(path, W, H):
    shp = (int(math.ceil(H / RES)) + 1, int(math.ceil(W / RES)) + 1)
    img = np.zeros(shp, np.uint8)
    aps, cur, pol = {}, None, 255
    x = y = 0.0
    region, pts = False, []
    k = 16

    def P(xx, yy):
        return (int(round((xx / RES - 0.5) * k)), int(round((yy / RES - 0.5) * k)))

    def flash(xx, yy):
        a = aps[cur]
        if a[0] == "C":
            cv2.circle(img, P(xx, yy), int(round(a[1] / 2 / RES * k)), pol, -1, cv2.LINE_8, 4)
        else:
            w, h = a[1], a[2]
            if a[0] == "O":
                r = min(w, h) / 2
                if w > h:
                    draw(xx - w / 2 + r, yy, xx + w / 2 - r, yy, 2 * r)
                else:
                    draw(xx, yy - h / 2 + r, xx, yy + h / 2 - r, 2 * r)
                return
            q = np.array([P(xx - w / 2, yy - h / 2), P(xx + w / 2, yy - h / 2), P(xx + w / 2, yy + h / 2), P(xx - w / 2, yy + h / 2)], np.int32)
            cv2.fillPoly(img, [q], pol, cv2.LINE_8, 4)

    def draw(x0, y0, x1, y1, w):
        r = w / 2
        cv2.circle(img, P(x0, y0), int(round(r / RES * k)), pol, -1, cv2.LINE_8, 4)
        cv2.circle(img, P(x1, y1), int(round(r / RES * k)), pol, -1, cv2.LINE_8, 4)
        L = math.hypot(x1 - x0, y1 - y0)
        if L > 1e-9:
            nx, ny = -(y1 - y0) / L * r, (x1 - x0) / L * r
            q = np.array([P(x0 + nx, y0 + ny), P(x1 + nx, y1 + ny), P(x1 - nx, y1 - ny), P(x0 - nx, y0 - ny)], np.int32)
            cv2.fillPoly(img, [q], pol, cv2.LINE_8, 4)

    for line in open(path):
        line = line.strip()
        m = re.match(r"%ADD(\d+)([CRO]),([\d.]+)(?:X([\d.]+))?\*%", line)
        if m:
            aps[int(m.group(1))] = (m.group(2), float(m.group(3)), float(m.group(4) or 0))
            continue
        if line.startswith("%LPD"):
            pol = 255
            continue
        if line.startswith("%LPC"):
            pol = 0
            continue
        if line == "G36*":
            region, pts = True, []
            continue
        if line == "G37*":
            region = False
            if len(pts) >= 3:
                cv2.fillPoly(img, [np.array([P(a, b) for a, b in pts], np.int32)], pol, cv2.LINE_8, 4)
            continue
        m = re.match(r"^D(\d+)\*$", line)
        if m and int(m.group(1)) >= 10:
            cur = int(m.group(1))
            continue
        m = re.match(r"^X(-?\d+)Y(-?\d+)D0([123])\*$", line)
        if m:
            nx, ny, d = int(m.group(1)) / 1e6, int(m.group(2)) / 1e6, m.group(3)
            if region:
                if d == "2":
                    pts = [(nx, ny)]
                else:
                    pts.append((nx, ny))
            elif d == "1":
                draw(x, y, nx, ny, aps[cur][1])
            elif d == "3":
                flash(nx, ny)
            x, y = nx, ny
    return img > 0


def main():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import pro_board
    import main_board
    import sensor_board
    import pickle
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    ok = True
    boards = [(main_board, "main"), (sensor_board, "sensor")]
    if "pro" in sys.argv: boards = [(pro_board, "pro")]
    for mod, sub in boards:
        b = mod.build()
        st = pickle.load(open(os.path.join(root, sub, ".board.pkl"), "rb"))
        b.tracks, b.vias = st["tracks"], st["vias"]
        pours = b.compute_pour()
        nets = b.nets()
        ids = {n: i + 1 for i, n in enumerate(nets)}
        from core import FRES
        maps = b.netmaps(RES, ids)
        gdir = os.path.join(root, sub, "gerber")
        for L, ext in (("F", "GTL"), ("B", "GBL")):
            g = render_gerber(os.path.join(gdir, "%s.%s" % (b.name, ext)), b.W, b.H)
            ref = maps[L] != 0
            pr = cv2.resize(pours[L].astype(np.uint8), (ref.shape[1], ref.shape[0]), interpolation=cv2.INTER_NEAREST) > 0
            ref = ref | pr
            diff = g ^ ref
            # 边缘 1 个像素的差异是栅格化误差，腐蚀掉后再统计
            core_diff = cv2.erode(diff.astype(np.uint8), np.ones((3, 3), np.uint8))
            frac = core_diff.sum() / max(ref.sum(), 1)
            print("%-15s %s copper: gerber %.0f mm2, design %.0f mm2, mismatch %.4f%%" %
                  (b.name, L, g.sum() * RES * RES, ref.sum() * RES * RES, frac * 100))
            if frac > 0.002:
                ok = False
        # 钻孔数量
        n_pth = sum(1 for l in open(os.path.join(gdir, b.name + "-PTH.DRL")) if l.startswith("X"))
        n_exp = sum(1 for p in b.pads() if p.drill > 0) + len(b.vias)
        n_npth = sum(1 for l in open(os.path.join(gdir, b.name + "-NPTH.DRL")) if l.startswith("X"))
        print("%-15s drills: PTH %d (expect %d), NPTH %d (expect %d)" % (b.name, n_pth, n_exp, n_npth, len(b.holes())))
        ok &= (n_pth == n_exp and n_npth == len(b.holes()))
    print("GERBER CHECK", "PASSED" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
