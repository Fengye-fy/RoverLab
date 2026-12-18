"""Build a standalone Y-up metric example from the Vision CAD meshes."""
import json,struct
from pathlib import Path
from array import array
parts=json.loads(Path('src/vision.js').read_text().split('const parts=')[1])
g={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':list(range(len(parts)))}],
   'nodes':[],'meshes':[],'materials':[],'bufferViews':[],'accessors':[]}
binbuf=bytearray()
for i,(points,indices,color,side,axle) in enumerate(parts):
    name='Wheel'+('L' if side<0 else 'R') if side else {94:'Camera',96:'ToF',25:'LineBoard'}.get(i,'Part')
    g['nodes'].append({'mesh':i,'name':name+str(i)})
    rgb=[((color>>k&255)/255)**2.2 for k in [16,8,0]]
    g['materials'].append({'pbrMetallicRoughness':{'baseColorFactor':rgb+[1],'metallicFactor':0}})
    g['meshes'].append({'primitives':[{'indices':2*i+1,'attributes':{'POSITION':2*i},'material':i}]})
    coords=[p/1000 for p in points]
    for k,(fmt,data) in enumerate([('f',coords),('I',indices)]):
        payload=array(fmt,data).tobytes()
        g['bufferViews'].append({'buffer':0,'byteOffset':len(binbuf),'byteLength':len(payload)})
        binbuf+=payload
        a={'bufferView':2*i+k,'componentType':5125 if k else 5126,'count':len(data) if k else len(data)//3,'type':'SCALAR' if k else 'VEC3'}
        if not k:
            for op in (min,max):a[op.__name__]=[op(coords[j::3]) for j in range(3)]
        g['accessors'].append(a)
g['buffers']=[{'byteLength':len(binbuf)}]
raw=json.dumps(g,separators=(',',':')).encode()
raw+=b' '*(-len(raw)%4)
Path('examples/LC4-Vision.glb').write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(raw)+len(binbuf),len(raw),b'JSON')+raw+struct.pack('<I4s',len(binbuf),b'BIN\x00')+binbuf)
