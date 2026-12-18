"""Build offline WebAssembly bundles with Zig 0.13.0. Original host tests stay intact."""
import base64, json, subprocess, sys, tempfile
from pathlib import Path
root = Path(__file__).resolve().parent
fw = root.parent / 'firmware'
source = (fw/'test_host/sim.c').read_text(encoding='utf8').split('static void print_res')[0]

def patch(old,new):
    global source
    if source.count(old)!=1:
        raise RuntimeError('Review sim.c integration at '+old)
    source=source.replace(old,new)

patch('static double dist_to_track', '#include "trace.h"\nstatic double dist_to_track')
patch('double ax = tx[i]', '''if (i % BLOCK == 0 && skip(i/BLOCK,px,py,best)) { i+=BLOCK-1; continue; }
        double ax = tx[i]''')
patch('prm.kp = kp;', 'prm.ki = integral; prm.kp = kp;')
patch('noise(25)', 'noise(amplitude)')
patch('LINE_WIDTH / 2','width / 2')
patch('y = 0, th = 0','y = offset, th = 0')
patch('tr = duty_to_speed','tr = gain * duty_to_speed')
patch('printf("Pro: %s\\n", fault); break;', 'reason = fault;')
patch('if (s == CTRL_STOPPED) break;', '')
patch('if (rings) {\n                if (stage', '''record(t,x,y,th,vl,vr,cmd_l,cmd_r,s,e,res.max_err,err_sq,nerr,res.lost_events,norm,st.ring_side);
            if (reason || s == CTRL_STOPPED) { if (!reason) reason="STOP"; break; }
            if (rings) {
                if (stage''')
patch('if (seg >= tn - 3)', 'if (seg >= tn - 3 && e < 0.025)')
patch('if (csv) fprintf','if (0) fprintf')
source+='\n#include "run.h"\n'
bundles=[]
with tempfile.TemporaryDirectory() as tmp:
    c=Path(tmp)/'sim.c'
    c.write_text(source,encoding='utf8')
    out=c.with_suffix('.wasm')
    for pro in (False,True):
        files=['linesensor','pid','control']+(['feedback'] if pro else [])
        subprocess.run([sys.argv[1] if len(sys.argv)>1 else 'zig','cc','-target','wasm32-wasi',
            '-O3','-mexec-model=reactor','-Wl,--no-entry','-Wl,--export=run','-Wl,--strip-all',
            '-I',root,'-I',fw/'include',*(['-DLINECAR_PRO'] if pro else []),
            c,*[fw/f'src/{f}.c' for f in files],'-o',out],check=True)
        bundles.append(base64.b64encode(out.read_bytes()).decode())
(root/'core.js').write_text('const bundles = '+json.dumps(bundles)+';\n')
