"""Independent nominal copper distances before ground pour. Requires Shapely 2."""
from pathlib import Path
import pickle
from shapely.geometry import Point, LineString, box
from shapely import STRtree
import pro_board

board = pro_board.build()
folder = Path(__file__).resolve().parents[1] / "pro"
with (folder / ".board.pkl").open("rb") as f:
    data = pickle.load(f)
for side in "FB":
    shapes = []
    for p in board.pads():
        if side not in p.layers:
            continue
        x,y,w,h = p.x,p.y,p.w/2,p.h/2
        if p.shape in ("rect","roundrect"):
            g, r = box(x-w,y-h,x+w,y+h), 0
        elif p.shape == "circle":
            g, r = Point(x,y), max(w,h)
        else:
            assert p.shape == "oval"
            r = min(w,h)
            g = LineString([(x-w+r,y-h+r),(x+w-r,y+h-r)])
        shapes.append((g, r, p.net or (p.comp.ref+p.num)))
    shapes.extend((Point(v.x,v.y), v.d/2,v.net) for v in data["vias"])
    shapes.extend((LineString(t.pts),t.width/2,t.net) for t in data["tracks"] if t.layer==side)
    tree = STRtree([g for g,r,n in shapes])
    limit = max(r for g,r,n in shapes)
    best = (999,)
    for i,(g,r,n) in enumerate(shapes):
        for j in tree.query(g, predicate="dwithin", distance=limit+r+0.4):
            h,s,m = shapes[j]
            if i < j and n != m:
                best = min(best, (g.distance(h)-r-s,n,m))
    print("%s layer minimum before pour %.5f mm (%s / %s)" % (side,*best))
    if best[0] < 0.2-1e-6:
        raise SystemExit(1)

