import numpy as np
from vision import classify, Supervisor
for bgr,expected in [((60,36,255),'red'),((10,203,255),'yellow'),((120,246,19),'green'),((100,100,100),None)]:
    frame=np.zeros((112,192,3),np.uint8)
    frame[20:41,80:101]=bgr
    assert classify(frame)==expected
brain=Supervisor(.31)
def send(label,t,n=2,dist=1.0):
    for i in range(n):state=brain.tick(label,dist,t+.1*i)
    return state
assert send(None,0,4)=='C'
assert send('yellow',1)=='L'
assert send(None,2,7)=='L'
assert send('green',3)=='C'
assert send(None,4,7)=='C'
assert send('red',5)=='H'
assert send('red',6)=='H'
assert send('red',7.5)=='C'
assert send(None,8,1,.25)=='H'
assert send(None,9,1,.32)=='H'
assert send(None,10,3)=='C'
assert send(None,11,1,None)=='X'
print('Color recognition, speed memory, timed stop, range hysteresis and stale data checks passed.')
