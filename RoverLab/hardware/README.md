# LC4 Vision · 实车集成草案

[整车 STEP](LC4-Vision.step) · [视觉固件](LC4-Vision.bin) · [树莓派程序](vision.py) · [基础车装配与接线](../../LC4/README.md)

保留 LC4 四轮底盘、每轮一路 DRV8833、STM32F103C8T6、七路反射板、KEY1/2、蜂鸣器及原车供电。增加独立视觉计算层。预算不再限制在 ¥200。此版未加工、未烧录、未通电。97 个简化实体通过几何有效性与体积交叠检查；线束、紧固件、真实散热器、电源负载、结构刚性与翻车风险未验证。

## 新增件和连接

| 新增部件 | 用途和连接 |
|---|---|
| Raspberry Pi 5、存储卡、主动散热器 | 上层运行 Python。计算板外包络约 85 × 56 mm，安装前按[官方尺寸图](https://pip-assets.raspberrypi.com/categories/892-raspberry-pi-5/documents/RP-008348-DS-10-raspberry-pi-5-product-brief.pdf)复测端口和支柱 |
| Camera Module 3 标准版、适配 Pi 5 的相机排线 | 接 CAM/DISP，镜头面向车头。模型光心约离地 153 mm。建议实测校正俯角和颜色。可改用 USB UVC 摄像头。[相机连接与规格](https://www.raspberrypi.com/documentation/accessories/camera.html) |
| VL53L1X 测距模块 | 选兼容 3.3 V 的 I²C 转接板，接 Pi 3V3、GND、GPIO2 SDA、GPIO3 SCL。光路在车头前缘，避免被车身挡住。[ST 规格](https://www.st.com/en/imaging-and-photonics-solutions/vl53l1X) |
| USB 转 3.3 V TTL 串口 | Pi 的 USB 转接器 TX 接 STM32 PA10，GND 共地。不接 VCC。需要回读时 RX 接 PA9。115200 8N1，严禁 RS-232 电平 |
| 独立 Pi 供电 | 初测使用符合[官方要求](https://www.raspberrypi.com/documentation/computers/getting-started.html)的 5 V / 5 A USB-C 电源。移动版需独立验证电池、转换器、线缆、协议和散热；不接 LC4 的小功率稳压板，不把两路正极并联 |
| 上层托板和相机支架 | CAD 为布局包络。托板 98 × 76 × 3 mm，四支柱位于 x = ±44、y = 1 和 67 mm。上层跨过原控制板，给按键和插头留出检修入口，必要时外移 KEY1。实物应使用绝缘紧固件并另设易触及的电机断电开关。立柱避开传感器过线孔，试装核对相机排线弯曲空间 |

## 控制链

1. 上位机读取保存的 RoverLab 工程，核对内置 LC4 Vision、融合策略和五类硬件角色。采用工程的测距门限，实车下限为 31 cm。车轮接线与传感器管脚固定按 LC4 方案，模型编号不直接指定 GPIO。网页内车速、镜头角度和几何参数不写入实车。其他车型需要适配其驱动协议。
2. 摄像头帧缩放到 192 × 112，OpenCV HSV 阈值和连通域检测红、黄、绿牌。树莓派读取 ToF，近障进入保持，连续三次超过阈值 5 cm 后解除。仅在受控环境搭配约定颜色信号使用。输出不适用于公共道路、人员防护或安全停车。
3. 树莓派约每 100 ms 经串口发送一行许可。V:CC 允许常速上限 400；V:LL 限制基础指令 240；V:HH 临时停止驱动，许可恢复会自动续行；V:XX 退出运行。无有效测距或测距过期走退出分支。某些传感器在空旷或低反射场景会报告无效值，需先在实际场地验证。未收到新许可超过 350 ms 时 STM32 回到待机。程序崩溃、链路中断后需重新按 KEY1。串口 go 和 cal 不触发发车或自动校准。临时保持期间不要接触车轮，停车为撤去动力，会滑行。
4. 物理车的 2 ms 循迹和电机输出由 STM32 控制。按 KEY1 可终止运行，KEY2 用于校准。试验车没有机械制动、冗余避障或独立安全控制器。模拟场地终点由程序判定，实车没有地图终点，需要操作者停车。

## 台架步骤

- Pi 上准备 Raspberry Pi OS、Python、OpenCV、NumPy、pyserial、Adafruit Blinka 和 adafruit-circuitpython-vl53l1x。CSI 方案另需 Picamera2。启用 I²C，按[测距库示例](https://docs.circuitpython.org/projects/vl53l1x/en/latest/examples.html)单测模块，先检查相机颜色顺序。
- 先拔掉电机，只接逻辑电源。hardware 下执行 pio run -t upload，或用 ST-Link 将 LC4-Vision.bin 写入 0x08000000。长按 KEY2 手动校准。无需串口的原 LC4 固件与本版本运行条件不同。
- 先运行 python vision.py ../examples/Harbor.json --picamera，默认只打印识别和许可。USB 摄像头改用 --camera 0。分别拿色牌、障碍物测试并遮挡测距，检查状态变化。普通光照下颜色阈值需针对相机调整。
- 架空车轮，断电接电机，核对串口设备后才加 --serial /dev/ttyUSB0。确认常速许可后按 KEY1，依次验证方向、按键停车、丢线停车、断串口停车，再考虑封闭低速落地测试。摄像头数据延迟、实际刹停距离和载重必须单独测量。
- 测试 python test_vision.py 使用合成色块验证分类和决策。主机测试使用 Zig 0.13 或兼容 C 编译器，例如 `zig cc -Itest_host/stub -Iinclude test_host/test_permit.c src/ui.c src/motor.c src/storage.c src/linesensor.c src/pid.c src/control.c -o test_permit.exe`。测试使用模拟 GPIO 和计时器，无真实电机。

