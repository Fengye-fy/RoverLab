"""主控底板 70 x 100 mm（X 横向，Y 朝车头；左下角为原点）。

板子坐标 -> 整车坐标： car_x = X - 35, car_y = Y - 22  （整车原点在驱动轴中点）
安装孔（M3）：(13.5,5) (56.5,5) (5,80) (65,80)，和 3D 底盘上的铜柱孔一一对应。
"""
import fp
from core import Board, Comp

BOARD_W, BOARD_H = 70.0, 100.0
MOUNT_HOLES = [(13.5, 5.0), (56.5, 5.0), (5.0, 80.0), (65.0, 80.0)]

R0805, C0805 = fp.chip0805("R"), fp.chip0805("C")

# 蓝色核心板引脚 -> 网络（A 排 = VB/A0 那一排，在底板右侧；B 排 = B12 那一排，在左侧）
U1_NETS = {
    "A5": "S1", "A6": "S2", "A7": "S3", "A8": "S4", "A9": "S5", "A10": "S6", "A11": "S7",
    "A12": "VSENSE", "A13": "PWMA", "A14": "PWMB", "A15": "OLED_SCL", "A16": "OLED_SDA",
    "A18": "+3V3", "A19": "GND", "A20": "GND",
    "B1": "BIN2", "B2": "BIN1", "B3": "STBY", "B4": "AIN1", "B5": "AIN2",
    "B6": "TXD", "B7": "RXD", "B13": "KEY1", "B14": "KEY2", "B15": "BEEP", "B16": "IR_EN",
    "B18": "+5V", "B19": "GND", "B20": "+3V3",
}

TB6612_NETS = {
    "1": "AO1", "2": "AO1", "3": "GND", "4": "GND", "5": "AO2", "6": "AO2",
    "7": "BO2", "8": "BO2", "9": "GND", "10": "GND", "11": "BO1", "12": "BO1",
    "13": "VBAT", "14": "VBAT", "15": "PWMB", "16": "BIN2", "17": "BIN1", "18": "GND",
    "19": "STBY", "20": "+3V3", "21": "AIN1", "22": "AIN2", "23": "PWMA", "24": "VBAT",
}


def build():
    b = Board("LineCar-Main", BOARD_W, BOARD_H, corner=3.0)
    A = b.add

    A(Comp("U1", fp.bluepill_socket(), 35.56, 45.72, 90, value="STM32F103C8T6 BluePill", nets=U1_NETS,
           desc="1x20P 2.54mm 排母 x2（插蓝色核心板）"))
    A(Comp("U2", fp.ssop24(), 16.5, 26.67, 0, value="TB6612FNG", nets=TB6612_NETS, lcsc="C88224",
           desc="双路电机驱动"))
    A(Comp("U3", fp.sot223(), 10.16, 45.72, 0, value="AMS1117-5.0", nets={"1": "GND", "2": "+5V", "3": "VBAT"},
           lcsc="C6187", desc="5V 稳压"))
    A(Comp("Q1", fp.sot23(), 28.5, 15.5, 0, value="AO3401A", nets={"1": "QG", "2": "VBAT", "3": "VBAT_F"},
           lcsc="C15127", desc="P-MOS 防反接"))
    A(Comp("Q2", fp.sot23(), 20.5, 58.5, 0, value="S8050", nets={"1": "QB", "2": "GND", "3": "BZ_N"},
           lcsc="C2146", desc="蜂鸣器驱动"))
    A(Comp("F1", fp.fuse1812(), 33.02, 12.7, 90, value="PTC 2A", nets={"1": "VBAT_IN", "2": "VBAT_F"},
           lcsc="", desc="1812 自恢复保险丝 保持2A（立创搜 SMD1812P200TF）"))

    A(Comp("C1", fp.cap_radial(6.3, 2.5), 6.35, 26.67, 90, value="220uF 16V", nets={"1": "VBAT", "2": "GND"},
           desc="电解电容 6.3x11 （电机电源储能）"))
    A(Comp("C2", C0805, 12.0, 33.3, 90, value="10uF", nets={"1": "VBAT", "2": "GND"}, lcsc="C15850", desc="0805 25V"))
    A(Comp("C3", C0805, 16.5, 19.8, 0, value="100nF", nets={"1": "VBAT", "2": "GND"}, lcsc="C49678", desc="0805"))
    A(Comp("C4", C0805, 16.5, 33.3, 0, value="100nF", nets={"1": "+3V3", "2": "GND"}, lcsc="C49678", desc="0805"))
    A(Comp("C5", C0805, 14.6, 52.3, 0, value="22uF", nets={"1": "+5V", "2": "GND"}, lcsc="C45783", desc="0805 25V"))
    A(Comp("C6", C0805, 14.5, 38.6, 0, value="10uF", nets={"1": "VBAT", "2": "GND"}, lcsc="C15850", desc="0805 25V"))
    A(Comp("C8", C0805, 51.6, 50.8, 90, value="100nF", nets={"1": "VSENSE", "2": "GND"}, lcsc="C49678", desc="0805"))

    A(Comp("R1", R0805, 24.5, 16.45, 0, value="10k", nets={"1": "GND", "2": "QG"}, lcsc="C17414", desc="0805"))
    A(Comp("R2", R0805, 49.0, 56.4, 90, value="20k", nets={"1": "VSENSE", "2": "VBAT"}, lcsc="C4328", desc="0805 电池分压"))
    A(Comp("R3", R0805, 49.0, 50.8, 90, value="10k", nets={"1": "GND", "2": "VSENSE"}, lcsc="C17414", desc="0805 电池分压"))
    A(Comp("R4", R0805, 20.5, 62.2, 0, value="1k", nets={"1": "BEEP", "2": "QB"}, lcsc="C17513", desc="0805"))
    A(Comp("R5", R0805, 44.8, 77.0, 0, value="4.7k", nets={"1": "OLED_SCL", "2": "+3V3"}, lcsc="C17673", desc="0805 I2C 上拉"))
    A(Comp("R6", R0805, 44.8, 80.4, 0, value="4.7k", nets={"1": "OLED_SDA", "2": "+3V3"}, lcsc="C17673", desc="0805 I2C 上拉"))
    A(Comp("R7", R0805, 56.0, 92.5, 0, value="1k", nets={"1": "+5V", "2": "LEDA"}, lcsc="C17513", desc="0805"))
    A(Comp("D1", fp.led0805(), 56.0, 89.5, 0, value="RED", nets={"1": "GND", "2": "LEDA"}, lcsc="C84256", desc="0805 电源指示"))

    A(Comp("BZ1", fp.buzzer12(), 11.43, 62.23, 0, value="5V 有源蜂鸣器", nets={"1": "+5V", "2": "BZ_N"}, desc="12x9.5mm"))
    A(Comp("SW1", fp.tact6x6(), 12.7, 87.63, 0, value="KEY1 RUN", nets={"1": "KEY1", "2": "GND"}, desc="6x6x5 轻触开关"))
    A(Comp("SW2", fp.tact6x6(), 12.7, 95.25, 0, value="KEY2 CAL", nets={"1": "KEY2", "2": "GND"}, desc="6x6x5 轻触开关"))

    A(Comp("J1", fp.kf301_2p(), 35.56, 5.08, 0, value="BAT 7.4V", nets={"1": "VBAT_IN", "2": "GND"}, desc="KF301-2P 5.08mm"))
    A(Comp("J2", fp.kf301_2p(), 5.08, 13.97, 270, value="MOTOR L", nets={"1": "AO1", "2": "AO2"}, desc="KF301-2P 5.08mm"))
    A(Comp("J3", fp.kf301_2p(), 64.92, 13.97, 90, value="MOTOR R", nets={"1": "BO1", "2": "BO2"}, desc="KF301-2P 5.08mm"))
    A(Comp("J4", fp.box_header_2x6(), 58.42, 41.91, 90, value="SENSOR",
           nets={"1": "GND", "2": "GND", "3": "+5V", "4": "+3V3", "5": "IR_EN", "6": "S1", "7": "S2",
                 "8": "S3", "9": "S4", "10": "S5", "11": "S6", "12": "S7"}, desc="2x6P 2.54 简易牛角座"))
    A(Comp("J5", fp.header(4, female=True, labels=["SDA", "SCL", "VCC", "GND"]), 35.56, 74.295, 0, value="OLED",
           nets={"1": "OLED_SDA", "2": "OLED_SCL", "3": "+3V3", "4": "GND"}, desc="1x4P 2.54 排母（插 0.96寸 OLED）"))
    A(Comp("J6", fp.header(4, labels=["GND", "5V", "TX", "RX"]), 3.81, 36.83, 90, value="UART/BT",
           nets={"1": "GND", "2": "+5V", "3": "TXD", "4": "RXD"}, desc="1x4P 2.54 排针（串口/蓝牙 HC-05）"))
    # TB6612 中间几个脚被信号线包围，在芯片底下打过孔扇出（芯片中心 16.5, 26.67）
    from core import Track
    vias = [("TP1", 15.6, 28.62, "GND"), ("TP2", 15.6, 24.72, "GND"), ("TP3", 17.4, 26.345, "GND"), ("TP4", 17.6, 28.4, "+3V3")]
    for ref, x, y, net in vias:
        c = A(Comp(ref, fp.via_pad(), x, y, 0, value="", nets={"1": net}))
        c.virtual = True
    b.tracks += [
        Track("F", 0.9, [(12.9, 28.62), (15.6, 28.62)], "GND"),      # 脚3、4
        Track("F", 0.9, [(12.9, 24.72), (15.6, 24.72)], "GND"),      # 脚9、10
        Track("F", 0.4, [(20.1, 26.345), (17.4, 26.345)], "GND"),    # 脚18
        Track("F", 0.4, [(20.1, 27.645), (18.4, 27.645), (17.6, 28.4)], "+3V3"),   # 脚20 VCC
    ]

    for i, (x, y) in enumerate(MOUNT_HOLES):
        A(Comp("H%d" % (i + 1), fp.mounting_hole(), x, y, 0, value="M3"))
        b.keepouts.append((x, y, 3.0))

    b.texts += [
        (56.0, 97.0, "LINECAR MAIN V1.0", 1.4, "F"),
        (29.6, 9.4, "+", 1.4, "F"),
        (41.5, 9.4, "-", 1.4, "F"),
        (47.0, 5.08, "BAT 7.4V", 1.1, "F"),
        (9.2, 21.0, "L MOTOR", 1.0, "F", 90),
        (60.8, 21.0, "R MOTOR", 1.0, "F", 90),
        (58.42, 55.4, "SENSOR", 1.0, "F"),
        (21.0, 87.63, "RUN", 1.0, "F"),
        (21.0, 95.25, "CAL", 1.0, "F"),
        (56.0, 86.6, "PWR", 0.9, "F"),
        (35.0, 50.0, "GND", 2.0, "B"),
    ]

    b.net_width = {
        "VBAT_IN": 1.0, "VBAT_F": 1.0, "VBAT": 0.8,
        "AO1": 0.8, "AO2": 0.8, "BO1": 0.8, "BO2": 0.8,
        "+5V": 0.6, "+3V3": 0.4, "GND": 0.5,
    }
    b.route_order = ["AIN1", "AIN2", "STBY", "BIN1", "BIN2",
                     "VBAT_IN", "VBAT_F", "QG", "AO1", "AO2", "BO1", "BO2", "VBAT", "+5V", "+3V3",
                     "PWMA", "PWMB",
                     "S1", "S2", "S3", "S4", "S5", "S6", "S7", "IR_EN", "VSENSE",
                     "OLED_SCL", "OLED_SDA", "TXD", "RXD", "KEY1", "KEY2", "BEEP", "QB", "BZ_N", "LEDA", "GND"]
    return b
