"""封装库（单位 mm，y 轴向上，原点在封装中心）。

尺寸来源：
  TB6612FNG    Toshiba SSOP24-P-300-0.65A（焊盘同 KiCad SSOP-24_5.3x8.2mm_P0.65mm）
  AMS1117      SOT-223（同 KiCad SOT-223-3_TabPin2）
  TCRT5000     Vishay 83760 规格书 "Footprint Top View"：引脚 5.5 x 2.54，Ø1 孔；两个 Ø2.5 卡扣孔
  0805/SOT-23  IPC 手焊加大焊盘
"""
from dataclasses import dataclass, field
from typing import List, Tuple


@dataclass
class Pad:
    num: str
    x: float
    y: float
    shape: str          # rect / circle / oval / roundrect
    w: float
    h: float
    drill: float = 0.0  # 0 = 贴片焊盘
    paste: bool = True


@dataclass
class Footprint:
    name: str                       # 封装名（导出 KiCad 用）
    pads: List[Pad]
    silk: list = field(default_factory=list)    # ('line',x1,y1,x2,y2) ('circle',x,y,r) ('text',x,y,s,h)
    holes: List[Tuple[float, float, float]] = field(default_factory=list)  # 非金属化孔 (x,y,d)
    body: Tuple[float, float, float, float] = (0, 0, 0, 0)   # 器件外形 (xmin,ymin,xmax,ymax)，用于预览/3D
    height: float = 1.0             # 器件高度 mm（3D 用）
    ref_at: Tuple[float, float] = (0.0, 0.0)


def _box(x0, y0, x1, y1):
    return [('line', x0, y0, x1, y0), ('line', x1, y0, x1, y1),
            ('line', x1, y1, x0, y1), ('line', x0, y1, x0, y0)]


# ---------------------------------------------------------------- 贴片阻容
def chip0805(kind="R"):
    pads = [Pad("1", -1.0, 0, "roundrect", 1.2, 1.4), Pad("2", 1.0, 0, "roundrect", 1.2, 1.4)]
    silk = [('line', -0.25, 0.85, 0.25, 0.85), ('line', -0.25, -0.85, 0.25, -0.85)]
    name = {"R": "R_0805_2012Metric", "C": "C_0805_2012Metric"}[kind]
    return Footprint(name, pads, silk, body=(-1.0, -0.625, 1.0, 0.625), height=0.6, ref_at=(0, 1.6))


def led0805():
    """引脚1 = 阴极 K（丝印竖线标阴极）"""
    pads = [Pad("1", -1.0, 0, "roundrect", 1.2, 1.4), Pad("2", 1.0, 0, "roundrect", 1.2, 1.4)]
    silk = [('line', -2.0, 0.9, 1.2, 0.9), ('line', -2.0, -0.9, 1.2, -0.9), ('line', -2.0, 0.9, -2.0, -0.9)]
    return Footprint("LED_0805_2012Metric", pads, silk, body=(-1.0, -0.625, 1.0, 0.625), height=0.8, ref_at=(0, 1.7))


def fuse1812():
    pads = [Pad("1", -2.2, 0, "roundrect", 1.5, 3.4), Pad("2", 2.2, 0, "roundrect", 1.5, 3.4)]
    silk = [('line', -1.1, 1.9, 1.1, 1.9), ('line', -1.1, -1.9, 1.1, -1.9)]
    return Footprint("Fuse_1812_4532Metric", pads, silk, body=(-2.25, -1.6, 2.25, 1.6), height=1.0, ref_at=(0, 2.7))


def sot23():
    """1 = B/G, 2 = E/S, 3 = C/D（标准 SOT-23 三脚）"""
    pads = [Pad("1", -1.15, 0.95, "roundrect", 1.4, 0.6),
            Pad("2", -1.15, -0.95, "roundrect", 1.4, 0.6),
            Pad("3", 1.15, 0, "roundrect", 1.4, 0.6)]
    silk = [('line', -0.7, 1.6, 0.7, 1.6), ('line', 0.7, 1.6, 0.7, 0.55),
            ('line', -0.7, -1.6, 0.7, -1.6), ('line', 0.7, -1.6, 0.7, -0.55)]
    return Footprint("SOT-23", pads, silk, body=(-0.65, -1.45, 0.65, 1.45), height=1.1, ref_at=(0, 2.4))


def sot223():
    """AMS1117：1 = GND, 2 = VOUT(含散热片), 3 = VIN"""
    pads = [Pad("1", -2.3, -3.15, "rect", 1.4, 2.0),
            Pad("2", 0.0, -3.15, "rect", 1.4, 2.0),
            Pad("3", 2.3, -3.15, "rect", 1.4, 2.0),
            Pad("2", 0.0, 3.15, "rect", 3.6, 2.0)]
    silk = _box(-3.4, -1.85, 3.4, 1.85)
    return Footprint("SOT-223-3_TabPin2", pads, silk, body=(-3.25, -1.75, 3.25, 1.75), height=1.8, ref_at=(0, 5.0))


def ssop24():
    """TB6612FNG：1~12 在左边自上而下，13~24 在右边自下而上"""
    pads = []
    for k in range(1, 13):
        pads.append(Pad(str(k), -3.6, (6.5 - k) * 0.65, "roundrect", 1.75, 0.45))
    for k in range(13, 25):
        pads.append(Pad(str(k), 3.6, (k - 18.5) * 0.65, "roundrect", 1.75, 0.45))
    silk = [('line', -2.4, 4.3, 2.4, 4.3), ('line', -2.4, -4.3, 2.4, -4.3),
            ('circle', -4.4, 4.5, 0.25)]
    return Footprint("SSOP-24_5.3x8.2mm_P0.65mm", pads, silk, body=(-2.65, -3.9, 2.65, 3.9), height=1.6, ref_at=(0, 5.2))


# ---------------------------------------------------------------- 插件
def header(n, rows=1, pitch=2.54, female=False, row_pitch=2.54, labels=None):
    """排针/排母，引脚1在左上（x 方向排列）。2 排时奇数在上排、偶数在下排（与牛角座一致）"""
    pads = []
    for i in range(n):
        for r in range(rows):
            num = i * rows + r + 1
            x = (i - (n - 1) / 2) * pitch
            y = ((rows - 1) / 2 - r) * row_pitch
            shape = "rect" if num == 1 else "circle"
            pads.append(Pad(str(num), x, y, shape, 1.6, 1.6, drill=1.0))
    w = n * pitch / 2
    h = rows * row_pitch / 2
    silk = _box(-w, -h, w, h)
    name = ("PinSocket" if female else "PinHeader") + "_%dx%02d_P2.54mm_Vertical" % (rows, n)
    fp = Footprint(name, pads, silk, body=(-w, -h, w, h), height=8.5 if female else 8.5, ref_at=(0, h + 1.2))
    if labels:
        for i, t in enumerate(labels):
            x = (i - (n - 1) / 2) * pitch
            fp.silk.append(('text', x, -h - 1.0, t, 0.8))
    return fp


def box_header_2x6():
    """2x6 简易牛角座 IDC（DC3-12P）。奇数脚一排、偶数脚一排，缺口在奇数脚一侧"""
    pads = []
    for i in range(6):
        for r in range(2):
            num = i * 2 + r + 1
            x = (i - 2.5) * 2.54
            y = 1.27 if r == 0 else -1.27
            pads.append(Pad(str(num), x, y, "rect" if num == 1 else "circle", 1.6, 1.6, drill=1.0))
    L, W = 22.9 / 2, 8.9 / 2
    silk = _box(-L, -W, L, W) + [('line', -2.2, W, -2.2, W - 1.0), ('line', 2.2, W, 2.2, W - 1.0),
                                 ('line', -2.2, W - 1.0, 2.2, W - 1.0)]
    return Footprint("IDC-Header_2x06_P2.54mm_Vertical", pads, silk, body=(-L, -W, L, W), height=9.0, ref_at=(0, W + 1.2))


def kf301_2p():
    """KF301-2P 5.08mm 螺丝接线端子，进线口朝 -y"""
    pads = [Pad("1", -2.54, 0, "rect", 2.4, 2.4, drill=1.3), Pad("2", 2.54, 0, "circle", 2.4, 2.4, drill=1.3)]
    silk = _box(-5.1, -4.1, 5.1, 3.4) + [('line', -5.1, -2.6, 5.1, -2.6)]
    return Footprint("TerminalBlock_KF301-2P_P5.08mm", pads, silk, body=(-5.08, -4.0, 5.08, 3.3), height=10.0, ref_at=(0, 4.4))


def tact6x6():
    """6x6 轻触开关（插件）。对角两脚接线：无论内部哪两脚相连，对角线一定是开关的两端"""
    pads = [Pad("1", -3.25, 2.25, "circle", 1.8, 1.8, drill=1.0),
            Pad("2", 3.25, -2.25, "circle", 1.8, 1.8, drill=1.0),
            Pad("3", 3.25, 2.25, "circle", 1.8, 1.8, drill=1.0),
            Pad("4", -3.25, -2.25, "circle", 1.8, 1.8, drill=1.0)]
    silk = _box(-3.0, -3.0, 3.0, 3.0) + [('circle', 0, 0, 1.7)]
    return Footprint("SW_PUSH_6mm", pads, silk, body=(-3, -3, 3, 3), height=5.0, ref_at=(0, 4.0))


def buzzer12():
    """12mm 有源蜂鸣器，脚距 7.6，1 = +"""
    pads = [Pad("1", -3.8, 0, "rect", 1.8, 1.8, drill=1.0), Pad("2", 3.8, 0, "circle", 1.8, 1.8, drill=1.0)]
    silk = [('circle', 0, 0, 6.1), ('text', -3.8, 2.2, "+", 1.0)]
    return Footprint("Buzzer_12x9.5RM7.6", pads, silk, body=(-6, -6, 6, 6), height=9.5, ref_at=(0, 7.2))


def cap_radial(d=6.3, pitch=2.5):
    """电解电容，1 = 正极（方焊盘）"""
    pads = [Pad("1", -pitch / 2, 0, "rect", 1.6, 1.6, drill=0.9), Pad("2", pitch / 2, 0, "circle", 1.6, 1.6, drill=0.9)]
    silk = [('circle', 0, 0, d / 2 + 0.15), ('text', -pitch / 2 - 1.5, 1.6, "+", 1.0)]
    return Footprint("CP_Radial_D%.1fmm_P%.2fmm" % (d, pitch), pads, silk, body=(-d / 2, -d / 2, d / 2, d / 2), height=11.0, ref_at=(0, d / 2 + 1.0))


def tcrt5000():
    """Vishay 规格书顶视图：C 左上，A 右上，E 左下，K(Cath) 右下；中间两个 Ø2.5 卡扣孔"""
    pads = [Pad("C", -2.75, 1.27, "circle", 1.8, 1.8, drill=1.0),
            Pad("A", 2.75, 1.27, "rect", 1.8, 1.8, drill=1.0),
            Pad("E", -2.75, -1.27, "circle", 1.8, 1.8, drill=1.0),
            Pad("K", 2.75, -1.27, "circle", 1.8, 1.8, drill=1.0)]
    holes = [(0.0, 1.9, 2.5), (0.0, -1.9, 2.5)]
    silk = _box(-5.25, -3.05, 5.25, 3.05)
    return Footprint("Vishay_TCRT5000", pads, silk, holes=holes, body=(-5.1, -2.9, 5.1, 2.9), height=7.0, ref_at=(0, 4.0))


def mounting_hole(d=3.2):
    return Footprint("MountingHole_3.2mm_M3", [], [('circle', 0, 0, 3.0)], holes=[(0, 0, d)], body=(0, 0, 0, 0), height=0)


# 蓝色核心板（Blue Pill）引脚：自身坐标系 USB 在 -x 端；B 排在 +y，A 排在 -y；两排间距 15.24
BLUEPILL_ROW_A = ["VB", "C13", "C14", "C15", "A0", "A1", "A2", "A3", "A4", "A5", "A6", "A7",
                  "B0", "B1", "B10", "B11", "R", "3V3", "G", "G"]
BLUEPILL_ROW_B = ["B12", "B13", "B14", "B15", "A8", "A9", "A10", "A11", "A12", "A15", "B3", "B4",
                  "B5", "B6", "B7", "B8", "B9", "5V", "G", "3V3"]


def bluepill_socket():
    """两条 1x20 排母，间距 600mil。焊盘名 = 'A:A0' / 'B:B12' 这种形式（排:信号）"""
    pads = []
    for i in range(20):
        x = (i - 9.5) * 2.54
        pads.append(Pad("A%d" % (i + 1), x, -7.62, "rect" if i == 0 else "circle", 1.6, 1.6, drill=1.0))
        pads.append(Pad("B%d" % (i + 1), x, 7.62, "rect" if i == 0 else "circle", 1.6, 1.6, drill=1.0))
    L, W = 26.5, 11.4
    silk = _box(-25.4, -8.9, 25.4, -6.35) + _box(-25.4, 6.35, 25.4, 8.9)
    silk += [('line', -L, -W, -L, W), ('line', -L, W, L, W), ('line', L, W, L, -W), ('line', L, -W, -L, -W)]
    silk += [('text', -21.0, 0.0, "USB", 1.2), ('text', 3.0, 0.0, "STM32 BLUE PILL", 1.2)]
    for i, s in enumerate(BLUEPILL_ROW_A):
        silk.append(('text', (i - 9.5) * 2.54, -5.2, s, 0.7))
    for i, s in enumerate(BLUEPILL_ROW_B):
        silk.append(('text', (i - 9.5) * 2.54, 5.2, s, 0.7))
    return Footprint("BluePill_Socket_2x1x20_600mil", pads, silk, body=(-26.5, -11.4, 26.5, 11.4), height=8.5, ref_at=(0, 12.4))


def via_pad():
    """扇出过孔（当作一个焊盘参与布线，BOM 里不出现）"""
    return Footprint("ViaPad_0.6_0.3", [Pad("1", 0, 0, "circle", 0.6, 0.6, drill=0.3, paste=False)], [], body=(0, 0, 0, 0), height=0)
