"""LC4 in mm. X right, Y forward, Z up. Python + cadquery-ocp 7.8.1.1.post1."""
from pathlib import Path
import json,math
from OCP.gp import gp_Pnt,gp_Dir,gp_Ax2
from OCP.BRepPrimAPI import BRepPrimAPI_MakeBox,BRepPrimAPI_MakeCylinder
from OCP.BRepAlgoAPI import BRepAlgoAPI_Cut
from OCP.STEPControl import STEPControl_Writer,STEPControl_AsIs
from OCP.BRep import BRep_Builder,BRep_Tool
from OCP.TopoDS import TopoDS_Compound,TopoDS
from OCP.TopLoc import TopLoc_Location
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE,TopAbs_REVERSED
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepBndLib import BRepBndLib
from OCP.Bnd import Bnd_Box
from OCP.IFSelect import IFSelect_RetDone
root=Path(__file__).resolve().parent
builder=BRep_Builder()
group=TopoDS_Compound()
builder.MakeCompound(group)
parts=[]; solids=[]
def save(s,name):
    writer=STEPControl_Writer()
    writer.Transfer(s,STEPControl_AsIs)
    assert writer.Write(str(root/name))==IFSelect_RetDone
def box(x,y,z,w,d,h):
    return BRepPrimAPI_MakeBox(gp_Pnt(x-w/2,y-d/2,z),w,d,h).Shape()
def cyl(x,y,z,r,h,axis=(0,0,1)):
    return BRepPrimAPI_MakeCylinder(gp_Ax2(gp_Pnt(x,y,z),gp_Dir(*axis)),r,h).Shape()
def cut(s,t):return BRepAlgoAPI_Cut(s,t).Shape()
def add(s,color,side=0,axle=0):
    assert BRepCheck_Analyzer(s).IsValid()
    builder.Add(group,s)
    bb=Bnd_Box();BRepBndLib.Add_s(s,bb);solids.append((s,bb))
    BRepMesh_IncrementalMesh(s,.14,False,.24,False)
    it=TopExp_Explorer(s,TopAbs_FACE)
    p=[];idx=[]
    while it.More():
        face=TopoDS.Face_s(it.Current());loc=TopLoc_Location()
        tri=BRep_Tool.Triangulation_s(face,loc)
        base=len(p)//3-1
        for i in range(1,tri.NbNodes()+1):
            v=tri.Node(i).Transformed(loc.Transformation())
            p.extend(round(a,3) for a in (v.X(),v.Z(),-v.Y()))
        for i in range(1,tri.NbTriangles()+1):
            a,b,c=tri.Triangle(i).Get()
            if face.Orientation()==TopAbs_REVERSED:b,c=c,b
            idx.extend([base+a,base+b,base+c])
        it.Next()
    parts.append([p,idx,color,side,axle])
black=0x212b35;gold=0xffb223;green=0x0c8067;blue=0x176aaa;metal=0x96a4ac
plate=box(0,26,43.72,140,260,4)
holes=[(s*47,t*y,5) for s in (-1,1) for t in (-1,1) for y in (51,27)]
holes+=[(s*34,y,5) for s in (-1,1) for y in (-76,-44)]
holes+=[(s*31.75,134.84,3.4) for s in (-1,1)]
holes+=[(0,106,12)]
for x,y,d in holes:plate=cut(plate,cyl(x,y,42,d/2,8))
add(plate,0xd99b55);save(plate,'deck.step')
# 1:1 A4 drilling pattern, DXF origin at rear left corner
svg=['<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297"><g fill="none" stroke="black" stroke-width=".2"><rect x="35" y="18" width="140" height="260"/>']
dxf=['0','SECTION','2','ENTITIES']
for x,y,u,v in [(0,0,140,0),(140,0,140,260),(140,260,0,260),(0,260,0,0)]:
    dxf+=['0','LINE','8','CUT','10',str(x),'20',str(y),'11',str(u),'21',str(v)]
for x,y,d in holes:
    a,b=105+x,174-y
    svg.append(f'<circle cx="{a}" cy="{b}" r="{d/2}"/><path d="M{a-1} {b}h2 M{a} {b-1}v2"/>')
    dxf+=['0','CIRCLE','8','CUT','10',str(70+x),'20',str(round(y+104,2)),'40',str(d/2)]
svg.append('<path d="M55 285h100 M55 283v4 M155 283v4"/></g><g font-size="4" text-anchor="middle"><text x="105" y="13">LC4 / FRONT ↑ / 140 × 260 × 4 mm</text><text x="105" y="292">100 mm / PRINT 100%</text><text x="105" y="29">2 × Ø3.4</text><text x="105" y="59">Ø12</text><text x="105" y="175">12 × Ø5</text></g></svg>')
(root/'drill.svg').write_text(''.join(svg),encoding='utf8')
(root/'deck.dxf').write_text('\n'.join(dxf+['0','ENDSEC','0','EOF','']))
# Four inward-facing geared TT motors, D shafts represented by circular envelopes.
for t in (1,-1):
    y=68*t
    for s in (-1,1):
        add(box(s*60.7,y-t*6.9,21.28,18.6,37,22.44),gold)
        add(box(s*60.7,y-t*39.5,22.31,19,28.2,20.38),metal)
        ax=(s,0,0)
        add(cyl(s*70,y,32.5,2.7,9.3,ax),metal)
        add(cyl(s*51.4,y,32.5,2.7,8.7,(-s,0,0)),metal)
        tire=cut(cyl(s*72,y,32.5,32.5,26,ax),cyl(s*71,y,32.5,22,28,ax))
        add(tire,black,s,y)
        hub=cut(cyl(s*74,y,32.5,22,22,ax),cyl(s*73,y,32.5,2.75,24,ax))
        add(hub,gold,s,y)
# Sensor plane and posts
sensor=box(0,141.19,12.12,88.9,27.94,1.6)
for s in (-1,1):
    x=s*31.75
    sensor=cut(sensor,cyl(x,134.84,11,1.7,4))
    add(cut(cyl(x,134.84,13.72,2.75,30),cyl(x,134.84,13,1.45,32)),gold)
add(sensor,green)
for i in range(-3,4):add(box(12.7*i,145,5.12,10.2,5.8,7),black)
add(box(0,132.935,13.72,25,9,10),black)
# AA holder envelope with individual cells
add(box(0,-60,47.72,64,60,3),black)
for s in (-1,1):add(box(0,-60+s*27.5,50.72,64,5,15),black)
for x in (-22.5,-7.5,7.5,22.5):add(cyl(x,-85,58,7.25,50,(0,1,0)),0x13887b)
# Insulated carrier, Blue Pill, dual drivers, regulator and keys
add(box(0,35,47.72,64,84,4),black)
add(box(0,35,51.72,70,90,1.6),0x195b50)
for x,y,w,d,col in [(-18,29,23,54,blue),(16,14,24,21,0xc34736),(16,41,24,21,0xc34736),(0,67,30,19,blue)]:
    add(box(x,y,53.32,w-4,d-4,5),black)
    add(box(x,y,58.32,w,d,1.6),col)
    add(box(x,y,59.92,10,10,3),black)
    for sign in [-1,1]:
        add(box(x+sign*(w/2-1.5),y,59.92,1.2,d-2,2),gold)
for x in (-6,21):add(box(x,-4,53.32,6,6,5),black)
# removable upper compute deck on bonded posts, dimensions in mm
for x in [-44,44]:
 for y in [1,67]:
    add(cyl(x,y,47.72,3.5,27),metal)
add(box(0,34,74.72,98,76,3),0x253a47)
add(box(0,34,77.72,80,52,5),black)
add(box(0,34,82.72,85,56,1.6),green)
for y in [18,36,54]:add(box(34,y,84.32,17,15,13),metal)
add(box(-9,33,84.32,42,34,7),metal)
for x in range(-28,12,4):add(box(x,33,91.32,2,34,4),0x54677c)
add(box(0,118,47.72,50,18,5),black)
for x in [-18,18]:add(box(x,118,52.72,6,9,87.28),0x36495e)
add(box(0,118,140,48,12,27),0x253a47)
add(box(0,125,153-12,25,2,24),green)
add(cyl(0,126,153,8,10,(0,1,0)),black)
add(cyl(0,136,153,5,1,(0,1,0)),0x2467ae)
add(box(0,152,47.72,24,4,16),0x185bb0)
add(box(0,155,56,8,2,4),black)
save(group,'LC4-Vision.step')
(root.parent/'src/vision.js').write_text('const parts='+json.dumps(parts,separators=(',',':')))
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
for i,(s,b) in enumerate(solids):
    for j,(t,c) in enumerate(solids[:i]):
        if b.IsOut(c):continue
        prop=GProp_GProps()
        BRepGProp.VolumeProperties_s(BRepAlgoAPI_Common(s,t).Shape(),prop)
        assert prop.Mass()<1e-4,(i,j,prop.Mass())
print(len(parts),'solids; no volume overlap')

