"""用 SolidWorks 生成循迹小车全部 3D 模型 + 整车装配。
运行：python build_cad.py      （需要打开/可启动 SolidWorks 2024，pywin32）

整车坐标（mm）：x 右，y 前，z 上；原点在驱动轴中点正下方地面。
零件尺寸来源：
  TT 电机  Adafruit 3777 尺寸图（齿轮箱 37 x 22.44 x 18.6，轴居中，Ø4 定位柱距轴 11.25，
           安装孔两种规格都兼容：距轴 19.85 间距 17.6 / 距轴 22.55 间距 12.4）
  轮子     65mm TT 轮，宽 26
  PCB      直接读取 pcb/tools 里的板子数据（外形、安装孔、元件外形和高度）
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "..", "pcb", "tools"))

import swlib  # noqa: E402
from swlib import MM, swc, swm, VARIANT, NOTHING  # noqa: E402
import pythoncom  # noqa: E402

# ------------------------------------------------------------------ 参数
WHEEL_D, WHEEL_W = 65.0, 26.0
AXLE_Z = WHEEL_D / 2                    # 32.5
GB_Y0, GB_Y1 = -11.6, 25.4              # 齿轮箱沿 y（电机朝前）
GB_H, GB_T = 22.44, 18.6
GB_IN = 27.4                            # 齿轮箱内侧面 |x|
PLATE_T = 4.0
PLATE_TOP = AXLE_Z - GB_H / 2           # 21.28 电机直接坐在底板上
PLATE_BOT = PLATE_TOP - PLATE_T
WALL_T, WALL_H = 5.0, 24.0
WALL_Y0, WALL_Y1 = -13.0, 25.3          # 立板到齿轮箱末端为止（电机外壳比齿轮箱宽 0.2mm）
SHAFT_IN, SHAFT_OUT, SHAFT_D = 8.7, 9.3, 5.4
PEG_Y, PEG_D, PEG_H = 11.25, 4.0, 1.92
WHEEL_X0 = GB_IN + GB_T + 2.0           # 轮子内侧面 48.0

STANDOFF_H = 25.0                       # 主控板铜柱 M3x25
PCB_Z = PLATE_TOP + STANDOFF_H          # 主控板底面
MAIN_OX, MAIN_OY = -35.0, -22.0         # 主控板坐标 -> 整车坐标偏移

SENSOR_AHEAD = 125.0                    # 传感器中心线到驱动轴
SENSOR_FACE_Z = 6.0                     # 传感器离地高度
TCRT_H = 7.0
SENS_BOT = SENSOR_FACE_Z + TCRT_H       # 13.0 传感器板底面
SENS_TOP = SENS_BOT + 1.6
SPACER_H = PLATE_BOT - SENS_TOP         # 传感器板和底盘之间的垫片 2.68
SENS_OX, SENS_OY = -88.9 / 2, SENSOR_AHEAD - 17.78

CASTER_Y = 85.0
BALL_D = 16.0
CASTER_HOLES = [(-15.0, CASTER_Y), (15.0, CASTER_Y)]

BAT_X, BAT_Y0, BAT_L, BAT_W = 0.0, 4.0, 77.0, 41.0

OUT_SW = os.path.join(ROOT, "SolidWorks")
OUT_STEP = os.path.join(ROOT, "STEP")
OUT_STL = os.path.join(ROOT, "STL_3D打印")

C_PLA = (0.95, 0.55, 0.15)
C_YEL = (0.98, 0.80, 0.10)
C_BLK = (0.12, 0.12, 0.12)
C_PCB = (0.10, 0.45, 0.20)
C_GRY = (0.55, 0.55, 0.58)
C_BLU = (0.15, 0.35, 0.80)


def pcb_data():
    import main_board
    import sensor_board
    return main_board, sensor_board


# ------------------------------------------------------------------ 3D 打印件
def chassis(sw):
    mb, sb = pcb_data()
    p = swlib.Part(sw, "底盘_3D打印")
    pts = [(-40, -20), (40, -20), (46, -14), (46, 36), (38, 46), (38, 116), (32, 124),
           (-32, 124), (-38, 116), (-38, 46), (-46, 36), (-46, -14)]
    p.sketch("top")
    p.rounded_poly(pts, 3.0)
    for (X, Y) in mb.MOUNT_HOLES:                       # 主控板铜柱孔
        p.circle(X + MAIN_OX, Y + MAIN_OY, 3.4)
    for (X, Y) in sb.MOUNT_HOLES:                       # 传感器板固定孔
        p.circle(X + SENS_OX, Y + SENS_OY, 3.4)
    for (x, y) in CASTER_HOLES:                         # 万向球座
        p.circle(x, y, 3.4)
    p.rect(-13, 107.5, 13, 119.0)                       # 传感器排线/牛角座开口
    for x in (-23.5, 23.5):                             # 电池扎带孔
        for y in (45.0, 70.0):
            p.rect(x - 1.25, y - 2.5, x + 1.25, y + 2.5)
    p.slot(-8, 30, 8, 30, 6)                            # 走线孔（电池线/电机线）
    p.extrude(PLATE_BOT, PLATE_T)
    # 电机安装立板（左右各一块），带轴孔、定位柱孔、两种安装孔兼容的斜长孔
    for flip in (False, True):
        p.sketch("right")
        p.rect(WALL_Y0, PLATE_TOP - 1.0, WALL_Y1, PLATE_TOP + WALL_H)
        p.circle(0, AXLE_Z, 8.0)
        p.circle(PEG_Y, AXLE_Z, PEG_D + 0.6)
        for s in (1, -1):
            p.slot(19.85, AXLE_Z + s * 8.8, 22.55, AXLE_Z + s * 6.2, 3.4)
        p.extrude(GB_IN - WALL_T, WALL_T, flip=flip)
    p.color(C_PLA)
    return p


def caster_holder(sw):
    """万向球座（放 16mm 钢珠），以球座中心为原点建模，顶面贴底盘底面"""
    p = swlib.Part(sw, "万向球座_3D打印")
    top = PLATE_BOT              # 17.28
    flange_t = 3.0
    zc = BALL_D / 2              # 球心高度 8
    rb = BALL_D / 2 + 0.3        # 球腔半径
    zb = 4.0                     # 底面高度（球露出 4mm）
    rbore = BALL_D / 2 + 0.2
    zr = zc + math.sqrt(rb ** 2 - rbore ** 2)
    rlow = math.sqrt(rb ** 2 - (zc - zb) ** 2)
    ro = 11.0
    p.sketch("front")
    p.centerline(0, 0, 0, 30)
    p.line(rlow, zb, ro, zb)
    p.line(ro, zb, ro, top - flange_t)
    p.line(ro, top - flange_t, rbore, top - flange_t)
    p.line(rbore, top - flange_t, rbore, zr)
    p.arc(0, zc, rbore, zr, rlow, zb, -1)
    p.revolve()
    p.sketch("top")
    p.circle(0, 0, 38)
    p.circle(0, 0, rbore * 2)
    for (x, y) in CASTER_HOLES:
        p.circle(x, 0, 3.4)
    p.extrude(top - flange_t, flange_t)
    p.color(C_PLA)
    return p


def sensor_spacer(sw):
    p = swlib.Part(sw, "传感器垫片_3D打印x2")
    p.sketch("top")
    p.circle(0, 0, 8.0)
    p.circle(0, 0, 3.4)
    p.extrude(0, SPACER_H)
    p.color(C_PLA)
    return p


# ------------------------------------------------------------------ 参考件（按装配位置直接建模）
def tt_motor(sw, side):
    s = 1 if side == "R" else -1
    fl = side == "L"
    p = swlib.Part(sw, "TT电机_" + side)
    x0, x1 = sorted((s * GB_IN, s * (GB_IN + GB_T)))
    xc = s * (GB_IN + GB_T / 2)
    p.sketch("top")
    p.rect(x0, GB_Y0, x1, GB_Y1)
    p.extrude(PLATE_TOP, GB_H)
    p.sketch("top")                                       # 电机外壳
    p.rect(xc - 9.5, GB_Y1, xc + 9.5, GB_Y1 + 28.2)
    p.extrude(AXLE_Z - 10.19, 20.38)
    p.sketch("top")                                       # 尾部安装耳
    p.rect(xc - 1.4, GB_Y0 - 4.8, xc + 1.4, GB_Y0 + 0.5)
    p.extrude(AXLE_Z - 3.0, 6.0)
    p.sketch("right")                                     # 双出轴
    p.circle(0, AXLE_Z, SHAFT_D)
    p.extrude(GB_IN - SHAFT_IN, SHAFT_IN + GB_T + SHAFT_OUT, flip=fl)
    p.sketch("right")                                     # 定位柱（朝车内）
    p.circle(PEG_Y, AXLE_Z, PEG_D)
    p.extrude(GB_IN - PEG_H, PEG_H + 0.5, flip=fl)
    p.color(C_YEL)
    return p


def wheel(sw, side):
    fl = side == "L"
    p = swlib.Part(sw, "车轮65mm_" + side)
    p.sketch("right")
    p.circle(0, AXLE_Z, WHEEL_D)
    p.circle(0, AXLE_Z, 44.0)
    p.extrude(WHEEL_X0, WHEEL_W, flip=fl)
    p.sketch("right")
    p.circle(0, AXLE_Z, 46.0)
    p.circle(0, AXLE_Z, SHAFT_D)                          # 轮毂 D 形轴孔
    p.extrude(WHEEL_X0 + 2, WHEEL_W - 4, flip=fl)
    p.color(C_BLK)
    return p


def battery(sw):
    p = swlib.Part(sw, "18650电池盒x2")
    p.sketch("top")
    p.rect(BAT_X - BAT_W / 2, BAT_Y0, BAT_X + BAT_W / 2, BAT_Y0 + BAT_L)
    p.extrude(PLATE_TOP, 12.0)
    for dx in (-9.6, 9.6):
        p.sketch("front")
        p.circle(BAT_X + dx, PLATE_TOP + 1.5 + 9.25, 18.5)
        p.extrude(BAT_Y0 + 6, 65.0, flip=True)
    p.color(C_BLU)
    return p


def _board(sw, name, b, ox, oy, z_bot, color):
    p = swlib.Part(sw, name)
    p.sketch("top")
    p.rounded_poly([(ox, oy), (ox + b.W, oy), (ox + b.W, oy + b.H), (ox, oy + b.H)], b.corner)
    for c in b.comps:
        for (x, y, d) in c.fp.holes:
            X, Y = c.xf(x, y)
            if d >= 3.0:
                p.circle(X + ox, Y + oy, d)
    p.extrude(z_bot, 1.6)
    p.color(color)
    return p


def _comps(sw, name, b, ox, oy, z_bot, extra=None):
    """元件外形（盒子），高度来自封装库。底面元件向下长"""
    p = swlib.Part(sw, name)
    n = 0
    for c in b.comps:
        if getattr(c, "virtual", False) or not c.fp.pads or c.fp.height <= 0:
            continue
        if c.ref.startswith("U1") and "BluePill" in c.fp.name:
            continue
        bx0, by0, bx1, by1 = c.fp.body
        if bx1 - bx0 < 0.1:
            continue
        xs, ys = [], []
        for (x, y) in ((bx0, by0), (bx1, by0), (bx1, by1), (bx0, by1)):
            X, Y = c.xf(x, y)
            xs.append(X + ox)
            ys.append(Y + oy)
        p.sketch("top")
        p.rect(min(xs), min(ys), max(xs), max(ys))
        if c.side == "F":
            p.extrude(z_bot + 1.6, c.fp.height)
        else:
            p.extrude(z_bot - c.fp.height, c.fp.height)
        n += 1
    if extra:
        extra(p)
    p.color(C_BLK)
    return p


def main_pcb(sw):
    mb, _ = pcb_data()
    b = mb.build()
    board = _board(sw, "主控底板_PCB", b, MAIN_OX, MAIN_OY, PCB_Z, C_PCB)

    def extra(p):
        u1 = b.comp("U1")
        ztop = PCB_Z + 1.6
        for side in ("A", "B"):                          # 两条排母
            pads = [q for q in u1.pad_insts() if q.num.startswith(side)]
            xs = [q.x for q in pads]
            ys = [q.y for q in pads]
            p.sketch("top")
            p.rect(min(xs) - 1.27 + MAIN_OX, min(ys) - 1.27 + MAIN_OY, max(xs) + 1.27 + MAIN_OX, max(ys) + 1.27 + MAIN_OY)
            p.extrude(ztop, 8.5)
        cx, cy = u1.x + MAIN_OX, u1.y + MAIN_OY          # 蓝色核心板本体 53 x 22.8
        p.sketch("top")
        p.rect(cx - 11.4, cy - 26.5, cx + 11.4, cy + 26.5)
        p.extrude(ztop + 8.5, 1.6)
        p.sketch("top")                                  # STM32 芯片
        p.rect(cx - 3.5, cy - 3.5, cx + 3.5, cy + 3.5)
        p.extrude(ztop + 10.1, 1.5)
        p.sketch("top")                                  # USB 座（朝车尾）
        p.rect(cx - 4, cy - 27.5, cx + 4, cy - 22.0)
        p.extrude(ztop + 10.1, 3.0)
        j5 = b.comp("J5")                                # 0.96 寸 OLED，排针在后，屏幕朝前伸
        ox, oy = j5.x + MAIN_OX, j5.y + MAIN_OY
        p.sketch("top")
        p.rect(ox - 13.65, oy - 1.4, ox + 13.65, oy - 1.4 + 27.8)
        p.extrude(ztop + 8.5, 1.2)
        p.sketch("top")
        p.rect(ox - 13.0, oy + 4.5, ox + 13.0, oy + 4.5 + 19.3)
        p.extrude(ztop + 9.7, 1.5)

    comps = _comps(sw, "主控底板_元件", b, MAIN_OX, MAIN_OY, PCB_Z, extra)
    return board, comps


def sensor_pcb(sw):
    _, sb = pcb_data()
    b = sb.build()
    board = _board(sw, "循迹板_PCB", b, SENS_OX, SENS_OY, SENS_BOT, C_PCB)
    comps = _comps(sw, "循迹板_元件", b, SENS_OX, SENS_OY, SENS_BOT)
    return board, comps


def standoffs(sw):
    mb, _ = pcb_data()
    p = swlib.Part(sw, "铜柱M3x25x4")
    p.sketch("top")
    for (X, Y) in mb.MOUNT_HOLES:
        p.circle(X + MAIN_OX, Y + MAIN_OY, 5.5)
        p.circle(X + MAIN_OX, Y + MAIN_OY, 2.5)
    p.extrude(PLATE_TOP, STANDOFF_H)
    p.color((0.85, 0.70, 0.30))
    return p


def ball(sw):
    p = swlib.Part(sw, "钢珠16mm")
    p.sketch("front")
    p.centerline(0, -20, 0, 20)
    p.arc(0, BALL_D / 2, 0, 0, 0, BALL_D, 1)
    p.line(0, 0, 0, BALL_D)
    p.revolve()
    p.color(C_GRY)
    return p


# ------------------------------------------------------------------ 装配
def assemble(sw, parts):
    tpl = sw.GetUserPreferenceStringValue(swc.swDefaultTemplateAssembly)
    doc = sw.NewDocument(tpl, 0, 0, 0)
    m = swm.IModelDoc2(doc._oleobj_)
    asm = swm.IAssemblyDoc(doc._oleobj_)
    mu = swm.IMathUtility(sw.GetMathUtility()._oleobj_)
    for (path, dx, dy, dz) in parts:
        sw.OpenDoc6(path, 1, 1, "", 0, 0)
        comp = asm.AddComponent5(path, 0, "", False, "", 0, 0, 0)
        if comp is None:
            print("   add failed:", path)
            continue
        arr = [1.0, 0, 0, 0, 1.0, 0, 0, 0, 1.0, dx * MM, dz * MM, -dy * MM, 1.0, 0, 0, 0]
        xf = mu.CreateTransform(VARIANT(pythoncom.VT_ARRAY | pythoncom.VT_R8, arr))
        comp.Transform2 = xf
    m.ForceRebuild3(False)
    m.ShowNamedView2("", 7)
    m.ViewZoomtofit2()
    return m, asm


def interference(asm):
    idm = asm.InterferenceDetectionManager
    idm.TreatCoincidenceAsInterference = False
    idm.TreatSubAssembliesAsComponents = True
    idm.IncludeMultibodyPartInterferences = False
    res = idm.GetInterferences()
    out = []
    for it in res or []:
        it = swm.IInterference(it._oleobj_)
        names = [swm.IComponent2(c._oleobj_).Name2 for c in it.Components]
        out.append((names, it.Volume / MM ** 3))
    idm.Done()
    return out


def close_project_docs(sw):
    """只关闭本项目 cad 文件夹里的文档，不动用户自己打开的其它文件"""
    docs = sw.GetDocuments() or []
    root = os.path.normcase(ROOT)
    n = 0
    # 先关掉引用了本项目零件的未保存装配体（只可能是本脚本之前中断时留下的）
    for d in docs:
        m = swm.IModelDoc2(d._oleobj_)
        if m.GetType() == 2 and not m.GetPathName():
            comps = swm.IAssemblyDoc(d._oleobj_).GetComponents(False) or []
            paths = [swm.IComponent2(c._oleobj_).GetPathName() or "" for c in comps]
            if paths and all(os.path.normcase(q).startswith(root) for q in paths):
                sw.CloseDoc(m.GetTitle())
                n += 1
    docs = sw.GetDocuments() or []
    for d in docs:
        m = swm.IModelDoc2(d._oleobj_)
        path = m.GetPathName() or ""
        if path and os.path.normcase(path).startswith(root):
            sw.CloseDoc(m.GetTitle())
            n += 1
    if n:
        print("closed %d old project documents" % n)


def main():
    only_asm = "--asm" in sys.argv
    sw = swlib.app()
    close_project_docs(sw)
    for d in (OUT_SW, OUT_STEP, OUT_STL):
        os.makedirs(d, exist_ok=True)
    report = []
    built = []

    def keep(p, stl=False, place=(0, 0, 0)):
        bb = p.bbox()
        report.append("%-22s bodies=%d volume=%8.0f mm3 bbox x[%.1f,%.1f] y[%.1f,%.1f] z[%.1f,%.1f]"
                      % (p.name, p.nbodies(), p.volume(), bb[0], bb[3], bb[1], bb[4], bb[2], bb[5]))
        p.save(OUT_SW, step=False)
        swlib.save_as(p.m, os.path.join(OUT_STEP, p.name + ".STEP"))
        if stl:
            swlib.save_as(p.m, os.path.join(OUT_STL, p.name + ".STL"))
        built.append((os.path.join(OUT_SW, p.name + ".SLDPRT"),) + tuple(place))
        p.close()

    if only_asm:
        _, sb = pcb_data()
        sp_places = [(X + SENS_OX, Y + SENS_OY, SENS_TOP) for (X, Y) in sb.MOUNT_HOLES]
        names = [("底盘_3D打印", (0, 0, 0)), ("万向球座_3D打印", (0, CASTER_Y, 0)),
                 ("传感器垫片_3D打印x2", sp_places[0]), ("传感器垫片_3D打印x2", sp_places[1]),
                 ("TT电机_L", (0, 0, 0)), ("TT电机_R", (0, 0, 0)), ("车轮65mm_L", (0, 0, 0)), ("车轮65mm_R", (0, 0, 0)),
                 ("18650电池盒x2", (0, 0, 0)), ("主控底板_PCB", (0, 0, 0)), ("主控底板_元件", (0, 0, 0)),
                 ("循迹板_PCB", (0, 0, 0)), ("循迹板_元件", (0, 0, 0)), ("铜柱M3x25x4", (0, 0, 0)), ("钢珠16mm", (0, CASTER_Y, 0))]
        built = [(os.path.join(OUT_SW, n + ".SLDPRT"),) + tuple(pl) for n, pl in names]
    else:
        build_parts(sw, keep, built)
    print("\n".join(report))
    asm_and_report(sw, built, report)


def build_parts(sw, keep, built):
    print("building parts ...")
    keep(chassis(sw), stl=True)
    keep(caster_holder(sw), stl=True, place=(0, CASTER_Y, 0))
    sp = sensor_spacer(sw)
    _, sb = pcb_data()
    sp_places = [(X + SENS_OX, Y + SENS_OY, SENS_TOP) for (X, Y) in sb.MOUNT_HOLES]
    keep(sp, stl=True, place=sp_places[0])
    built.append((built[-1][0],) + sp_places[1])
    keep(tt_motor(sw, "L"))
    keep(tt_motor(sw, "R"))
    keep(wheel(sw, "L"))
    keep(wheel(sw, "R"))
    keep(battery(sw))
    for p in main_pcb(sw):
        keep(p)
    for p in sensor_pcb(sw):
        keep(p)
    keep(standoffs(sw))
    keep(ball(sw), place=(0, CASTER_Y, 0))


def asm_and_report(sw, built, report):
    print("assembling ...")
    m, asm = assemble(sw, built)
    apath = os.path.join(OUT_SW, "循迹小车_整车装配.SLDASM")
    swlib.save_as(m, apath)
    swlib.save_as(m, os.path.join(OUT_STEP, "循迹小车_整车装配.STEP"))
    swlib.save_as(m, os.path.join(ROOT, "整车装配_等轴测.jpg"))
    inter = interference(asm)
    report.append("")
    report.append("interference check: %d" % len(inter))
    for names, vol in inter:
        report.append("   %s  %.1f mm3" % (" <-> ".join(names), vol))
    with open(os.path.join(ROOT, "cad_report.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(report) + "\n")
    print("\n".join(report[-(len(inter) + 2):]))


if __name__ == "__main__":
    main()
