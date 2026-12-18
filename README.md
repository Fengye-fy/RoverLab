# RoverLab 2.0

面向智能车、嵌入式和无人机竞赛的仿真工作台。导入赛场，装配硬件，绑定控制器，运行测试并对比结果。

下载并解压本仓库，在桌面 Chrome 或 Edge 打开 [RoverLab.html](RoverLab.html)。在「场景」中选择智能车、嵌入式或 X4 预设即可运行。也可以导入 [直线标定场](docs/sprint.rlscene) 和 [示例控制脚本](RoverLab/examples/main.rover)。

- [工作台说明](RoverLab/README.md) · [控制器与本机编译](RoverLab/bridge/README.md)
- [场景仿真手册](docs/场景仿真手册.md) · [文件格式](docs/文件格式.md) · [硬件库与数据来源](RoverLab/catalog/README.md)
- [LC4 四驱平台](LC4/README.md) · [LineCar 机械模型](cad/STEP/)

在 `RoverLab` 目录运行 `npm ci` 和 `node build.cjs` 可重新构建根目录的离线版。仅在本机编译并执行你信任的控制器。

### 许可与分发

本项目自有代码采用 [MIT 许可证](LICENSE)。第三方库和数据沿用各自许可，详见 [第三方声明](THIRD_PARTY.md)。公开版本提供通用 CAD 文件和生成脚本。SolidWorks 原生文件、生产部署配置、数据库和 PCB 缓存未包含在快照中。运行 PCB 校验工具前先用 `pcb/tools/build.py` 生成本地缓存。

---

## 循迹小车 LineCar（STM32F103C8T6 + TB6612 + 7 路 TCRT5000 模拟循迹）

两轮差速 + 前万向球的循迹小车。机械建模、两块 PCB、单片机程序和硬件清单都在这个文件夹里。

![整车](cad/效果图_1_右后方.jpg)

## Pro V2 升级版

[装配、增购物料、接线与试车](docs/Pro装配与试车.md) · [主板文件](pcb/pro/) · [原理图](pcb/pro/LineCar-Pro_schematic.png) · [已编译固件](firmware/bin/)

Pro 版增加双轮编码器反馈、陀螺仪辅助出环和前方测距停车。下文的原板清单与整车 CAD 仍对应 V1。Pro 主板未实物打样。

## 文件夹里有什么

| 位置 | 内容 | 用途 |
|---|---|---|
| `docs/硬件清单.xlsx` / `.md` | 整车采购清单（约 ¥160） | 照着买 |
| `docs/装配与调试.md` | 下单、打印、焊接、组装、下载、校准、调 PID 的步骤 | 照着做 |
| `pcb/main/LineCar-Main_gerber_jlc.zip` | 主控底板 Gerber（70×100mm，双层） | 直接上传嘉立创下单 |
| `pcb/sensor/LineCar-Sensor_gerber_jlc.zip` | 循迹传感器板 Gerber（88.9×27.94mm） | 直接上传嘉立创下单 |
| `pcb/*/*_BOM.csv`、`*_CPL.csv` | 嘉立创 SMT 贴片用的 BOM 和坐标文件 | 想让嘉立创焊贴片件时上传 |
| `pcb/*/*.kicad_pcb` | PCB 源文件（KiCad 格式） | 嘉立创EDA：文件 → 导入 → KiCad，可继续修改 |
| `pcb/原理图.pdf` | 两块板的原理图（A3） | 看电路、写报告 |
| `pcb/*/*_top.png`、`*_bottom.png` | PCB 正反面预览 | |
| `pcb/*/DRC_report.txt` | 设计规则检查结果（0 错误） | |
| `cad/tools/build_cad.py` | 使用本机 SolidWorks 重新生成零件及装配 | Python |
| `cad/STEP/` | 同上的 STEP 通用格式 | 其它 CAD 软件 |
| `cad/STL_3D打印/` | 底盘、万向球座、传感器垫片 | 3D 打印 |
| `cad/效果图_*.jpg` | 整车效果图（右后方/底部/侧视/俯视/仰视） | 写报告 |
| `firmware/` | 单片机程序（VS Code + PlatformIO，HAL 库） | 编译下载 |

## 方案

- **主控**：STM32F103C8T6 蓝色核心板，插在底板的两排排母上
- **电机驱动**：TB6612FNG（直接焊在底板上），PWM 20kHz
- **传感器**：7 路 TCRT5000，间距 12.7mm，模拟量接 ADC，加权平均算出线的位置（比数字循迹细得多）
- **控制**：PID + 弯道自动减速 + 丢线朝最后方向找线 + 十字路口直行；参数可以通过串口/蓝牙在线改，并存进 Flash
- **电源**：2 节 18650（7.4V）→ 自恢复保险丝 → AO3401 防反接 → TB6612 / AMS1117-5.0；3.3V 由核心板提供
- **人机**：0.96 寸 OLED（显示电压、参数、7 路传感器柱状图）、2 个按键、蜂鸣器、串口/蓝牙口
- **机械**：3D 打印底盘（电机座、铜柱孔、传感器孔、走线孔一体），TT 电机 + 65mm 轮，16mm 钢珠万向球；传感器在驱动轴前方 125mm，离地 6mm

## 引脚分配（PCB、程序 `firmware/include/config.h`、原理图三者一致）

| 功能 | 引脚 | 功能 | 引脚 |
|---|---|---|---|
| 循迹 S1..S7（S1 = 车头方向看最左） | PA0..PA6 | 电池电压（Vbat/3） | PA7 |
| PWMA / PWMB（TIM3_CH3/CH4） | PB0 / PB1 | AIN1 / AIN2 | PB15 / PA8 |
| BIN1 / BIN2 | PB13 / PB12 | STBY | PB14 |
| OLED SCL / SDA（I2C2） | PB10 / PB11 | 串口 TX / RX（USART1） | PA9 / PA10 |
| KEY1 / KEY2 | PB5 / PB6 | 蜂鸣器 / 红外灯使能 | PB7 / PB8 |

传感器排线（2×6 牛角座，两头同向）：1、2 GND｜3 +5V｜4 +3V3｜5 IR_EN｜6..12 S1..S7

## 操作

- **KEY1** 短按：发车；运行中一按下就停车（不用等松手，按住不放也会停）；校准中按下：取消校准，保留原来的校准值；待机时长按：切换速度档（慢/中/快，蜂鸣器响 1/2/3 声）
- **KEY2** 短按：自动校准（车放在黑线上，会原地左右摆约 2 秒）；长按：手动校准（手推车扫过黑线几次，再短按 KEY2）
- 串口/蓝牙 115200：`show` `go` `stop` `cal` `save` `raw` `log 1` / `log 0` `kp 0.30` `ki 0` `kd 0.010` `spd 480`

## 相切圆环模式（试验功能）

适合直线旁与直线相切的圆环。车从直线起步，七路传感器连续 8 ms 检出两组分开的黑线后，根据分布判断进环方向。通过合线段时保持选边，沿单线行驶一段后，再遇分叉就选另一侧出环。每次发车都清空上次的绕环状态。

1. 烧录后先校准，在距离切点约 70 cm 的直线上对正。初次建议用 18 mm 黑胶带、25 cm 半径试车。
2. 待机时用 115200 波特率串口依次发送 `ring 1`、`spd 350`、`show`，确认出现 `ring=1`，再短按 KEY1 发车。运行中按 KEY1 停车。
3. 待机发送 `ring 0` 恢复普通模式。模式不随 `save` 写入 Flash。没有串口时，可把 `firmware/include/config.h` 的 `RING_DEFAULT` 改为 1 再编译烧录。

**使用限制**  只适用于能分辨出两组黑线的相切环。普通岔路、反光或断续黑线可能引起误判。没有轮速编码器，程序以速度指令和时间估算离开合线段的距离。如果同一处重复绕圈，可先检查校准和胶带宽度，再小幅调高 `RING_CLEAR_TRAVEL`。若小环绕完仍不出环，可能是锁定太久，可调低该值。实车需验证电池电压、轮胎抓地和环境光的影响。

![中档相切双环仿真](firmware/test_host/rings.png)

在 `firmware/test_host` 下运行 `sh run_tests.sh` 可复测原赛道及半径 18、20、25、30、35、40 cm 的双环。每种半径分别跑慢、中、快三档，18 次仿真全部完成，未进入丢线搜索。运行 `python plot_rings.py` 可重新生成上图（需 NumPy 和 Matplotlib）。

## 验证情况

| 项目 | 做了什么 | 结果 |
|---|---|---|
| 程序算法 | 单元测试（归一化、位置、校准、PID、控制逻辑） | 全部通过 |
| 主程序逻辑 | 硬件换成假的，在电脑上测按键停车、校准取消、`spd`/`save` 命令、低电压提示（`firmware/test_host/test_main.c`） | 全部通过 |
| 程序闭环 | 电脑上的运动学仿真，赛道含 S 弯、急弯、直角、连续直角 | 三个速度档都跑完全程，没丢线，最大偏差 10~16mm（`firmware/test_host/sim_result.png`） |
| 程序语法 | 全部源码用 HAL 桩头文件 + gcc `-Wall -Wextra` 检查 | 0 警告 |
| PCB | 自动布线后做间距/短路/板边/连通性检查 | 两块板都是 0 错误、全部网络连通 |
| Gerber | 用独立解析器把 Gerber 重新画出来和设计逐像素比对，核对钻孔数 | 一致 |
| 3D | SolidWorks 整车装配干涉检查 | 0 处干涉 |

**没验证过、需要你注意的：**
1. 原板和 Pro 固件均通过 PlatformIO ARM 编译，尚未烧录实车。默认编译环境为原板 bluepill，Pro 选择 pro。
2. **核心板引脚顺序**按最常见的 Blue Pill 设计（一排 B12…3V3、另一排 VB…G）。插之前把核心板上印的引脚名和底板丝印对一下，USB 口朝车尾。
3. **OLED 针脚顺序**按最常见的 GND VCC SCL SDA；底板 J5 丝印从左到右是 SDA SCL VCC GND（OLED 反着插，屏幕朝车头伸出去）。有的 OLED 是 VCC GND 顺序，买的时候看一眼。
4. **TT 电机安装孔**各厂家略有差别，电机座上做了斜长孔，同时兼容两种常见孔位。
5. PCB 检查用的是我自己写的检查程序（不是 KiCad/嘉立创的 DRC）。下单时嘉立创会再自动做一次 DFM 检查；导入嘉立创EDA 后也可以再跑一遍 DRC。

## 重新生成

- PCB：`cd pcb/tools`，`python build.py all`（约 2 分钟），`python check_gerber.py`，`python schematic.py`
- 3D：`cd cad/tools`，`python build_cad.py`（会自动启动 SolidWorks，约 3 分钟），`python render_views.py`
- 程序检查：`sh firmware/test_host/run_tests.sh`
- 硬件清单：`python docs/make_bom.py`
