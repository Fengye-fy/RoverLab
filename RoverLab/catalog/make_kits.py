"""Generate immutable component bundles. Geometry units are mm, +Y up, -Z forward."""
from pathlib import Path
import json
root=Path(__file__).parent
old=json.loads((root/'parts.json').read_text('utf-8-sig'))
kits=[]
dark=0x202936; green=0x098765; gold=0xffbf42; silver=0xb1c8d2; blue=0x177abc; red=0xd94849
def b(x,y,z,w,h,d,c,shape='box'):return [shape,x,y,z,w,h,d,c]
def disc(x,y,z,r,h,c,axis='y'):return b(x,y,z,r*2,h,r*2,c,axis)
def board(w,h,c):
    return [b(0,0,0,w,h,1.6,c)]+[disc(i*(w/2-2),j*(h/2-2),-.9,1.4,.25,gold,'z') for i in (-1,1) for j in (-1,1)]
def add(id,name,kind,bus,params,note,model,pins,mass,driver,source,platform):
    kits.append(dict(id=id,version='2.0.0',name=name,kind=kind,bus=bus,params=params,note=note,
        kit=dict(shapes=model,pins=pins,grams=mass,file=driver,code=source.strip()+'\n',platform=platform)))
pi="""# Raspberry Pi OS, python3-picamera2. Returns OpenCV-compatible BGR frames.
from picamera2 import Picamera2
class Camera:
    def __init__(self,index=0):
        self.cam=Picamera2(index)
        self.cam.configure(self.cam.create_video_configuration(main={'format':'RGB888','size':(640,480)}))
        self.cam.start()
    def read(self):
        return self.cam.capture_array()
    def close(self):
        self.cam.stop()
        self.cam.close()
if __name__=='__main__':
    camera=Camera()
    try:print(camera.read().shape)
    finally:camera.close()
"""
usb="""import cv2
class Camera:
    def __init__(self,index=0):
        self.cam=cv2.VideoCapture(index)
        if not self.cam.isOpened():raise OSError('UVC unavailable')
    def read(self):
        ok,frame=self.cam.read()
        if not ok:raise OSError('No frame')
        return frame
    def close(self):
        self.cam.release()
if __name__=='__main__':
    camera=Camera()
    try:print(camera.read().shape)
    finally:camera.close()
"""
csi=[['1,4,7,10','GND'],['2/3','CSI D0 −/+'],['5/6','CSI D1 −/+'],['8/9','CSI CLK −/+'],['11/12','CAM_IO0 / CAM_IO1'],['13/14','SCL / SDA'],['15','3V3 · 模组端 15 针，Pi 5 使用 22→15 排线']]
for id,name,fov,r in [('pi-cam3','Camera Module 3 标准',41,6),('pi-cam3-wide','Camera Module 3 广角',67,7),('pi-cam2','Camera Module 2',48.8,5),('usb-camera','USB 广角 · UVC',80,8)]:
    u=id=='usb-camera'
    model=board(32 if u else 25,24,blue if u else green)+[b(0,0,-3,13,13,5,dark),disc(0,0,-6,r,5,dark,'z'),disc(0,0,-8.6,r*.79,.6,silver,'z'),disc(0,0,-9,r*.66,.6,0x142850,'z'),disc(-1,1,-9.4,1,.3,0x409ec0,'z'),b(0,-8,2,18,4,3,silver)]
    for x in (-9,9):
        for y in [-4,0,4]:model.append(b(x,y,-1.35,2,1,1,dark))
    add(id,name,'camera','USB / UVC' if u else 'CSI-2',{'fov':fov},'通用 UVC 视场估值' if u else '模组端排线定义 · 垂直视场取全幅规格，图像裁切会改变视场',model,
        [['USB-A 1','VBUS'],['2 / 3','D− / D+'],['4','GND · 使用成品 USB 线']] if u else csi,12 if u else 5,
        'uvc.py' if u else 'picam.py',usb if u else pi,'Python · OpenCV' if u else 'Pi OS · Picamera2')
pins=[['VIN','Pi 3V3 · 带稳压和电平转换的 Adafruit 模块'],['GND','Pi GND'],['SDA','Pi GPIO2 / I²C SDA'],['SCL','Pi GPIO3 / I²C SCL']]
for id,name,dist,cone,c in [('vl53l1x','VL53L1X',4,27,blue),('vl53l0x','VL53L0X',2,25,green),('vl6180x','VL6180X',.1,20,0x815fbb)]:
    code=f"""# Call read() at the sensor's measurement rate. None means no fresh valid sample.
import board, adafruit_{id}
class Range:
    def __init__(self):
        self.dev=adafruit_{id}.{name}(board.I2C())
"""
    if id=='vl53l1x':
        code+="""        self.dev.distance_mode=2
        self.dev.timing_budget=100
        self.dev.start_ranging()
    def read(self):
        if not self.dev.data_ready:return None
        try:cm=self.dev.distance
        finally:self.dev.clear_interrupt()
        return cm/100 if cm and 0<cm<=400 else None
    def close(self):
        self.dev.stop_ranging()
"""
    else:
        code+=f"""    def read(self):
        mm=self.dev.range
        return mm/1000 if mm and 0<mm<={int(dist*1000)} else None
    def close(self):
        pass
"""
    model=board(22,17,c)+[b(0,1,-1.5,6,3.8,1.6,dark),b(-1.2,1,-2.4,1,1,.3,0x663e9b),b(1.2,1,-2.4,1,1,.3,silver),b(0,-5,-1.6,13,2,2,dark)]
    for j in range(4):model.append(b((j-1.5)*2.54,-5,-4,.7,.7,5,gold))
    add(id,name,'range','I²C · 0x29',{'maxM':dist,'cone':cone},'近距探头，不能覆盖默认停车距离' if dist<.31 else '视场与量程用于近似仿真 · 不连接裸芯片',model,pins,4,id+'.py',code,'Pi · Blinka + adafruit-circuitpython-'+id)
add('tfmini-s','TFmini-S','range','UART · 115200',{'maxM':12,'cone':2},'默认厘米数据帧，独立 3.3 V TTL 串口。收发距离按米返回。',[
 b(0,0,0,42,16,15,dark),b(0,0,-8,40,14,2,silver)]+[disc(x,0,-10,6,4,dark,'z') for x in (-10,10)]+[disc(x,0,-12,4,1,0x323878,'z') for x in (-10,10)],
 [['1 黑','GND · 共地'],['2 红','稳压 5 V'],['3 白 RX','只读时留空'],['4 绿 TX','USB-TTL RX · 3.3 V 逻辑']],5,'tfmini.py',"""
import serial
def parse(frame):
    if len(frame)!=9 or frame[:2]!=b'YY' or sum(frame[:8])%256!=frame[8]:return None
    cm=int.from_bytes(frame[2:4],'little')
    strength=int.from_bytes(frame[4:6],'little')
    return cm/100 if 10<=cm<=1200 and 100<=strength<65535 else None
class Range:
    def __init__(self,port):
        self.link=serial.Serial(port,115200,timeout=.08)
    def read(self):
        self.link.reset_input_buffer()
        data=self.link.read(18)
        for i in range(len(data)-8):
            m=parse(data[i:i+9])
            if m is not None:return m
        return None
    def close(self):
        self.link.close()
""",'Python · pyserial')
for rpm in (100,200,300):
    model=[b(-24,0,7,18.6,22,37,gold),b(-24,0,39,18,19,27,silver),disc(-16,0,0,2.7,16,silver,'x'),disc(0,0,0,32.5,26,dark,'wheel'),disc(0,0,0,21,27,gold,'wheel'),disc(0,0,0,6,28,silver,'wheel')]
    import math
    for j in range(6):model.append(disc(0,round(13*math.sin(j*math.pi/3),2),round(13*math.cos(j*math.pi/3),2),3,27.5,dark,'wheel'))
    add('tt-'+str(rpm),'TT 轮组 · '+str(rpm)+' rpm','drive','DRV8833 / PWM',{'rpm':rpm,'tauMs':{100:85,200:55,300:45}[rpm]},'65 mm 轮 · 电机时间常数估值。每侧共用控制信号，独立输出。',model,
      [['AIN1 / AIN2','PB0 PWM / PB15 · 左侧'],['BIN1 / BIN2','PB1 PWM / PB13 · 右侧'],['nSLEEP','PB14，共用使能'],['AOUT1/2','左电机两线，每桥一台'],['BOUT1/2','右电机两线，每桥一台'],['VM / GND','LC4 电机电源 / 共地，勿直连 GPIO']],65,'motor.c',(root.parent/'hardware/src/motor.c').read_text(encoding='utf-8-sig'),'STM32 HAL · 替换 LC4 工程 src/motor.c，依赖项目头文件')
for id,pitch in [('lc4-line',12.7),('line-8',8),('line-15',15)]:
    model=[b(0,0,0,pitch*6+12.7,1.6,27.94,green),b(0,5,7,24,8,8,dark)]
    for i in range(-3,4):
        model.extend([b(i*pitch,-4,0,7,6,8,dark),disc(i*pitch,-7,0,2,.7,0x365582),b(i*pitch,1,-7,3,1,2,silver)])
    add(id,'TCRT5000 × 7 · '+str(pitch)+' mm','line','ADC × 7',{'pitch':pitch},'LC4 的 12 针线序，紧凑或宽幅版本为假设同线序的仿真变体。',model,
     [['1 / 2','GND'],['3 / 4','5V 红外 / 3V3 上拉'],['5','PB8 · IR_EN']]+[[str(i+6),f'S{i+1} → PA{i}'] for i in range(7)],13,'linesensor.c',(root.parent/'hardware/src/linesensor.c').read_text(encoding='utf-8-sig'),'STM32 HAL · 依赖 LC4 ADC DMA 初始化与 linesensor.h')
# Drone definitions describe only virtual simulation interfaces.
for spin,color in [('cw',red),('ccw',blue)]:
    add('rotor-'+spin,'五寸动力组 · '+spin.upper(),'rotor','仿真电调',{'thrust':6,'spin':1 if spin=='cw' else -1},'从上方看旋向 · 推力为示例值，含电调与桨。',[
      disc(0,5,0,13,10,dark),disc(0,13,0,12,8,color),disc(0,19,0,4,8,silver),b(0,22,0,126,2.5,13,dark,'blade'),b(0,24,0,16,2,16,color,'blade')],
      [['ESC.in','仿真归一化指令 0–1'],['Rotor.out','垂直推力 N'],['Dir','俯视 '+spin.upper()]],40,'rotor_sim.py','def thrust(command):\n    return 6*min(1,max(0,command))**2','Python · 纯仿真，无电调输出')
add('quad-fc','X4 姿态控制器','fc','模拟 IMU',{'tilt':20,'yaw':95},'虚拟自稳控制器，含姿态传感器。',[b(0,0,0,40,2,40,green),b(0,2,0,14,3,14,dark),b(0,2,17,10,4,7,silver)]+[b(i*13,2,j*4,3,3,2,gold) for i in [-1,1] for j in range(-3,4)],
    [['M1 / M3','左前 / 右后 CW'],['M2 / M4','右前 / 左后 CCW'],['IMU','仿真姿态反馈'],['ALT','仿真高度反馈']],18,'fc_sim.py','def limit(roll,pitch,yaw_rate):\n    return tuple(max(-k,min(k,x)) for x,k in zip((roll,pitch,yaw_rate),(20,20,95)))','Python · 纯仿真姿态限幅')
add('quad-pack','4S 虚拟电源','power','仿真供电',{'wh':22.2},'能耗用简化功率估算，不用于确定实机续航。',[b(0,0,0,52,25,80,0x3b526c),b(0,13,0,42,1,65,gold),b(0,14,0,12,1,74,dark)],
    [['BAT','仿真能量输入 Wh'],['SOC','仿真余量 %']],178,'energy_sim.py','def remaining(wh,watts,dt):\n    return max(0, wh-max(0,watts)*dt/3600)','Python · 纯仿真能量积分')
(root/'kits.json').write_text(json.dumps(kits,ensure_ascii=False,indent=1),encoding='utf8')
print(len(kits),'kits')

