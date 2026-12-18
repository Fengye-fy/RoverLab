"""生成两块 PCB：python build.py [main|sensor|all] [--place]
  --place  只检查元件摆放（重叠/出界）并出摆放预览图，不布线
输出到 pcb/<板名>/ ：gerber/、*_gerber_jlc.zip、*.kicad_pcb、BOM/坐标、预览图、DRC 报告
"""
import os
import pickle
import sys
import time

import cv2
import numpy as np

import core
import out

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))


def courtyard(c, margin=0.25):
    xs, ys = [], []
    bx0, by0, bx1, by1 = c.fp.body
    for (x, y) in ((bx0, by0), (bx1, by0), (bx1, by1), (bx0, by1)):
        X, Y = c.xf(x, y)
        xs.append(X)
        ys.append(Y)
    for p in c.pad_insts():
        xs += [p.x - p.w / 2, p.x + p.w / 2]
        ys += [p.y - p.h / 2, p.y + p.h / 2]
    return min(xs) - margin, min(ys) - margin, max(xs) + margin, max(ys) + margin


def check_place(b):
    probs = []
    cys = {c.ref: courtyard(c) for c in b.comps if c.fp.pads and not getattr(c, "virtual", False)}
    refs = sorted(cys)
    for i, r1 in enumerate(refs):
        a = cys[r1]
        if a[0] < 0 or a[1] < 0 or a[2] > b.W or a[3] > b.H:
            probs.append("%s 超出板框 %s" % (r1, tuple(round(v, 2) for v in a)))
        for r2 in refs[i + 1:]:
            c2 = cys[r2]
            if a[0] < c2[2] and c2[0] < a[2] and a[1] < c2[3] and c2[1] < a[3]:
                # 同一面才算冲突（底面插件和顶面贴片可以重叠）
                s1, s2 = b.comp(r1), b.comp(r2)
                if s1.side == s2.side or (not s1.smt and not s2.smt):
                    probs.append("%s 与 %s 重叠" % (r1, r2))
    for c in b.comps:
        for p in c.pad_insts():
            for (x, y, r) in b.keepouts:
                if ((p.x - x) ** 2 + (p.y - y) ** 2) ** 0.5 < r + max(p.w, p.h) / 2:
                    probs.append("%s.%s 进入安装孔禁布区" % (c.ref, p.num))
    return probs


def place_preview(b, fn):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import Rectangle, Circle
    fig, ax = plt.subplots(figsize=(b.W / 8, b.H / 8))
    pts = b.outline_pts()
    ax.fill([p[0] for p in pts], [p[1] for p in pts], color="#2f6f3a")
    for c in b.comps:
        x0, y0, x1, y1 = courtyard(c, 0)
        ax.add_patch(Rectangle((x0, y0), x1 - x0, y1 - y0, fill=False, ec="#ffd43b" if c.side == "F" else "#74c0fc", lw=0.6))
        for p in c.pad_insts():
            if p.shape == "circle":
                ax.add_patch(Circle((p.x, p.y), p.w / 2, color="#e0b050"))
            else:
                ax.add_patch(Rectangle((p.x - p.w / 2, p.y - p.h / 2), p.w, p.h, color="#e0b050"))
        ax.text(c.x, c.y, c.ref, color="white", fontsize=5, ha="center", va="center")
    for (x, y, r) in b.keepouts:
        ax.add_patch(Circle((x, y), r, fill=False, ec="red", lw=0.5))
    ax.set_xlim(-2, b.W + 2)
    ax.set_ylim(-2, b.H + 2)
    ax.set_aspect("equal")
    fig.savefig(fn, dpi=150, bbox_inches="tight")
    plt.close(fig)


def run(modname, place_only=False):
    mod = __import__(modname)
    b = mod.build()
    outdir = os.path.join(ROOT, b.name.split("-")[-1].lower())
    os.makedirs(outdir, exist_ok=True)
    probs = check_place(b)
    print("[%s] 摆放检查：%s" % (b.name, "OK" if not probs else ""))
    for p in probs:
        print("   ", p)
    place_preview(b, os.path.join(outdir, "placement.png"))
    if place_only:
        return b
    t0 = time.time()
    failed = b.route(order=getattr(b, "route_order", None))
    print("[%s] 布线完成 %.0fs，失败网络：%s" % (b.name, time.time() - t0, failed or "无"))
    b.compute_pour()
    errs = b.drc()
    report = ["DRC report for %s" % b.name,
              "tracks: %d segments, vias: %d" % (sum(len(t.pts) - 1 for t in b.tracks), len(b.vias)),
              "min clearance measured: %.3f mm (rule 0.2 mm, raster tolerance 0.025)" % b.min_clearance,
              "route failed: %s" % (failed or "none"),
              "errors: %d" % len(errs)] + errs
    with open(os.path.join(outdir, "DRC_report.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(report) + "\n")
    print("\n".join(report[:5 + min(len(errs), 30)]))
    gdir = os.path.join(outdir, "gerber")
    files, zfn = out.write_gerbers(b, gdir, b.name)
    out.write_kicad(b, os.path.join(outdir, b.name + ".kicad_pcb"))
    out.write_bom_cpl(b, outdir, b.name)
    out.render(b, os.path.join(outdir, b.name + "_top.png"), "F")
    out.render(b, os.path.join(outdir, b.name + "_bottom.png"), "B")
    with open(os.path.join(outdir, ".board.pkl"), "wb") as f:
        pickle.dump({"tracks": b.tracks, "vias": b.vias}, f)
    print("[%s] 输出 -> %s" % (b.name, outdir))
    return b


if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "all"
    place = "--place" in sys.argv
    if which in ("main", "all"):
        run("main_board", place)
    if which in ("sensor", "all"):
        run("sensor_board", place)
