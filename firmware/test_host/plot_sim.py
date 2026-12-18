"""画仿真轨迹：python plot_sim.py  （先运行 sim csv 0.30 0.010 480 生成 csv）"""
import csv
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

tr = [tuple(map(float, r)) for r in csv.reader(open("sim_track.csv"))]
car = list(csv.DictReader(open("sim_car.csv")))
fig, ax = plt.subplots(1, 2, figsize=(12, 5), gridspec_kw={"width_ratios": [1.3, 1]})
ax[0].plot([p[0] for p in tr], [p[1] for p in tr], color="#222", lw=5, alpha=0.35, label="track (18 mm black line)")
ax[0].plot([float(r["x"]) for r in car], [float(r["y"]) for r in car], color="#d9480f", lw=1.2, label="drive axle path")
ax[0].set_aspect("equal"); ax[0].set_xlabel("x / m"); ax[0].set_ylabel("y / m")
ax[0].set_title("Closed-loop simulation, Kp=0.30 Kd=0.010, speed=480"); ax[0].legend(loc="lower right")
t = [float(r["t"]) for r in car]
ax[1].plot(t, [int(r["pos"]) for r in car], lw=0.8, color="#1c7ed6", label="line position (-3000..3000)")
ax[1].plot(t, [int(r["cmd_l"]) for r in car], lw=0.6, color="#2b8a3e", alpha=0.7, label="left cmd")
ax[1].plot(t, [int(r["cmd_r"]) for r in car], lw=0.6, color="#e8590c", alpha=0.7, label="right cmd")
ax[1].set_xlabel("time / s"); ax[1].legend(loc="lower left", fontsize=8); ax[1].set_title("Controller signals")
fig.tight_layout(); fig.savefig("sim_result.png", dpi=110)
print("sim_result.png written")
