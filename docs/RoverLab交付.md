# RoverLab 2.0 工作台交付

双击根目录 RoverLab.html，用桌面 Chrome 或 Edge 运行。单击「仿真」下的预设后运行。要验收新链路，在「场景」导入 [sprint.rlscene](sprint.rlscene)，确认后切到「组装」新建四驱，点一键装配，进入「代码」导入 [main.rover](../RoverLab/examples/main.rover)，点运行。在调参里改变 cruise 后点重跑，在「报告」查看最近两次结果。

## 审计与设计边界

入口 src/app.js 组合 Three.js、Rapier 和浏览器 DOM。build.cjs 用 esbuild 将依赖、WASM 和静态模型内嵌进 HTML。存量 vehicle 以 stock 或 asset 表示平台，bindings 绑定角色，hardware 关联型号，install 定位安装点，bench 记录台架数据。track 使用米制 points、extent、signs、surfaces。settings 提供感知策略、速度和停车距离，race 提供控制源、限时、碰撞和飞门。Session 每 10 ms 判定，通常每 50 ms 留帧。回放只查看记录。保留既有四镜头、地图、控制坞、赛况、感知、快捷键、硬件目录、性能曲线和桥接。

DOM 依赖按功能分布在 app、chrome、racePanel、opener、library、workshop。保留 world、stage、feed、map、metrics、play、report、scrub 及原有角色选择器，流程通过 data-tab 分发。硬件目录占用 results，测试报告独立使用 summaryPanel。删除地面绘制、地面用途指定及门布局编辑事件与控件，旧工程仍能显示既有场地。scenery 继续分开感知光照和夜间显示。X4 内置自动控制在离门转向时约束回漂，不改判定或门几何。

## 改动地图

- src/exchange.js、course.js、assets.js、opener.js、racePanel.js 处理版本 1 交换包、米制转换、预览与场景边界。复用 Three.js 自带的 fflate，无新依赖。参阅 [格式规范](文件格式.md) 和 [场景仿真手册](场景仿真手册.md)。
- src/blocks.js、assembly.js、workshop.js、physics.js 增加参数化件、功能适配、端口线、独立碰撞盒及本地库。examples/Assembly.rlrig、Quad.rlrig 为种子整机。
- src/controller.js、lab.js、app.js 实现编译、绑定、工程包、调参、扫描、测试记录、快照、自动保存及报告。airrace.js 修正默认自动飞行转向。
- src/index.html、style.css 重排流程、抽屉和控制坞。README.md、release.py、test_*.py 跟进新的导入和保存入口。verify_flow.py、verify_extended.py、verify_presets.py 为离线 Chrome 回归脚本。

## 控制脚本

文件夹入口 main.rover，单文件不超过 32 KB。# 开始行注释。require 列出使用的角色名。param 依次声明名称、默认值、下限、上限、步长、单位。forward 和 yaw 使用后缀表达式，操作符有 + - * / min max < >。例如 yaw = error kp * -1 * 计算负反馈。传感器为 error（循迹偏差 m）、dist（前距 m，无回波 999）、seen（无色 0、红 1、黄 2、绿 3）、vl、vr（m/s），另有 t、speed、stop。输出限制为 ±2 m/s 和 ±6 rad/s。编译器只接受直线指令，不提供文件访问和循环。脚本在地面自动控制时接管速度与转向，红牌和障碍处理须在脚本内定义。内置策略、手动和本机桥接仍可选。C / C++ / Python 通过 [本机编译启动器](../RoverLab/bridge/start-build.cmd) 选择可信的控制器源文件，在新工作台的代码页编译和重载。ROS 2 沿用[桥接流程](../RoverLab/bridge/README.md)。

## 操作与限制

- 参数化件点击放到默认位置，或拖放到视口。Ctrl 点选追加，Shift 拖框，双击聚焦。方向键每次 1 mm，Shift 上下调高度。旋转默认 90°，Shift 15°，Alt 输入角度。整机完整性提示与电气端口检查独立。拖放吸附以最近挂点距离为准，高亮包围盒。干涉使用 Rapier 检查自由件有向实体，轴孔、孔距和挂点占用另行计算。详见[配合约定](文件格式.md)。电气检查覆盖标称电压、协议与占用，不计算完整电路。
- 旧平台通过功能槽接收参数，同类传感器使用首个有效实例，地面电机按左右、旋翼按象限分配。自由摄像头、测距与循迹板使用实际安装偏航角。无自由摄像头时默认 192×112、10 fps。自由件的扭矩、质量、附着、电量和视觉处理预算按[硬件模型](文件格式.md)计算。硬件库的既有组件仍通过原有检查器编辑，不能使用全部自由件工具。自制件在同一浏览器本地保存，外观导入保留三角网格，不保留原始材质。
- 运行调整以提交为快照边界，撤销最多 60 份，并受约 2400 万字符预算限制。测试记录另存对应配置，轨迹抽样用于 A/B，逐帧复盘用赛况 JSON。自动保存使用当前浏览器 IndexedDB 单槽，在「场景」恢复。跨机器用工程包。大型模型随每次配置和记录复制，注意解压限制。扫描按顺序最多 30 组，横轴为参数递增，纵轴为成绩秒数，仅通过项参与最优值选择。
- 场景手册 1.0 覆盖平面循迹、刚性箱、标志与飞门，不处理连续地形、多材料接触或任意自定义判定表达式。地图预览按控制点绘制。限时和碰撞可在仿真面板覆盖，测试报告记录实际采用规则。

## 实测与回退

在 RoverLab 目录运行 node build.cjs 后用 Python Playwright 和本机 Chrome 离线验证。各阶段截图在工作区 output/playwright/s阶段号-宽度.png，三档为 1920×1080、1440×900、1366×768。

|阶段|已验证|
|---|---|
|一|场景坏包、预览、确认、四镜头、单步、复位、回放，直线 4.92 s|
|二|添加、镜像、复制、旋转、撤销重做、5 实例保存与读回|
|三|缺失接口诊断、脚本绑定、4.92 和 3.50 s 对照、CSV、赛况、报告、重开工程|
|四|三档八面板无横向溢出，画布尺寸匹配。拖放、端口占用、电压、协议、手拼车完赛、自动保存恢复。扫描 0.45 和 0.55 m/s 得 5.03 和 4.13 s|

verify_flow.py 4、verify_extended.py、test_import.py 检查离线交互与 STEP、GLB、STL 导入。verify_presets.py 实测智能车 77.97 s、嵌入式 21.88 s、X4 21.80 s，均零碰撞。原版 X4 在 3.89 s 撞首门右柱。node verify_performance.cjs 检查 1265 个性能数据包。测试未逐阶段穷举所有动态按钮，外网目录、实体设备与 ROS 2 未做端到端验证。

公开版本从独立快照开始，历史测试截图和本机回退目录未随源码分发。可用上述脚本复测。
