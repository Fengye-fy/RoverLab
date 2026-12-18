"""用 Python 驱动 SolidWorks（COM）建模的小工具库。

整车坐标（mm）：x 向右，y 向前（车头），z 向上；原点 = 两驱动轮轴线中点正下方的地面。
SolidWorks 模型坐标：X = x，Y = z（向上），Z = -y。
  上视基准面草图 (sx, sy) = (x, y)；前视基准面草图 (sx, sy) = (x, z)；右视基准面草图 (sx, sy) = (y, z)
所有 API 长度单位是米，本库对外一律用毫米。
"""
import math
import os

import pythoncom
import win32com.client
from win32com.client import VARIANT, gencache

SWDIR = r"C:\Program Files\SOLIDWORKS Corp\SOLIDWORKS"
MM = 0.001


def _load(tlb):
    t = pythoncom.LoadTypeLib(os.path.join(SWDIR, tlb))
    a = t.GetLibAttr()
    return gencache.EnsureModule(str(a[0]), a[1], a[3], a[4])


swm = _load("sldworks.tlb")
swc = _load("swconst.tlb").constants
NOTHING = VARIANT(pythoncom.VT_DISPATCH, None)


def app():
    raw = win32com.client.Dispatch("SldWorks.Application")
    sw = swm.ISldWorks(raw._oleobj_)
    sw.Visible = True
    return sw


def save_as(model, path):
    """静默另存为，扩展名决定格式（SLDPRT/SLDASM/STEP/STL/JPG）。返回 SolidWorks 错误码，0 = 成功"""
    if os.path.exists(path) and not path.upper().endswith((".SLDPRT", ".SLDASM")):
        os.remove(path)
    r = model.SaveAs3(path, 0, 1)
    if r != 0 or not os.path.exists(path):
        print("   !! save failed (%s): %s" % (r, path))
    return r


def set_color(model, rgb):
    """零件颜色 rgb 0..1（必须以双精度数组传给 COM，否则数值会错位）"""
    vals = [float(rgb[0]), float(rgb[1]), float(rgb[2]), 0.6, 0.8, 0.3, 0.3, 0.0, 0.0]
    model.Extension.SetMaterialPropertyValues(VARIANT(pythoncom.VT_ARRAY | pythoncom.VT_R8, vals), 2, NOTHING)


class Part:
    PLANES = {"front": 0, "top": 1, "right": 2}

    def __init__(self, sw, name):
        self.sw = sw
        self.name = name
        tpl = sw.GetUserPreferenceStringValue(swc.swDefaultTemplatePart)
        doc = sw.NewDocument(tpl, 0, 0, 0)
        self.m = swm.IModelDoc2(doc._oleobj_)
        self.sm = self.m.SketchManager
        self.fm = self.m.FeatureManager
        self.sm.AddToDB = True              # 画草图不受捕捉影响
        self.sm.DisplayWhenAdded = False
        self.planes = []
        f = self.m.FirstFeature()
        while f is not None:
            f = swm.IFeature(f._oleobj_)
            if f.GetTypeName2() == "RefPlane":
                self.planes.append(f)
            f = f.GetNextFeature()
        self.plane_name = None

    # ---------------------------------------------------------------- 草图
    def sketch(self, plane):
        self.m.ClearSelection2(True)
        self.planes[self.PLANES[plane]].Select2(False, 0)
        self.sm.InsertSketch(True)
        self.plane_name = plane

    def end_sketch(self):
        self.sm.InsertSketch(True)

    def poly(self, pts):
        n = len(pts)
        for i in range(n):
            a, b = pts[i], pts[(i + 1) % n]
            self.sm.CreateLine(a[0] * MM, a[1] * MM, 0, b[0] * MM, b[1] * MM, 0)

    def rect(self, x0, y0, x1, y1):
        self.poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])

    def circle(self, x, y, d):
        self.sm.CreateCircleByRadius(x * MM, y * MM, 0, d / 2 * MM)

    def slot(self, x0, y0, x1, y1, w):
        """两端半圆的长圆孔，中心线 (x0,y0)-(x1,y1)"""
        r = w / 2
        L = math.hypot(x1 - x0, y1 - y0)
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        nx, ny = -uy * r, ux * r
        self.sm.CreateLine((x0 + nx) * MM, (y0 + ny) * MM, 0, (x1 + nx) * MM, (y1 + ny) * MM, 0)
        self.sm.CreateLine((x0 - nx) * MM, (y0 - ny) * MM, 0, (x1 - nx) * MM, (y1 - ny) * MM, 0)
        self.sm.CreateArc(x1 * MM, y1 * MM, 0, (x1 + nx) * MM, (y1 + ny) * MM, 0, (x1 - nx) * MM, (y1 - ny) * MM, 0, -1)
        self.sm.CreateArc(x0 * MM, y0 * MM, 0, (x0 - nx) * MM, (y0 - ny) * MM, 0, (x0 + nx) * MM, (y0 + ny) * MM, 0, -1)

    def rounded_poly(self, pts, r):
        """多边形 + 每个角倒圆角 r（凸多边形，逆时针）"""
        n = len(pts)
        segs = []
        for i in range(n):
            p0, p1, p2 = pts[i - 1], pts[i], pts[(i + 1) % n]
            a = (p0[0] - p1[0], p0[1] - p1[1])
            b = (p2[0] - p1[0], p2[1] - p1[1])
            la, lb = math.hypot(*a), math.hypot(*b)
            a, b = (a[0] / la, a[1] / la), (b[0] / lb, b[1] / lb)
            ang = math.acos(max(-1, min(1, a[0] * b[0] + a[1] * b[1])))
            t = r / math.tan(ang / 2)
            pa = (p1[0] + a[0] * t, p1[1] + a[1] * t)
            pb = (p1[0] + b[0] * t, p1[1] + b[1] * t)
            bis = (a[0] + b[0], a[1] + b[1])
            lbis = math.hypot(*bis)
            dc = r / math.sin(ang / 2)
            c = (p1[0] + bis[0] / lbis * dc, p1[1] + bis[1] / lbis * dc)
            segs.append((pa, pb, c))
        for i in range(n):
            pa, pb, c = segs[i]
            cross = (pa[0] - c[0]) * (pb[1] - c[1]) - (pa[1] - c[1]) * (pb[0] - c[0])
            self.sm.CreateArc(c[0] * MM, c[1] * MM, 0, pa[0] * MM, pa[1] * MM, 0, pb[0] * MM, pb[1] * MM, 0, 1 if cross > 0 else -1)
            nb = segs[(i + 1) % n][0]
            self.sm.CreateLine(pb[0] * MM, pb[1] * MM, 0, nb[0] * MM, nb[1] * MM, 0)

    def centerline(self, x0, y0, x1, y1):
        self.sm.CreateCenterLine(x0 * MM, y0 * MM, 0, x1 * MM, y1 * MM, 0)

    def arc(self, xc, yc, x0, y0, x1, y1, direction):
        self.sm.CreateArc(xc * MM, yc * MM, 0, x0 * MM, y0 * MM, 0, x1 * MM, y1 * MM, 0, direction)

    def line(self, x0, y0, x1, y1):
        self.sm.CreateLine(x0 * MM, y0 * MM, 0, x1 * MM, y1 * MM, 0)

    # ---------------------------------------------------------------- 特征
    def extrude(self, start, depth, flip=False, merge=True):
        """把当前草图拉伸：从基准面偏移 start(mm) 处开始，沿面法向拉伸 depth(mm)；
        flip=True 表示沿负法向（start 也取负方向）"""
        self.sm.InsertSketch(True)       # 退出草图（草图保持选中）
        sk = self.m.SelectionManager
        T0 = 3 if abs(start) > 1e-9 else 0   # swStartOffset / swStartSketchPlane
        f = self.fm.FeatureExtrusion2(True, False, flip, 0, 0, depth * MM, 0.0, False, False, False, False,
                                      0.0, 0.0, False, False, False, False, merge, True, True,
                                      T0, abs(start) * MM, flip)
        if f is None:
            raise RuntimeError("extrude failed in %s" % self.name)
        return f

    def revolve(self, merge=True):
        self.sm.InsertSketch(True)
        f = self.fm.FeatureRevolve2(True, True, False, False, False, False, 0, 0, 2 * math.pi, 0.0,
                                    False, False, 0.0, 0.0, 0, 0.0, 0.0, merge, True, True)
        if f is None:
            raise RuntimeError("revolve failed in %s" % self.name)
        return f

    def color(self, rgb):
        """给零件上色 rgb 0..1"""
        set_color(self.m, rgb)

    def bbox(self):
        p = swm.IPartDoc(self.m._oleobj_)
        bodies = p.GetBodies2(0, True)
        out = None
        for b in bodies or []:
            bb = swm.IBody2(b._oleobj_).GetBodyBox()
            if out is None:
                out = list(bb)
            else:
                out = [min(out[0], bb[0]), min(out[1], bb[1]), min(out[2], bb[2]),
                       max(out[3], bb[3]), max(out[4], bb[4]), max(out[5], bb[5])]
        if out is None:
            return None
        # 转回整车坐标 mm：x = X, y = -Z, z = Y
        X0, Y0, Z0, X1, Y1, Z1 = [v / MM for v in out]
        return (X0, -Z1, Y0, X1, -Z0, Y1)

    def volume(self):
        mp = self.m.Extension.CreateMassProperty()
        return mp.Volume / (MM ** 3) if mp is not None else 0.0

    def nbodies(self):
        p = swm.IPartDoc(self.m._oleobj_)
        b = p.GetBodies2(0, True)
        return len(b) if b else 0

    def save(self, folder, step=True, stl=False):
        os.makedirs(folder, exist_ok=True)
        self.m.ViewZoomtofit2()
        base = os.path.join(folder, self.name)
        ok = save_as(self.m, base + ".SLDPRT")
        if step:
            save_as(self.m, base + ".STEP")
        if stl:
            save_as(self.m, base + ".STL")
        return ok

    def close(self):
        self.sw.CloseDoc(self.m.GetTitle())
