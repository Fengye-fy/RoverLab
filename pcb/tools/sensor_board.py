"""循迹传感器板 88.9 x 27.94 mm：7 路 TCRT5000 装在背面（朝地面），电阻/接插件在正面。

X 横向（S1 在左），Y 朝车头。传感器中心线 Y = 17.78，间距 12.7 mm。
安装孔（M3）：(12.7, 7.62) (76.2, 7.62)，对应 3D 底盘车头下方的两个凸台。
"""
import fp
from core import Board, Comp

BOARD_W, BOARD_H = 88.9, 27.94
PITCH = 12.7
ROW_Y = 17.78
MOUNT_HOLES = [(12.7, 7.62), (76.2, 7.62)]
R0805, C0805 = fp.chip0805("R"), fp.chip0805("C")


def sensor_x(i):
    return 6.35 + PITCH * i


def build():
    b = Board("LineCar-Sensor", BOARD_W, BOARD_H, corner=2.0)
    A = b.add
    for i in range(7):
        c = sensor_x(i)
        n = i + 1
        A(Comp("U%d" % n, fp.tcrt5000(), c, ROW_Y, 270, side="B", value="TCRT5000",
               nets={"C": "S%d" % n, "A": "LA%d" % n, "E": "GND", "K": "LEDK"},
               desc="反射式红外传感器（装在背面，朝地）"))
        if i < 6:
            pl, pp = (c + 5.08, ROW_Y), (c + 7.62, ROW_Y)
        else:
            pl, pp = (84.6, 10.4), (87.0, 10.4)
        A(Comp("R%d" % n, R0805, pl[0], pl[1], 270, value="220R", nets={"1": "+5V", "2": "LA%d" % n},
               lcsc="C17557", desc="0805 红外LED限流"))
        A(Comp("R%d" % (n + 7), R0805, pp[0], pp[1], 90, value="10k", nets={"1": "+3V3", "2": "S%d" % n},
               lcsc="C17414", desc="0805 光敏管上拉"))
        b.texts.append((c, 10.6, "S%d" % n, 1.2, "B"))
        b.texts.append((c, 12.7, "S%d" % n, 1.0, "F"))

    A(Comp("J1", fp.box_header_2x6(), 44.45, 5.715, 0, value="SENSOR",
           nets={"1": "GND", "2": "GND", "3": "+5V", "4": "+3V3", "5": "IR_EN", "6": "S1", "7": "S2",
                 "8": "S3", "9": "S4", "10": "S5", "11": "S6", "12": "S7"}, desc="2x6P 2.54 简易牛角座"))
    A(Comp("Q1", fp.sot23(), 27.0, 6.5, 0, value="S8050", nets={"1": "QB", "2": "GND", "3": "LEDK"},
           lcsc="C2146", desc="红外灯开关"))
    A(Comp("R15", R0805, 27.0, 10.2, 0, value="1k", nets={"1": "IR_EN", "2": "QB"}, lcsc="C17513", desc="0805"))
    A(Comp("R16", R0805, 22.6, 6.5, 90, value="10k", nets={"1": "GND", "2": "QB"}, lcsc="C17414", desc="0805"))
    A(Comp("C1", C0805, 60.5, 3.6, 0, value="10uF", nets={"1": "+5V", "2": "GND"}, lcsc="C15850", desc="0805 25V"))
    A(Comp("C2", C0805, 60.5, 7.4, 0, value="100nF", nets={"1": "+3V3", "2": "GND"}, lcsc="C49678", desc="0805"))
    for i, (x, y) in enumerate(MOUNT_HOLES):
        A(Comp("H%d" % (i + 1), fp.mounting_hole(), x, y, 0, value="M3"))
        b.keepouts.append((x, y, 3.0))

    b.texts += [(44.45, 26.4, "LINECAR SENSOR V1.0  (FRONT)", 1.1, "F"),
                (44.45, 26.3, "FRONT", 1.2, "B")]
    b.net_width = {"+5V": 0.5, "LEDK": 0.5, "GND": 0.5, "+3V3": 0.4}
    b.route_order = ["LEDK", "+5V", "+3V3", "S1", "S2", "S3", "S4", "S5", "S6", "S7",
                     "LA1", "LA2", "LA3", "LA4", "LA5", "LA6", "LA7", "IR_EN", "QB", "GND"]
    return b
