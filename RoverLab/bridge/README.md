# RoverLab 本机算法桥

仅供仿真联调。桥接只在本机监听，算法由启动命令选定。请只运行自己信任的脚本和程序。同一时间只打开一个桥接窗口、一个仿真页面，ROS 模式另开一个算法窗口。无需部署服务器。

## 首次运行

1. Windows 上准备 Python 3.10+。若提示缺少 websockets，在此目录打开终端运行 `python -m pip install -r requirements.txt`。
2. 从下表选一行双击启动。等终端显示“就绪”。
3. 双击项目根目录下的 **RoverLab.html**，在“竞赛”选择预设，将“控制方式”改为“本机算法 / ROS 2”。点击“连接本机”，看到“已连接”再点“运行”。建议先用 1×。
4. 修改算法时先暂停并断开连接，终端按 Ctrl+C 退出，重新启动桥接后复位并连接。

| 启动方式 | 建议预设 | 算法文件与作用 |
| --- | --- | --- |
| `start-python.cmd` | 嵌入式或无人机 | `examples/control.py` 七路循迹或按三维门心飞行 |
| `start-c.cmd` | 嵌入式 | `examples/line.c` 七路 12 位等效 ADC、轮速 PI、双路 PWM |
| `start-cpp.cmd` | 智能车 | `examples/vision.cpp` 从 RGB 帧统计红黄绿像素，结合循迹停车或限速 |
| `start-ros.cmd`，另开 `ros-follow.cmd` | 无人机或嵌入式 | `examples/ros_control.py` 用 ROS 2 消息调用 Python 示例 |

C 和 C++ 脚本需要 PATH 中的 MinGW gcc 和 g++，编译结果写入系统临时目录。ROS 脚本使用 WSL 的 Ubuntu-24.04 和 ROS 2 Jazzy。只有桥接窗口时 ROS 不会自动发运动指令。示例飞行使用仿真位置和目标真值，经过最后一扇门后发出降落指令。全程无目标的场地默认悬停。示例用于检查接口和调参，未验证具体赛道成绩。

## 接入自己的算法

在本目录执行以下命令之一，路径换成自己的文件。

```powershell
python bridge.py --python examples/control.py
python bridge.py --native "$env:TEMP\roverlab-line.exe"
python bridge.py --ros --distro Ubuntu-24.04
```

Python 实现 `control(state)` 并返回字典，省略分量按零处理。C11 或 C++17 参照示例，在一个源文件中包含 `roverlab.h` 并调用 `rl_run(control)`。原生程序使用小端双精度数，与仿真器通过标准输入输出交换数据，请将调试信息写到 stderr。

- 每 50 ms 仿真时间调用一次。收到 `new_run` 时清空积分、历史目标等状态。`done` 是本局结束通知。桥接等算法返回期间仿真时间冻结。单次工作进程响应超过 1.5 秒，桥接断开并报错。
- `run`、`seq` 标识本局与帧序号。`time` 单位为秒，`platform` 是 `car` 或 `quad`。`position` 和下一门的 `target` 使用世界坐标 XYZ，`orientation` 为 XYZW 四元数。车体坐标依次为前、左、上。`linear`、`angular` 为机体系线速度和角速度。
- `line` 是从左到右七路 0–1 循迹值，数值越大说明越接近线。`wheels` 为左右轮线速度，单位 m/s。ADC 和轮速为软件模拟输入，无真实编码器脉冲或 MCU 定时器。`range`、`rangeMax` 单位为米，`energyWh` 为剩余能量。
- `image` 是可选的 192×112 RGB8 图像，约每 100 ms 仿真时间一帧。Python 收到 bytes，C/C++ 收到指针。`vision` 为仿真视觉识别结果。缺失数值或数组在 Python 中为 None，在 C 中为 NAN，缺失图像指针为空。
- 返回 `forward`、`left`、`up`（m/s）和 `yaw`（rad/s，左转为正）。小车仅用前进与转向，也可改发 `pwm: [左, 右]`，各为 −1 至 1，正值前进。飞行器接收 `land: true` 后进入降落流程。
- 浏览器通过 `ws://127.0.0.1:8766/` 发送 v1 JSON 文本帧。服务仅接受 Origin 为 `null` 的单个客户端，配合本地文件打开页面使用。Origin 检查不能替代身份验证，运行时请避免同时打开陌生的本地网页。

## ROS 2 Jazzy

本示例将 ROS_DOMAIN_ID 设为 **42**，仅在本机发现节点。请在独立仿真域中联调，勿与实机或其他时钟发布者共用。要接入自写的 rclpy 或 rclcpp 节点，保留 `start-ros.cmd`，关闭 `ros-follow.cmd`，在同一 WSL 发行版执行以下配置后启动自己的节点。节点如需仿真时钟，启动参数加 `--ros-args -p use_sim_time:=true`。

```bash
source /opt/ros/jazzy/setup.bash
export ROS_DOMAIN_ID=42 ROS_AUTOMATIC_DISCOVERY_RANGE=LOCALHOST
unset ROS_STATIC_PEERS
ros2 topic list
```

| 方向 | 话题 | 消息与语义 |
| --- | --- | --- |
| 算法 → 仿真 | `/roverlab/cmd_vel` | geometry_msgs/Twist，linear.xyz 前左上，angular.z 偏航 |
| 算法 → 仿真 | `/roverlab/pwm` | std_msgs/Float32MultiArray，左右两路，仅限小车 |
| 算法 → 仿真 | `/roverlab/land` | std_msgs/Bool，发送 true 启动降落 |
| 仿真 → 算法 | `/clock`、`/tf` | rosgraph_msgs/Clock，odom → base_link 及已提供安装位置的 camera_optical_frame 和 range_link |
| 仿真 → 算法 | `/roverlab/odom` | nav_msgs/Odometry |
| 仿真 → 算法 | `/roverlab/imu` | sensor_msgs/Imu，机身姿态、角速度及比力 |
| 仿真 → 算法 | `/roverlab/camera/image_raw`、`/roverlab/camera/camera_info` | sensor_msgs/Image、CameraInfo，针孔模型 |
| 仿真 → 算法 | `/roverlab/line`、`/roverlab/range` | std_msgs/Float32MultiArray、sensor_msgs/Range，未命中为正无穷 |
| 仿真 → 算法 | `/roverlab/target` | geometry_msgs/PointStamped，仅在存在下一门时发布 |
| 仿真 → 算法 | `/roverlab/state` | std_msgs/String，去除 image 后的 JSON，含轮速、能量、目标和结束状态 |

桥接在每帧开始时采样最近收到的指令，ROS 回调至少延后一帧生效。速度与 PWM 共用一个通道，最后到达的消息覆盖前一条，建议只使用一种。超过 350 ms 墙钟时间未收到更新，运动指令归零。落地动作一旦启动会继续执行。新一局清空缓存，仿真时钟重新开始。

IMU 为虚拟机身读数。对世界系速度做差分，减去重力向量，再转回机体系。水平静止时 z 轴为 +9.81 m/s²。首帧无速度差，linear_acceleration_covariance 的首项为 −1。未模拟传感器偏置、噪声及安装偏移。相机光学坐标依次为右、下、前，机身安装俯角向下为正。测距方向沿机身前方。

## 本机编译与重载
双击 start-build.cmd，选定可信的 .c、.cpp、.cc、.cxx 或 .py 入口。也可运行 python build_local.py examples/line.c。浏览器在新工作台中点击「代码 → 编译并连接本机控制器」会执行所选入口。改动磁盘文件后再次点击会停止旧控制器、重编译并复位。C11 和 C++17 需 gcc 或 g++，单翻译单元可以包含本地头文件和 roverlab.h。Python 入口定义 control(state)。可在源文件注释中写 @require left right line 声明所需角色。工程只保存入口名、摘要和角色，不含本机凭据。启动器在 127.0.0.1:8767 验证临时令牌，控制协议仍使用 8766。浏览器不能指定路径或编译选项。关闭启动器可停止服务。ROS 2 使用 start-ros.cmd 和已有节点。
