"""打开整车装配体，按几个视角导出效果图（jpg）。python render_views.py"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import swlib  # noqa: E402
from swlib import swm  # noqa: E402

VIEWS = [
    ("效果图_1_右后方.jpg", 7, None),
    ("效果图_2_底部.jpg", 7, math.pi),
    ("效果图_3_侧视.jpg", 4, None),
    ("效果图_4_俯视.jpg", 5, None),
    ("效果图_5_仰视.jpg", 6, None),
]


COLORS = {"底盘": (0.95, 0.55, 0.15), "万向球座": (0.95, 0.55, 0.15), "传感器垫片": (0.95, 0.55, 0.15),
          "TT电机": (0.98, 0.80, 0.10), "车轮": (0.15, 0.15, 0.15), "18650": (0.15, 0.35, 0.80),
          "主控底板_PCB": (0.10, 0.50, 0.22), "循迹板_PCB": (0.10, 0.50, 0.22), "主控底板_元件": (0.25, 0.25, 0.28),
          "循迹板_元件": (0.25, 0.25, 0.28), "铜柱": (0.85, 0.70, 0.30), "钢珠": (0.75, 0.75, 0.78)}


def recolor(sw):
    folder = os.path.join(ROOT, "SolidWorks")
    for fn in os.listdir(folder):
        if not fn.endswith(".SLDPRT") or fn.startswith("~$"):
            continue
        key = next((k for k in COLORS if fn.startswith(k)), None)
        if not key:
            continue
        doc = sw.OpenDoc6(os.path.join(folder, fn), 1, 1, "", 0, 0)
        doc = doc[0] if isinstance(doc, tuple) else doc
        m = swm.IModelDoc2(doc._oleobj_)
        swlib.set_color(m, COLORS[key])
        m.Save3(1, 0, 0)


def main():
    sw = swlib.app()
    if "--recolor" in sys.argv:
        recolor(sw)
    path = os.path.join(ROOT, "SolidWorks", "循迹小车_整车装配.SLDASM")
    doc = sw.OpenDoc6(path, 2, 1, "", 0, 0)
    doc = doc[0] if isinstance(doc, tuple) else doc
    m = swm.IModelDoc2(doc._oleobj_)
    sw.ActivateDoc3(m.GetTitle(), False, 0, 0)
    m.ViewDisplayShaded()
    for fn, vid, rot in VIEWS:
        m.ShowNamedView2("", vid)
        if rot is not None:
            v = swm.IModelView(m.ActiveView._oleobj_)
            v.RotateAboutCenter(rot, 0)
        m.ViewZoomtofit2()
        m.GraphicsRedraw2()
        out = os.path.join(ROOT, fn)
        swlib.save_as(m, out)
        print(fn, os.path.exists(out))
    m.ShowNamedView2("", 7)
    m.ViewZoomtofit2()


if __name__ == "__main__":
    main()
