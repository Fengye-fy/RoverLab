"""LC4 Vision upper controller. No motor start command. Defaults to dry run."""
import argparse
import json
import time
from pathlib import Path
import cv2
import numpy as np

def classify(bgr):
    frame=cv2.resize(bgr,(192,112),interpolation=cv2.INTER_AREA)
    hsv=cv2.cvtColor(frame,cv2.COLOR_BGR2HSV)
    hue,sat,val=cv2.split(hsv)
    valid=(sat>120)&(val>130)
    best=134
    kind=None
    for name,mask in [('red',(hue<9)|(hue>170)),('yellow',(hue>=17)&(hue<36)),('green',(hue>=40)&(hue<90))]:
        n,_,stats,_=cv2.connectedComponentsWithStats((mask&valid).astype(np.uint8))
        for x,y,w,h,area in stats[1:n]:
            if area>best and .38<w/h<1.9 and area>.42*w*h:
                best=area
                kind=name
    return kind

class Supervisor:
    def __init__(self,stop):
        self.stop=stop
        self.slow=False
        self.until=0
        self.next_stop=0
        self.last=None
        self.count=0
        self.armed=True
        self.clear=0
        self.blocked=True
    def tick(self,sign,meters,now):
        if meters is None or not np.isfinite(meters) or meters<=0:
            self.blocked=True
            return 'X'
        if sign==self.last:self.count+=1
        else:self.count=1
        self.last=sign
        if not sign and self.count>=6:self.armed=True
        if sign and self.count==2 and self.armed:
            self.armed=False
            if sign=='red' and now>=self.next_stop:
                self.until=now+2
                self.next_stop=now+5
            if sign=='yellow':self.slow=True
            if sign=='green':self.slow=False
        if meters<=self.stop:
            self.blocked=True
            self.clear=0
        elif meters>self.stop+.05:
            self.clear+=1
            if self.clear>=3:self.blocked=False
        else:self.clear=0
        if self.blocked or now<self.until:return 'H'
        return 'L' if self.slow else 'C'

def run():
    ap=argparse.ArgumentParser()
    ap.add_argument('project',type=Path)
    ap.add_argument('--serial',help='USB UART port. Without this option no commands are transmitted.')
    ap.add_argument('--camera',type=int,default=0,help='V4L2 camera index')
    ap.add_argument('--picamera',action='store_true')
    args=ap.parse_args()
    cfg=json.loads(args.project.read_text(encoding='utf8'))
    v=cfg['vehicle']
    if (cfg.get('kind')!='RoverLab' or cfg.get('version')!=1 or v.get('stock')!=0
        or cfg['settings']['policy']!='fusion'
        or not {'left','right','camera','line','range'}.issubset(v['bindings'].values())):
        raise SystemExit('Select LC4 Vision with all devices bound and fusion enabled.')
    stop=cfg['settings']['stop']
    if not .12<=stop<=.65:raise SystemExit('Invalid stop distance')
    brain=Supervisor(max(.31,stop))
    import board,adafruit_vl53l1x
    tof=adafruit_vl53l1x.VL53L1X(board.I2C())
    tof.distance_mode=2
    tof.timing_budget=100
    tof.start_ranging()
    if args.picamera:
        from picamera2 import Picamera2
        cam=Picamera2()
        cam.configure(cam.create_video_configuration(main={'format':'RGB888','size':(640,480)}))
        cam.start()
    else:
        cam=cv2.VideoCapture(args.camera)
        cam.set(cv2.CAP_PROP_BUFFERSIZE,1)
    link=None
    if args.serial:
        import serial
        link=serial.Serial(args.serial,115200,timeout=.1,write_timeout=.1)
    meters=None
    stamp=-100
    try:
        while True:
            start=time.monotonic()
            frame=cam.capture_array() if args.picamera else cam.read()[1]
            if frame is None:raise RuntimeError('Camera unavailable')
            if tof.data_ready:
                cm=tof.distance
                tof.clear_interrupt()
                meters=cm/100 if cm is not None else None
                stamp=time.monotonic()
            now=time.monotonic()
            sign=classify(frame)
            permit=brain.tick(sign,meters if now-stamp<.27 else None,now)
            if now-start>.25:permit='X'
            if link:link.write(('V:'+permit*2+'\n').encode('ascii'))
            print(f'{now:.2f}  {str(sign):7}  {meters} m  {permit}',flush=True)
            time.sleep(max(0,.1-(time.monotonic()-start)))
    finally:
        if link:
            link.write(b'V:XX\n')
            link.close()
        tof.stop_ranging()
        if args.picamera:cam.stop()
        else:cam.release()

if __name__=='__main__':run()

