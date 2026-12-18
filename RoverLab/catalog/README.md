# RoverLab 硬件库

[线上目录](https://fengyefy.cn/roverlab/hardware/v1/index.json) · [示例包](https://fengyefy.cn/roverlab/hardware/v1/items/tof-narrow/1.0.0.json)

## 性能与曲线

打开本地新版 RoverLab.html，点“硬件库 → 性能与曲线”。首次进入同步目录，之后按需下载。可按类别筛选，勾选“仅有测试数据”找到带采样表的资料。下载后可切换工况与指标，悬停或拖动查看采样点。缺失值显示为横线。CSV 包含当前工况、单位列名和首行出处，JSON 保留完整曲线、数据授权及处理说明。浏览器存储空间有限，缓存满时可导出文件。旧客户端仍能读取原有组件和参数包。

### 2026-12-17 数据清单

- [FPV-DB](https://fpv-db.com/) 的[固定版本](https://github.com/fpvdb/fpv-db-data/tree/93d210436d6666dfdb0075ae907c313b0e8e2d16)提供 1,162 项。包括无刷电机 200、电池组 328、螺旋桨 195、飞控与电调 116、摄像头 52、图传 170、整机参考 101。163 款无刷电机含台架表，共 6,786 点。按型号、KV、桨和串数拆分，保留实测电压。油门不明、重复等情况使用序号展示，不据此生成油门曲线。
- [Wallace dos Reis，Mendeley Data v2](https://doi.org/10.17632/2rkpsss6fd.2) 的两个同型号直流蜗轮减速电机样机，按信号和负载分为 102 包，1,058 条响应序列，406,276 点。保留毫秒、转速、电流、电压、PWM、方向和编码器计数。去除原表一行重复时间戳且缺少电压与电流的残行。不能将样机数据直接当作当前 TT 轮组的实测值。
- [Ran Li、Oscar Vargas、Feiyang He，Mendeley Data v1](https://doi.org/10.17632/dbxg33r2fs.1) 提供 Samsung NCR 18650 20R 单电芯数据。仅提取 SOC 和内阻工作表，8 档温度，88 点，分别提供振动前后的开路电压与内阻。
- 以上资料均按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 处理，转载须保留署名、来源、许可链接与修改说明。原作者未对 RoverLab 作背书。厂商原图与未确认转载授权的数据不在本批次中。

### 用于仿真

先在“组装 → X4 四旋翼”一键装配，下载 Supernova 1404，选择 4S 工况并应用。另可选择带质量和能量的电池组。工程的 vehicle.bench 保存所选数据，组装页可以还原。重新装配动力组会清除相应覆盖。串数已知且不匹配时会阻止起飞。

当前 106 款无刷电机的 605 组工况满足插值条件。每组至少三个递增推力点，并有电流和电压。四旋翼取单桨最高记录推力的四倍作为总推力上限。按单桨目标推力在相邻点间线性插值电压和电流，两者相乘再乘四，加上假设的 7 W 机载负载。区间外回退到简化功率估算，并在界面标记。桨型、KV、串数以具体台架记录为准，可能与该商品当前在售版本不同。此功能仅覆盖仿真性能，不自动改变电机或桨的几何和质量，不校验实际放电倍率、气动干扰或动态压降。电池组只覆盖能量与质量。其余曲线和规格供查阅及离线分析。

### 复现与测试

在 RoverLab 目录用安装了 requests 与 openpyxl 的 Python 执行 `python catalog/import_open.py --extract --build`，再执行 `python catalog/catalog.py publish` 和 `python catalog/catalog.py export`。脚本校验 Git 文件对象哈希和原始工作簿 SHA-256，缓存放在上级 output/hardware-data。版本不可改写，变更数据需提升版本。运行 `node verify_performance.cjs` 校验全量性能包与插值边界，`python test_performance.py` 测试公网下载、导出、悬停和离线恢复。

## 使用

1. 刷新或重开本地 RoverLab.html。点击顶部“硬件库”，或者在环绕跟车画面选中零件，从“硬件绑定”进入“从硬件库选配”。开库时会暂停仿真。
2. 本地有 8 个基础参数包和 9 个三维组件。点“云端目录 → 同步目录”，仅请求 index.json。选择条目，再点“下载参数包”。按型号、ID、版本、类别检索；下载后还可按接口查询。
3. 核对功能、挂点、规格和替换提示，再点“绑定并复位”。例如 LC4 Vision 的窄束 ToF 可选测距探头 #96，量程从 3 m 改为 2 m。传感器每种功能只有一个位置；驱动参数按左、右轮组分别设置，某侧多个轮子共用一个型号。
4. 点“保存工程”或“导出小车”。车辆 JSON 的 hardware 字段按功能保存完整参数快照，bindings 保存零件编号与功能。旧工程没有 hardware 时沿用旧参数。打开工程不查询云端。浏览器缓存按内容 SHA-256 保存，换浏览器、移动文件或清理缓存后仍可用已保存的工程。删除缓存不影响绑定；删除型号保留零件角色和可手动调节的视场、探头间距。更换型号需要明确重新绑定。

### 参数如何起作用

| 类型 | 生效字段 | 约束 |
|---|---|---|
| camera | fov，垂直视场角 | 20–135°，绑定后仍能手调 |
| range | maxM，cone | 最大距离 0.1–50 m，全视场 1–120°，中心及两侧三条射线 |
| drive | rpm，tauMs | 轮端 1–2000 rpm，响应时间常数 10–2000 ms |
| line | pitch | 七路间距 3–100 mm，绑定后仍能手调 |

具体镜头视场参考 [Raspberry Pi 相机规格](https://www.raspberrypi.com/documentation/accessories/camera.html)，VL53L1X 的标称量程和典型视场参考 [ST 产品资料](https://www.st.com/en/imaging-and-photonics-solutions/vl53l1X)。通用预设和电机时间常数供仿真比较，需要实测校准。接口名称仅供接线参考。组件可带几何描述、引脚表和驱动文本，下载不会自动执行代码或写入实物。整车和几何依旧从模型入口导入。

## 服务和更新

- 目录为公开只读数据。新条目复制 parts.json 中相近的对象，采用小写英文数字和连字符 ID、三段数字版本，以及对应类别允许的数值字段。每个 id 和 version 的内容不可改变，修改时递增版本并保留旧版。前 8 条也会在 node build.cjs 时内嵌到单文件，维护顺序时注意。云端添加条目无需重打包客户端。
- 在 catalog 目录执行 `python catalog.py publish` 导入本地数据库，再执行 `python catalog.py export` 生成可直接放到对象存储的 public 目录。换用其他 HTTPS 目录时先上传 items 后上传 index.json，并为 JSON 开启允许跨域 GET。客户端只接受 HTTPS 或本机回环地址，不带凭据，不跟随跳转。校验可发现内容损坏，使用自定义地址仍需信任目录发布者。
- 内网测试可运行 `python catalog.py serve`，在客户端填写 http://127.0.0.1:8765/ 。只读服务启动时取一次快照，更新后重启。SQLite 不存在时自动导入种子。
- 在 RoverLab 目录运行 python test_catalog.py 验证 Chrome 下载、离线缓存、工程快照和损坏数据拒绝。
