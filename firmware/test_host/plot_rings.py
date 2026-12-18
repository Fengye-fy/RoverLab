"""Run after run_tests.sh. Plot the simulated MID run on the 25 cm course."""
from pathlib import Path
import subprocess
import tempfile
import matplotlib.pyplot as plt
import numpy as np

here = Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as folder:
    data = Path(folder) / 'mid.csv'
    subprocess.run([here / 'sim.exe', 'rings', '0.25', data], check=True)
    t, x, y, th = np.loadtxt(data, delimiter=',', usecols=(0,1,2,3)).T
sx, sy = x + .125*np.cos(th), y + .125*np.sin(th)
plt.rcParams['font.sans-serif'] = ['Microsoft YaHei','SimHei','Noto Sans CJK SC']
fig, ax = plt.subplots(figsize=(10,5.5), facecolor='#f7fafc')
fig.text(.055,.91,'相切双环   /   中档仿真轨迹',size=18,weight='bold',color='#182d42')
fig.text(.055,.85,'圆环半径 25 cm     ·     黑线宽度 18 mm     ·     用时 %.2f s' % t[-1],size=11,color='#476177')
ax.set_position([.04,.09,.92,.72])
ax.axis('off')
ax.set_aspect('equal')
ax.plot([0,2.4],[0,0],color='#c4cfd9',lw=6,label='赛道')
for a,b in [(.7,.25),(1.7,-.25)]:
    ax.add_patch(plt.Circle((a,b),.25,fill=False,color='#c4cfd9',lw=6))
ax.plot(x,y,'--',color='#cc631f',lw=1.5,label='驱动轴中心')
ax.plot(sx,sy,color='#007e83',lw=2,label='传感器中心')
for i in range(350,len(t),600):
    ax.annotate('',(sx[i+20],sy[i+20]),(sx[i-20],sy[i-20]),arrowprops=dict(arrowstyle='-|>',color='#007e83',mutation_scale=15))
ax.text(.70,.25,'左环',ha='center',va='center',color='#182d42',size=12)
ax.text(1.70,-.25,'右环',ha='center',va='center',color='#182d42',size=12)
ax.legend(loc='upper right',frameon=False,fontsize=11)
fig.savefig(here/'rings.png',dpi=145)
