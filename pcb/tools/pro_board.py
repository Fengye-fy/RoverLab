"""Build an independent board variant using the V1 geometry and circuit."""
import main_board
import fp
from core import Comp

def build():
    b = main_board.build()
    b.name = "LineCar-Pro"
    b.texts[0] = (56, 97, "LINECAR PRO V2", 1.4, "F")
    enc = ["LA", "LB", "RA", "RB"]
    b.comp("U1").nets.update(zip(["B10", "B11", "B12", "B17"], enc))
    b.route_order[-1:-1] = enc
    for i, (x, y, label, signals) in enumerate([
        (49.53, 24.13, "ENC-L", enc[:2]),
        (57.15, 24.13, "ENC-R", enc[2:]),
        (54.61, 64.77, "IMU", ["OLED_SCL", "OLED_SDA"]),
        (62.23, 64.77, "RANGE", ["OLED_SCL", "OLED_SDA"])
    ]):
        labels = ["G", "3V"] + (["A", "B"] if i < 2 else ["CL","DA"])
        b.add(Comp("J%d" % (7+i), fp.header(4, labels=labels), x, y, 90,
                   value=label, nets=dict(zip("1234", ["GND", "+3V3"] + signals)),
                   desc="1x4P 2.54mm 3.3V"))
        b.texts.append((x, y-6.45, label, 0.85, "F"))
    return b

if __name__ == "__main__":
    import build as builder
    builder.run("pro_board")
