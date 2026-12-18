"""PCB 核心：元件摆放、栅格自动布线(A*)、铺铜、栅格化 DRC / 连通性检查。

单位 mm，板子坐标原点在左下角，y 向上。只依赖 numpy + opencv。
设计规则（远高于嘉立创普通工艺能力 0.1mm 线宽/间距）：
  走线/间距 >= 0.2mm，信号线 0.3mm，过孔 0.6/0.3mm，铺铜间距 0.3mm，板边 0.3mm
"""
import heapq
import math
from dataclasses import dataclass, field

import cv2
import numpy as np

GRID = 0.127        # 布线栅格 5mil，2.54 的整数分之一，插件脚正好落在格点上
RES = 0.05          # 布线障碍栅格分辨率
FRES = 0.025        # 铺铜/DRC 栅格分辨率
CLR = 0.2           # 走线间距
POUR_CLR = 0.3      # 铺铜到其它网络
EDGE_CLR = 0.3      # 铜到板边
VIA_D, VIA_DRILL = 0.6, 0.3
SHIFT = 4           # cv2 亚像素位数


@dataclass
class PadInst:
    comp: object
    num: str
    x: float
    y: float
    w: float
    h: float
    shape: str
    drill: float
    layers: tuple
    net: str
    paste: bool = True


@dataclass
class Track:
    layer: str
    width: float
    pts: list
    net: str


@dataclass
class Via:
    x: float
    y: float
    net: str
    d: float = VIA_D
    drill: float = VIA_DRILL


class Comp:
    def __init__(self, ref, fp, x, y, rot=0, side="F", value="", nets=None, lcsc="", desc="", smt=None, mpn=""):
        self.ref, self.fp, self.x, self.y, self.rot, self.side = ref, fp, x, y, rot % 360, side
        self.value, self.lcsc, self.desc, self.mpn = value, lcsc, desc, mpn
        self.nets = dict(nets or {})
        has_tht = any(p.drill > 0 for p in fp.pads)
        self.smt = (not has_tht) if smt is None else smt

    def xf(self, x, y):
        """封装坐标 -> 板子坐标"""
        if self.side == "B":
            x = -x
        a = math.radians(self.rot)
        c, s = round(math.cos(a), 12), round(math.sin(a), 12)
        return self.x + x * c - y * s, self.y + x * s + y * c

    def pad_insts(self):
        out = []
        swap = self.rot in (90, 270)
        for p in self.fp.pads:
            X, Y = self.xf(p.x, p.y)
            w, h = (p.h, p.w) if swap else (p.w, p.h)
            layers = ("F", "B") if p.drill > 0 else (self.side,)
            out.append(PadInst(self, p.num, X, Y, w, h, p.shape, p.drill, layers, self.nets.get(p.num, ""), p.paste))
        return out


class Board:
    def __init__(self, name, w, h, corner=2.0):
        self.name, self.W, self.H, self.corner = name, w, h, corner
        self.comps = []
        self.tracks = []
        self.vias = []
        self.net_width = {}
        self.default_width = 0.3
        self.texts = []          # 板上丝印文字 (x, y, text, height, layer)
        self.pour_layers = ("F", "B")
        self.pour_net = "GND"
        self.keepouts = []       # (x, y, r) 禁止布铜圆
        self.log = []

    # ------------------------------------------------------------ 基本数据
    def add(self, c):
        self.comps.append(c)
        return c

    def comp(self, ref):
        return next(c for c in self.comps if c.ref == ref)

    def pads(self):
        out = []
        for c in self.comps:
            out += c.pad_insts()
        return out

    def holes(self):
        out = []
        for c in self.comps:
            for (x, y, d) in c.fp.holes:
                X, Y = c.xf(x, y)
                out.append((X, Y, d))
        return out

    def nets(self):
        d = {}
        for p in self.pads():
            if p.net:
                d.setdefault(p.net, []).append(p)
        return d

    def width(self, net):
        return self.net_width.get(net, self.default_width)

    # ------------------------------------------------------------ 栅格化
    def _shape(self, res):
        return int(math.ceil(self.H / res)) + 1, int(math.ceil(self.W / res)) + 1

    @staticmethod
    def _pt(x, y, res):
        k = 1 << SHIFT
        return (int(round((x / res - 0.5) * k)), int(round((y / res - 0.5) * k)))

    def draw_pad(self, img, p, val, res, grow=0.0):
        k = 1 << SHIFT
        if p.shape == "circle":
            r = max(p.w, p.h) / 2 + grow
            cv2.circle(img, self._pt(p.x, p.y, res), int(round(r / res * k)), val, -1, cv2.LINE_8, SHIFT)
            return
        hw, hh = p.w / 2 + grow, p.h / 2 + grow
        if p.shape == "oval":
            r = min(hw, hh)
            if hw > hh:
                a, b = (p.x - hw + r, p.y), (p.x + hw - r, p.y)
            else:
                a, b = (p.x, p.y - hh + r), (p.x, p.y + hh - r)
            self.draw_seg(img, a, b, 2 * r, val, res)
            return
        pts = np.array([self._pt(p.x - hw, p.y - hh, res), self._pt(p.x + hw, p.y - hh, res),
                        self._pt(p.x + hw, p.y + hh, res), self._pt(p.x - hw, p.y + hh, res)], np.int32)
        cv2.fillPoly(img, [pts], val, cv2.LINE_8, SHIFT)

    def draw_seg(self, img, a, b, w, val, res):
        k = 1 << SHIFT
        r = w / 2
        cv2.circle(img, self._pt(a[0], a[1], res), int(round(r / res * k)), val, -1, cv2.LINE_8, SHIFT)
        cv2.circle(img, self._pt(b[0], b[1], res), int(round(r / res * k)), val, -1, cv2.LINE_8, SHIFT)
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy)
        if L < 1e-9:
            return
        nx, ny = -dy / L * r, dx / L * r
        pts = np.array([self._pt(a[0] + nx, a[1] + ny, res), self._pt(b[0] + nx, b[1] + ny, res),
                        self._pt(b[0] - nx, b[1] - ny, res), self._pt(a[0] - nx, a[1] - ny, res)], np.int32)
        cv2.fillPoly(img, [pts], val, cv2.LINE_8, SHIFT)

    def draw_circle(self, img, x, y, r, val, res):
        k = 1 << SHIFT
        cv2.circle(img, self._pt(x, y, res), int(round(r / res * k)), val, -1, cv2.LINE_8, SHIFT)

    def netmaps(self, res, net_ids, include_pour=None):
        """每层一张 int16 图，像素值 = 网络编号（0 = 空）"""
        shp = self._shape(res)
        maps = {L: np.zeros(shp, np.int16) for L in ("F", "B")}
        for p in self.pads():
            v = net_ids.get(p.net, -2)
            for L in p.layers:
                self.draw_pad(maps[L], p, int(v), res)
        for t in self.tracks:
            v = net_ids.get(t.net, -2)
            for a, b in zip(t.pts[:-1], t.pts[1:]):
                self.draw_seg(maps[t.layer], a, b, t.width, int(v), res)
        for v in self.vias:
            for L in ("F", "B"):
                self.draw_circle(maps[L], v.x, v.y, v.d / 2, int(net_ids.get(v.net, -2)), res)
        return maps

    def keepout_mask(self, res, edge=EDGE_CLR - CLR, hole_grow=CLR):
        """板外 + 板边内缩 edge + 孔周围 —— 布线时当作"别的网络"处理"""
        shp = self._shape(res)
        inside = np.zeros(shp, np.uint8)
        self.draw_outline(inside, 1, res, inset=edge)
        ko = inside == 0
        m = np.zeros(shp, np.uint8)
        for (x, y, d) in self.holes():
            self.draw_circle(m, x, y, d / 2 + hole_grow, 1, res)
        for (x, y, r) in self.keepouts:
            self.draw_circle(m, x, y, r, 1, res)
        return ko | (m > 0)

    def draw_outline(self, img, val, res, inset=0.0):
        r = max(self.corner - inset, 0.01)
        x0, y0, x1, y1 = inset, inset, self.W - inset, self.H - inset
        pts = []
        for cx, cy, a0 in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)):
            for k in range(9):
                a = math.radians(a0 + k * 90 / 8)
                pts.append(self._pt(cx + r * math.cos(a), cy + r * math.sin(a), res))
        cv2.fillPoly(img, [np.array(pts, np.int32)], val, cv2.LINE_8, SHIFT)

    def outline_pts(self, n=8):
        r = self.corner
        x0, y0, x1, y1 = 0, 0, self.W, self.H
        pts = []
        for cx, cy, a0 in ((x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180), (x1 - r, y0 + r, 270)):
            for k in range(n + 1):
                a = math.radians(a0 + k * 90 / n)
                pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
        return pts

    # ------------------------------------------------------------ 自动布线
    def route(self, order=None, layer_cost_b=1.6, via_cost=18.0, verbose=True):
        nets = self.nets()
        names = [n for n in nets if len(nets[n]) >= 2]
        if order:
            names = [n for n in order if n in names] + [n for n in names if n not in order]
        ids = {n: i + 1 for i, n in enumerate(nets)}
        self.net_ids = ids
        NX, NY = int(self.W / GRID) + 1, int(self.H / GRID) + 1
        self.gNX, self.gNY = NX, NY
        maps = self.netmaps(RES, ids)
        ko = self.keepout_mask(RES)
        gx = np.clip(np.round(np.arange(NX) * GRID / RES - 0.5).astype(int), 0, maps["F"].shape[1] - 1)
        gy = np.clip(np.round(np.arange(NY) * GRID / RES - 0.5).astype(int), 0, maps["F"].shape[0] - 1)
        failed = []
        for net in names:
            nid = ids[net]
            w = self.width(net)
            need = w / 2 + CLR + 0.07
            dist = {}
            free = {}
            for L in ("F", "B"):
                foreign = ((maps[L] != 0) & (maps[L] != nid)) | ko
                d = cv2.distanceTransform((~foreign).astype(np.uint8), cv2.DIST_L2, 5) * RES
                dist[L] = d
                free[L] = d[np.ix_(gy, gx)] >= need
            via_ok = (dist["F"][np.ix_(gy, gx)] >= VIA_D / 2 + CLR + 0.07) & (dist["B"][np.ix_(gy, gx)] >= VIA_D / 2 + CLR + 0.07)
            ok = self._route_net(net, nets[net], w, dist, free, via_ok, layer_cost_b, via_cost)
            if not ok:
                failed.append(net)
                if verbose:
                    print("  !! route failed:", net)
                continue
            # 把新走线画进障碍图
            for t in self.tracks:
                if t.net == net and not getattr(t, "_drawn", False):
                    for a, b in zip(t.pts[:-1], t.pts[1:]):
                        self.draw_seg(maps[t.layer], a, b, t.width, nid, RES)
                    t._drawn = True
            for v in self.vias:
                if v.net == net and not getattr(v, "_drawn", False):
                    for L in ("F", "B"):
                        self.draw_circle(maps[L], v.x, v.y, v.d / 2, nid, RES)
                    v._drawn = True
            if verbose:
                print("  routed %-12s pads=%d" % (net, len(nets[net])))
        return failed

    def _access(self, pad, w, dist, free, radius):
        """焊盘 -> 附近可用格点（带一段直线引出线）。返回 [(cell, stub_pts, cost)]"""
        NX = self.gNX
        out = []
        ws = min(w, 0.92 * min(pad.w, pad.h)) if pad.drill == 0 else min(w, 0.9 * min(pad.w, pad.h))
        need_stub = ws / 2 + CLR + 0.03
        ix0, iy0 = int(round(pad.x / GRID)), int(round(pad.y / GRID))
        rr = int(math.ceil(radius / GRID))
        for li, L in enumerate(("F", "B")):
            if L not in pad.layers:
                continue
            d = dist[L]
            for iy in range(max(0, iy0 - rr), min(self.gNY, iy0 + rr + 1)):
                for ix in range(max(0, ix0 - rr), min(NX, ix0 + rr + 1)):
                    if not free[L][iy, ix]:
                        continue
                    gxm, gym = ix * GRID, iy * GRID
                    L2 = math.hypot(gxm - pad.x, gym - pad.y)
                    if L2 > radius:
                        continue
                    n = max(2, int(L2 / 0.04))
                    okk = True
                    for k in range(n + 1):
                        t = k / n
                        x = pad.x + (gxm - pad.x) * t
                        y = pad.y + (gym - pad.y) * t
                        if _inside_pad(pad, x, y, -0.02):
                            continue
                        px = min(max(int(x / RES), 0), d.shape[1] - 1)
                        py = min(max(int(y / RES), 0), d.shape[0] - 1)
                        if d[py, px] < need_stub:
                            okk = False
                            break
                    if okk:
                        cell = li * NX * self.gNY + iy * NX + ix
                        out.append((cell, [(pad.x, pad.y), (gxm, gym)], L2 / GRID * 1.2, ws, L))
        return out

    def _route_net(self, net, pads, w, dist, free, via_ok, bcost, vcost):
        NX, NY = self.gNX, self.gNY
        NXY = NX * NY
        radius = 1.6 if w <= 0.5 else 2.6
        # 已经用预布线（扇出）连在一起的焊盘合并成一个端点
        grp = list(range(len(pads)))

        def gf(i):
            while grp[i] != i:
                i = grp[i]
            return i
        for t in self.tracks:
            if t.net != net:
                continue
            ends = [i for i, p in enumerate(pads) if any(_inside_pad(p, x, y, 0.05) for (x, y) in (t.pts[0], t.pts[-1]))]
            for i in ends[1:]:
                grp[gf(i)] = gf(ends[0])
        acc_all = []
        for p in pads:
            a = self._access(p, w, dist, free, radius)
            if not a:
                a = self._access(p, w, dist, free, radius * 1.8)
            acc_all.append(a)
        clusters = {}
        for i in range(len(pads)):
            clusters.setdefault(gf(i), []).append(i)
        acc, cpads = [], []
        for root, members in clusters.items():
            a = [x for i in members for x in acc_all[i]]
            if not a:
                p = pads[root]
                print("    pad has no access:", p.comp.ref, p.num, net)
                if net == self.pour_net:
                    continue
                return False
            acc.append(a)
            cpads.append(pads[members[0]])
        pads = cpads
        if len(pads) < 2:
            return True
        freeb = [bytearray(free["F"].astype(np.uint8).tobytes()), bytearray(free["B"].astype(np.uint8).tobytes())]
        viab = bytearray(via_ok.astype(np.uint8).tobytes())
        # 连接顺序：从第一个焊盘开始，每次连最近的
        conn = [0]
        rest = list(range(1, len(pads)))
        tree_cells = set()
        new_tracks, new_vias = [], []
        while rest:
            best = min(rest, key=lambda j: min(math.hypot(pads[j].x - pads[i].x, pads[j].y - pads[i].y) for i in conn))
            targets = {}
            for i in conn:
                for (cell, stub, cost, ws, L) in acc[i]:
                    if cell not in targets or targets[cell][1] > cost:
                        targets[cell] = (stub, cost, ws, L)
            for c in tree_cells:
                targets[c] = (None, 0.0, 0, None)
            src = {}
            for (cell, stub, cost, ws, L) in acc[best]:
                if cell not in src or src[cell][1] > cost:
                    src[cell] = (stub, cost, ws, L)
            path = self._astar(src, targets, freeb, viab, bcost, vcost)
            if path is None:
                if net == self.pour_net:
                    # 地线允许部分失败，剩下的靠铺铜连接（DRC 会检查连通性）
                    print("    GND pad left to pour:", pads[best].comp.ref, pads[best].num)
                    rest.remove(best)
                    continue
                return False
            # 生成走线
            c0, c1 = path[0], path[-1]
            s = src[c0]
            new_tracks.append(Track(s[3], s[2], s[0], net))
            t = targets[c1]
            if t[0] is not None:
                new_tracks.append(Track(t[3], t[2], list(reversed(t[0])), net))
            segs = []
            cur_layer = c0 // NXY
            cur = [self._cxy(c0)]
            for a, b in zip(path[:-1], path[1:]):
                la, lb = a // NXY, b // NXY
                if la != lb:
                    if len(cur) >= 2:
                        segs.append((cur_layer, cur))
                    x, y = self._cxy(a)
                    new_vias.append(Via(x, y, net))
                    cur_layer = lb
                    cur = [self._cxy(b)]
                else:
                    cur.append(self._cxy(b))
            if len(cur) >= 2:
                segs.append((cur_layer, cur))
            for L, pts in segs:
                new_tracks.append(Track("FB"[L], w, _simplify(pts), net))
            tree_cells.update(path)
            conn.append(best)
            rest.remove(best)
        self.tracks += new_tracks
        self.vias += new_vias
        return True

    def _cxy(self, cell):
        NX, NY = self.gNX, self.gNY
        c = cell % (NX * NY)
        return ((c % NX) * GRID, (c // NX) * GRID)

    def _astar(self, src, targets, free, viaok, bcost, vcost, max_exp=2500000):
        NX, NY = self.gNX, self.gNY
        NXY = NX * NY
        DIRS = ((1, 0), (1, 1), (0, 1), (-1, 1), (-1, 0), (-1, -1), (0, -1), (1, -1))
        STEP = (1.0, 1.4142, 1.0, 1.4142, 1.0, 1.4142, 1.0, 1.4142)
        TURN = (0.0, 0.35, 1.6, 6.0, 50.0)
        tx = [(c % NXY) % NX for c in targets]
        ty = [(c % NXY) // NX for c in targets]
        bx0, bx1, by0, by1 = min(tx), max(tx), min(ty), max(ty)

        def h(ix, iy):
            dx = bx0 - ix if ix < bx0 else (ix - bx1 if ix > bx1 else 0)
            dy = by0 - iy if iy < by0 else (iy - by1 if iy > by1 else 0)
            return max(dx, dy) + 0.4142 * min(dx, dy)

        g = {}
        came = {}
        heap = []
        for c, (stub, cost, ws, L) in src.items():
            k = c * 9 + 8
            g[k] = cost
            came[k] = None
            cc = c % NXY
            heapq.heappush(heap, (cost + h(cc % NX, cc // NX), cost, k))
        lfac = (1.0, bcost)
        exp = 0
        tset = targets
        while heap:
            f, gc, k = heapq.heappop(heap)
            if gc > g.get(k, 1e18) + 1e-9:
                continue
            c, d = divmod(k, 9)
            if c in tset:
                # 回溯
                path = []
                while k is not None:
                    path.append(k // 9)
                    k = came[k]
                path.reverse()
                out = [path[0]]
                for q in path[1:]:
                    if q != out[-1]:
                        out.append(q)
                return out
            exp += 1
            if exp > max_exp:
                return None
            layer = c // NXY
            cc = c - layer * NXY
            iy, ix = divmod(cc, NX)
            fr = free[layer]
            lf = lfac[layer]
            for nd in range(8):
                dx, dy = DIRS[nd]
                nx, ny = ix + dx, iy + dy
                if nx < 0 or ny < 0 or nx >= NX or ny >= NY:
                    continue
                ncc = ny * NX + nx
                if not fr[ncc]:
                    continue
                if dx and dy and not (fr[iy * NX + nx] and fr[ny * NX + ix]):
                    continue
                if d == 8:
                    tp = 0.0
                else:
                    dd = abs(nd - d)
                    tp = TURN[min(dd, 8 - dd)]
                ng = gc + STEP[nd] * lf + tp
                nk = (layer * NXY + ncc) * 9 + nd
                if ng < g.get(nk, 1e18):
                    g[nk] = ng
                    came[nk] = k
                    heapq.heappush(heap, (ng + h(nx, ny), ng, nk))
            if viaok[cc]:
                nl = 1 - layer
                if free[nl][cc]:
                    ng = gc + vcost
                    nk = (nl * NXY + cc) * 9 + 8
                    if ng < g.get(nk, 1e18):
                        g[nk] = ng
                        came[nk] = k
                        heapq.heappush(heap, (ng + h(ix, iy), ng, nk))
        return None

    # ------------------------------------------------------------ 铺铜
    def compute_pour(self):
        """返回 {layer: bool 图}（FRES 分辨率），GND 铺铜，插件 GND 焊盘做十字花焊盘"""
        nets = self.nets()
        ids = {n: i + 1 for i, n in enumerate(nets)}
        gid = ids.get(self.pour_net, -99)
        maps = self.netmaps(FRES, ids)
        shp = maps["F"].shape
        inside = np.zeros(shp, np.uint8)
        self.draw_outline(inside, 1, FRES, inset=0.4)
        holes = np.zeros(shp, np.uint8)
        for (x, y, d) in self.holes():
            self.draw_circle(holes, x, y, d / 2 + 0.4, 1, FRES)
        for (x, y, r) in self.keepouts:
            self.draw_circle(holes, x, y, r, 1, FRES)
        rk = int(round(POUR_CLR / FRES))
        ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * rk + 1, 2 * rk + 1))
        pours = {}
        for L in self.pour_layers:
            foreign = ((maps[L] != 0) & (maps[L] != gid)).astype(np.uint8)
            fdil = cv2.dilate(foreign, ker)
            area = (inside > 0) & (fdil == 0) & (holes == 0)
            # 插件 GND 焊盘的十字花（热焊盘）
            th = np.zeros(shp, np.uint8)
            spokes = np.zeros(shp, np.uint8)
            for p in self.pads():
                if p.net == self.pour_net and p.drill > 0 and L in p.layers:
                    self.draw_pad(th, p, 1, FRES, grow=0.3)
                    r = max(p.w, p.h) / 2 + 0.5
                    self.draw_seg(spokes, (p.x - r, p.y), (p.x + r, p.y), 0.5, 1, FRES)
                    self.draw_seg(spokes, (p.x, p.y - r), (p.x, p.y + r), 0.5, 1, FRES)
            own = np.zeros(shp, np.uint8)
            for p in self.pads():
                if p.net == self.pour_net and p.drill > 0 and L in p.layers:
                    self.draw_pad(own, p, 1, FRES)
            ring = (th > 0) & (own == 0) & (spokes == 0)
            area &= ~ring
            # 去掉太细的铜皮（最小宽度 0.3mm）
            ro = int(round(0.15 / FRES))
            k2 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * ro + 1, 2 * ro + 1))
            a8 = cv2.morphologyEx(area.astype(np.uint8), cv2.MORPH_OPEN, k2)
            # 只保留和 GND 铜相连的铜皮（去孤岛）
            gnd_cu = (maps[L] == gid)
            merged = ((a8 > 0) | gnd_cu).astype(np.uint8)
            n, lab = cv2.connectedComponents(merged, connectivity=8)
            keep = np.zeros(n, bool)
            keep[np.unique(lab[gnd_cu])] = True
            keep[0] = False
            pours[L] = keep[lab] & (a8 > 0)
        self._pour = pours
        return pours

    # ------------------------------------------------------------ DRC
    def drc(self, min_clr=CLR - 0.03):
        """栅格化检查：不同网络间距、短路、板边距离、每个网络是否完全连通"""
        nets = self.nets()
        ids = {n: i + 1 for i, n in enumerate(nets)}
        names = {v: k for k, v in ids.items()}
        maps = self.netmaps(FRES, ids)
        gid = ids.get(self.pour_net)
        pours = getattr(self, "_pour", None) or self.compute_pour()
        errors = []
        for L in ("F", "B"):
            if L in pours and gid:
                m = maps[L]
                m[(pours[L]) & (m == 0)] = gid
        # 1) 短路：逐网络重画，看是否覆盖到别的网络
        for L in ("F", "B"):
            m = maps[L]
            for net, nid in ids.items():
                one = np.zeros(m.shape, np.uint8)
                for p in nets[net]:
                    if L in p.layers:
                        self.draw_pad(one, p, 1, FRES)
                for t in self.tracks:
                    if t.net == net and t.layer == L:
                        for a, b in zip(t.pts[:-1], t.pts[1:]):
                            self.draw_seg(one, a, b, t.width, 1, FRES)
                bad = (one > 0) & (m != nid) & (m != 0)
                if bad.any():
                    others = set(np.unique(m[bad]).tolist())
                    errors.append("SHORT %s layer %s with %s" % (net, L, [names.get(o, o) for o in others]))
        # 2) 间距：每个网络到其它铜的最小距离
        min_seen = 99.0
        for L in ("F", "B"):
            m = maps[L]
            for nid in np.unique(m):
                if nid <= 0:
                    continue
                mine = m == nid
                ys, xs = np.nonzero(mine)
                pad = int(1.0 / FRES)
                y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, m.shape[0])
                x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, m.shape[1])
                sub = m[y0:y1, x0:x1]
                other = (sub != 0) & (sub != nid)
                if not other.any():
                    continue
                d = cv2.distanceTransform((~other).astype(np.uint8), cv2.DIST_L2, 5) * FRES
                dm = d[mine[y0:y1, x0:x1]].min() - FRES   # 栅格误差修正
                min_seen = min(min_seen, dm)
                if dm < min_clr:
                    k = np.argmin(np.where(mine[y0:y1, x0:x1], d, 99))
                    yy, xx = divmod(k, x1 - x0)
                    errors.append("CLEARANCE %.3fmm net %s layer %s near (%.2f, %.2f)" %
                                  (dm, names.get(nid, nid), L, (x0 + xx + 0.5) * FRES, (y0 + yy + 0.5) * FRES))
        # 3) 板边
        inside = np.zeros(maps["F"].shape, np.uint8)
        self.draw_outline(inside, 1, FRES, inset=EDGE_CLR - 0.05)
        for L in ("F", "B"):
            if ((maps[L] != 0) & (inside == 0)).any():
                errors.append("EDGE clearance violated on layer %s" % L)
        # 4) 连通性
        unconnected = self.connectivity(maps, ids)
        errors += unconnected
        self.min_clearance = min_seen
        return errors

    def connectivity(self, maps, ids):
        errs = []
        labs = {}
        offs = {}
        total = 0
        for L in ("F", "B"):
            n, lab = cv2.connectedComponents((maps[L] > 0).astype(np.uint8), connectivity=8)
            labs[L] = lab
            offs[L] = total
            total += n
        parent = list(range(total))

        def find(a):
            while parent[a] != a:
                parent[a] = parent[parent[a]]
                a = parent[a]
            return a

        def union(a, b):
            ra, rb = find(a), find(b)
            if ra != rb:
                parent[ra] = rb

        def lab_at(L, x, y):
            px = min(max(int(x / FRES), 0), labs[L].shape[1] - 1)
            py = min(max(int(y / FRES), 0), labs[L].shape[0] - 1)
            return offs[L] + labs[L][py, px]

        for p in self.pads():
            if p.drill > 0:
                union(lab_at("F", p.x, p.y), lab_at("B", p.x, p.y))
        for v in self.vias:
            union(lab_at("F", v.x, v.y), lab_at("B", v.x, v.y))
        for net, pads in self.nets().items():
            if len(pads) < 2:
                continue
            roots = set()
            for p in pads:
                roots.add(find(lab_at(p.layers[0], p.x, p.y)))
            if len(roots) > 1:
                errs.append("UNCONNECTED net %s (%d islands)" % (net, len(roots)))
        return errs


def _inside_pad(p, x, y, grow=0.0):
    if p.shape == "circle":
        return math.hypot(x - p.x, y - p.y) <= max(p.w, p.h) / 2 + grow
    return abs(x - p.x) <= p.w / 2 + grow and abs(y - p.y) <= p.h / 2 + grow


def _simplify(pts):
    """去掉共线中间点"""
    if len(pts) <= 2:
        return pts
    out = [pts[0]]
    for i in range(1, len(pts) - 1):
        ax, ay = out[-1]
        bx, by = pts[i]
        cx, cy = pts[i + 1]
        if abs((bx - ax) * (cy - by) - (by - ay) * (cx - bx)) > 1e-9:
            out.append(pts[i])
    out.append(pts[-1])
    return out
