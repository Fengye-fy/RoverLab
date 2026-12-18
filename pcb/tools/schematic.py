"""根据 PCB 的网络表画原理图（网络标号画法），输出 pcb/原理图.pdf 和 png。
网络直接取自 main_board.py / sensor_board.py，保证原理图和 PCB 一致。
"""
import os

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.backends.backend_pdf import PdfPages
from matplotlib.patches import Rectangle, Circle, FancyBboxPatch

import fp
import main_board
import pro_board
import sensor_board

plt.rcParams["font.family"] = ["Microsoft YaHei", "SimHei", "DejaVu Sans"]
plt.rcParams["axes.unicode_minus"] = False

PIN = 3.2      # 引脚间距 mm
STUB = 5.0
C_LINE, C_NET, C_PWR = "#1d3557", "#c1121f", "#2a9d8f"
POWER = {"GND", "+5V", "+3V3", "VBAT", "VBAT_IN", "VBAT_F"}


class Sheet:
    def __init__(self, title, board):
        self.fig = plt.figure(figsize=(16.54, 11.69))   # A3 横向
        self.ax = self.fig.add_axes([0, 0, 1, 1])
        self.ax.set_xlim(0, 420)
        self.ax.set_ylim(0, 297)
        self.ax.axis("off")
        self.b = board
        self.ax.add_patch(Rectangle((5, 5), 410, 287, fill=False, lw=1.2, ec="#333"))
        self.ax.add_patch(Rectangle((300, 5), 115, 22, fill=False, lw=1.0, ec="#333"))
        self.ax.text(305, 19, title, fontsize=13, weight="bold")
        self.ax.text(305, 10, ("LineCar Pro V2" if board.name == "LineCar-Pro" else "循迹小车  LineCar v1.0") + "    网络标号相同即相连", fontsize=8)

    def net(self, ref, num):
        return self.b.comp(ref).nets.get(num, "")

    def label(self, x, y, net, side):
        if not net:
            self.ax.text(x + (1 if side > 0 else -1), y, "×", fontsize=7, color="#888", ha="left" if side > 0 else "right", va="center")
            return
        col = C_PWR if net in POWER else C_NET
        self.ax.text(x + (0.8 if side > 0 else -0.8), y, net, fontsize=6.5, color=col, weight="bold",
                     ha="left" if side > 0 else "right", va="center")

    def block(self, x, y, w, h, title):
        self.ax.add_patch(Rectangle((x, y), w, h, fill=False, lw=0.8, ec="#999", ls="--"))
        self.ax.text(x + 2, y + h - 4, title, fontsize=10, weight="bold", color="#444")

    def ic(self, x, y, ref, value, left, right, width=30):
        """left/right: [(pin_num, pin_name)]，自上而下；(x,y)=方框左上角"""
        n = max(len(left), len(right))
        h = (n + 1) * PIN
        self.ax.add_patch(Rectangle((x, y - h), width, h, fill=True, fc="#fff8e7", ec=C_LINE, lw=1.0))
        self.ax.text(x + width / 2, y + 2.0, ref, fontsize=8, weight="bold", ha="center")
        self.ax.text(x + width / 2, y - h - 3.0, value, fontsize=7, ha="center", color="#555")
        for i, (num, name) in enumerate(left):
            yy = y - (i + 1) * PIN
            self.ax.plot([x - STUB, x], [yy, yy], color=C_LINE, lw=0.8)
            self.ax.text(x + 1, yy, name, fontsize=5.8, va="center")
            self.ax.text(x - STUB + 0.5, yy + 0.9, num, fontsize=4.8, color="#666")
            self.label(x - STUB, yy, self.net(ref, num), -1)
        for i, (num, name) in enumerate(right):
            yy = y - (i + 1) * PIN
            self.ax.plot([x + width, x + width + STUB], [yy, yy], color=C_LINE, lw=0.8)
            self.ax.text(x + width - 1, yy, name, fontsize=5.8, va="center", ha="right")
            self.ax.text(x + width + STUB - 0.5, yy + 0.9, num, fontsize=4.8, color="#666", ha="right")
            self.label(x + width + STUB, yy, self.net(ref, num), 1)

    def two(self, x, y, ref, kind, value=None, pins=("1", "2")):
        """横放的两脚元件，中心 (x,y)，左脚=pins[0]"""
        c = self.b.comp(ref)
        value = value if value is not None else c.value
        a, b2 = x - 8, x + 8
        self.ax.plot([a, x - 4], [y, y], color=C_LINE, lw=0.8)
        self.ax.plot([x + 4, b2], [y, y], color=C_LINE, lw=0.8)
        if kind == "R":
            self.ax.add_patch(Rectangle((x - 4, y - 1.2), 8, 2.4, fill=False, ec=C_LINE, lw=1))
        elif kind in ("C", "CP"):
            self.ax.plot([x - 4, x - 0.8], [y, y], color=C_LINE, lw=0.8)
            self.ax.plot([x + 0.8, x + 4], [y, y], color=C_LINE, lw=0.8)
            self.ax.plot([x - 0.8, x - 0.8], [y - 2.2, y + 2.2], color=C_LINE, lw=1.2)
            if kind == "CP":
                self.ax.plot([x + 0.8, x + 0.8], [y - 2.2, y + 2.2], color=C_LINE, lw=3.0)
                self.ax.text(x - 3.4, y + 1.6, "+", fontsize=7)
            else:
                self.ax.plot([x + 0.8, x + 0.8], [y - 2.2, y + 2.2], color=C_LINE, lw=1.2)
        elif kind == "LED":   # 左 = K，右 = A：箭头从 A 指向 K
            self.ax.fill([x + 2.5, x + 2.5, x - 1.5], [y - 2, y + 2, y], fc="white", ec=C_LINE, lw=1)
            self.ax.plot([x - 1.5, x - 1.5], [y - 2, y + 2], color=C_LINE, lw=1.2)
            self.ax.plot([x - 4, x - 1.5], [y, y], color=C_LINE, lw=0.8)
            self.ax.plot([x + 2.5, x + 4], [y, y], color=C_LINE, lw=0.8)
        elif kind == "F":
            self.ax.add_patch(Rectangle((x - 4, y - 1.2), 8, 2.4, fill=False, ec=C_LINE, lw=1))
            self.ax.plot([x - 4, x + 4], [y, y], color=C_LINE, lw=0.6)
        elif kind == "BZ":
            self.ax.add_patch(Circle((x, y), 3.0, fill=False, ec=C_LINE, lw=1))
            self.ax.text(x - 2.0, y + 3.2, "+", fontsize=7)
        elif kind == "SW":
            self.ax.plot([x - 4, x + 3.5], [y, y + 2.5], color=C_LINE, lw=1)
            self.ax.plot([x - 2, x + 2], [y + 4, y + 4], color=C_LINE, lw=1)
            self.ax.plot([x, x], [y + 4, y + 1.4], color=C_LINE, lw=0.8)
        self.ax.text(x, y + 3.4, ref, fontsize=6.5, ha="center", weight="bold")
        self.ax.text(x, y - 4.2, value, fontsize=5.8, ha="center", color="#555")
        self.label(a, y, c.nets.get(pins[0], ""), -1)
        self.label(b2, y, c.nets.get(pins[1], ""), 1)

    def note(self, x, y, text, size=7):
        self.ax.text(x, y, text, fontsize=size, color="#333", va="top", linespacing=1.5)


def main_sheet(pro=False):
    b = pro_board.build() if pro else main_board.build()
    s = Sheet("主控底板原理图", b)
    # --- 电源
    s.block(10, 200, 135, 88, "① 电源：电池 → 保险丝 → 防反接 → 5V 稳压")
    s.ic(20, 268, "J1", "KF301-2P 电池 7.4V", [], [("1", "BAT+"), ("2", "BAT-")], width=16)
    s.two(72, 270, "F1", "F")
    s.ic(116, 272, "Q1", "AO3401A P-MOS", [("3", "D")], [("2", "S"), ("1", "G")], width=14)
    s.two(78, 255, "R1", "R", pins=("2", "1"))
    s.two(30, 240, "C1", "CP")
    s.two(30, 228, "C6", "C")
    s.ic(80, 245, "U3", "AMS1117-5.0", [("3", "VIN"), ("1", "GND")], [("2", "VOUT")], width=20)
    s.two(122, 228, "C5", "C")
    s.note(14, 215, "Q1 反接保护：电池接反时 MOS 管不导通。\nF1 自恢复保险丝，短路时断开、冷却后恢复。\nVBAT 同时给电机驱动 VM 供电。")
    # --- 主控
    s.block(150, 60, 140, 228, "② 主控：STM32F103C8T6 蓝色核心板（插在两排排母上）")
    left = [("B%d" % (i + 1), n) for i, n in enumerate(fp.BLUEPILL_ROW_B)]
    right = [("A%d" % (i + 1), n) for i, n in enumerate(fp.BLUEPILL_ROW_A)]
    s.ic(205, 270, "U1", "Blue Pill (USB 朝车尾)", left, right, width=30)
    s.note(156, 130, "排母左排 = 核心板 B12 那一排\n排母右排 = 核心板 VB / A0 那一排\n3.3V 由核心板自带的稳压芯片提供\n下载：ST-Link 接核心板末端 SWD 四针")
    if pro:
        for i, name in enumerate(["左轮编码器", "右轮编码器", "MPU6050", "URM09 I2C"]):
            pins = ["GND","3V3"] + (["A","B"] if i < 2 else ["SCL","SDA"])
            s.ic(160 + (i%2)*65, 107 - (i//2)*25, "J%d" % (7+i), name, [],
                 [(str(k+1), n) for k,n in enumerate(pins)], width=18)
        s.note(155, 53, "J7/J8 只接编码器信号与逻辑电源。电机仍接 J2/J3。\nJ9/J10 与 OLED 共用 I2C2，接口电平 3.3 V。")
    # --- 电机驱动
    s.block(295, 150, 118, 138, "③ 电机驱动 TB6612FNG（A→左电机，B→右电机）")
    tl = [("1", "AO1"), ("2", "AO1"), ("3", "PGND1"), ("4", "PGND1"), ("5", "AO2"), ("6", "AO2"),
          ("7", "BO2"), ("8", "BO2"), ("9", "PGND2"), ("10", "PGND2"), ("11", "BO1"), ("12", "BO1")]
    tr = [("24", "VM1"), ("23", "PWMA"), ("22", "AIN2"), ("21", "AIN1"), ("20", "VCC"), ("19", "STBY"),
          ("18", "GND"), ("17", "BIN1"), ("16", "BIN2"), ("15", "PWMB"), ("14", "VM3"), ("13", "VM2")]
    s.ic(330, 270, "U2", "TB6612FNG", tl, tr, width=26)
    s.ic(312, 212, "J2", "左电机", [], [("1", "M+"), ("2", "M-")], width=12)
    s.ic(312, 192, "J3", "右电机", [], [("1", "M+"), ("2", "M-")], width=12)
    s.two(385, 205, "C2", "C")
    s.two(385, 193, "C3", "C")
    s.two(385, 181, "C4", "C")
    s.note(300, 172, "电机转向反了：改 config.h 的\nMOTOR_L_INVERT / MOTOR_R_INVERT，\n或者把电机两根线对调。")
    # --- 人机交互
    s.block(10, 30, 135, 165, "④ 人机交互：OLED / 按键 / 蜂鸣器 / 串口 / 指示灯")
    s.ic(20, 185, "J5", "0.96寸 OLED (I2C)", [], [("1", "SDA"), ("2", "SCL"), ("3", "VCC"), ("4", "GND")], width=14)
    s.two(90, 182, "R5", "R")
    s.two(90, 170, "R6", "R")
    s.two(35, 150, "SW1", "SW")
    s.two(95, 150, "SW2", "SW")
    s.two(35, 130, "BZ1", "BZ")
    s.ic(85, 138, "Q2", "S8050", [("1", "B")], [("3", "C"), ("2", "E")], width=12)
    s.two(35, 115, "R4", "R")
    s.ic(20, 98, "J6", "串口/蓝牙 HC-05", [], [("1", "GND"), ("2", "5V"), ("3", "TX"), ("4", "RX")], width=14)
    s.two(95, 95, "R7", "R")
    s.two(95, 82, "D1", "LED")
    s.note(14, 66, "KEY1：短按发车/停车，长按换速度档\nKEY2：短按自动校准，长按手动校准\n蓝牙模块 RXD 接本板 TX，TXD 接本板 RX")
    # --- 传感器接口 + 电池检测
    s.block(295, 30, 118, 115, "⑤ 循迹板接口 / 电池电压检测")
    jl = [("1", "GND"), ("3", "+5V"), ("5", "IR_EN"), ("7", "S2"), ("9", "S4"), ("11", "S6")]
    jr = [("2", "GND"), ("4", "+3V3"), ("6", "S1"), ("8", "S3"), ("10", "S5"), ("12", "S7")]
    s.ic(330, 135, "J4", "2x6 牛角座 → 循迹板", jl, jr, width=22)
    s.two(325, 95, "R2", "R")
    s.two(325, 83, "R3", "R")
    s.two(325, 71, "C8", "C")
    s.note(300, 60, "VSENSE = VBAT × 10k/(20k+10k)\n满电 8.4V → 2.8V（ADC 最大 3.3V）")
    return s


def sensor_sheet():
    b = sensor_board.build()
    s = Sheet("循迹传感器板原理图", b)
    s.block(10, 150, 400, 138, "7 路 TCRT5000（装在板子背面朝地面，S1 = 车头方向看最左边）")
    for i in range(7):
        n = i + 1
        x = 20 + i * 56
        s.ic(x, 268, "U%d" % n, "TCRT5000", [("A", "A"), ("K", "K")], [("C", "C"), ("E", "E")], width=14)
        s.two(x + 7, 235, "R%d" % n, "R")
        s.two(x + 7, 220, "R%d" % (n + 7), "R")
    s.note(18, 200, "红外 LED：+5V → 220Ω → A，K 接 LEDK（由 Q1 控制，IR_EN 高电平点亮，电流约 17mA/路）\n"
                    "光敏管：C 经 10k 上拉到 3.3V，同时接单片机 ADC（S1~S7）；E 接地。黑线反光弱 → 电压高（接近 3.3V），白底 → 电压低。\n"
                    "传感器离地 5~8mm 效果最好。", size=8)
    s.block(10, 30, 400, 110, "接口 / 红外灯开关 / 去耦")
    jl = [("1", "GND"), ("3", "+5V"), ("5", "IR_EN"), ("7", "S2"), ("9", "S4"), ("11", "S6")]
    jr = [("2", "GND"), ("4", "+3V3"), ("6", "S1"), ("8", "S3"), ("10", "S5"), ("12", "S7")]
    s.ic(40, 125, "J1", "2x6 牛角座（接主控板 J4）", jl, jr, width=22)
    s.ic(170, 120, "Q1", "S8050", [("1", "B")], [("3", "C"), ("2", "E")], width=12)
    s.two(170, 95, "R15", "R")
    s.two(170, 82, "R16", "R")
    s.two(280, 110, "C1", "C")
    s.two(280, 95, "C2", "C")
    s.note(250, 70, "两块板用 12P 灰排线（两头同向）连接，\n两个牛角座的缺口方向决定插法，不会插反。", size=8)
    return s


def build():
    out = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "原理图.pdf"))
    sheets = [main_sheet(), sensor_sheet()]
    with PdfPages(out) as pdf:
        for sh in sheets:
            pdf.savefig(sh.fig)
    for sh, name in zip(sheets, ("原理图_主控板.png", "原理图_循迹板.png")):
        sh.fig.savefig(os.path.join(os.path.dirname(out), name), dpi=110)
    print("schematic ->", out)


if __name__ == "__main__":
    import sys
    if "pro" in sys.argv:
        folder = os.path.join(os.path.dirname(__file__), "..", "pro")
        main_sheet(True).fig.savefig(os.path.join(folder, "LineCar-Pro_schematic.png"), dpi=150)
    else:
        build()
