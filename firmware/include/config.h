/**
 * config.h  —— 循迹小车 全局配置（引脚 / 参数）
 *
 * 硬件：STM32F103C8T6 蓝色核心板(Blue Pill) + 主控底板 + 7路TCRT5000模拟循迹板
 * 引脚分配必须和 PCB 一致，改板子时同步改这里。
 *
 *  功能            引脚        外设
 *  ------------    ---------   -------------------------
 *  循迹 S1..S7     PA0..PA6    ADC1_IN0..IN6 （S1 = 车头最左边）
 *  电池电压检测    PA7         ADC1_IN7 （20k/10k 分压，Vbat/3）
 *  左电机 PWMA     PB0         TIM3_CH3
 *  右电机 PWMB     PB1         TIM3_CH4
 *  AIN1/AIN2       PB15/PA8    GPIO  （TB6612 A 通道 -> 左电机）
 *  BIN1/BIN2       PB13/PB12   GPIO  （TB6612 B 通道 -> 右电机）
 *  STBY            PB14        GPIO  （高电平使能 TB6612）
 *  OLED SCL/SDA    PB10/PB11   I2C2  （0.96寸 SSD1306，地址0x3C）
 *  串口/蓝牙       PA9/PA10    USART1 115200 （TX/RX）
 *  按键 KEY1/KEY2  PB5/PB6     GPIO 上拉输入，按下为低
 *  蜂鸣器          PB7         GPIO -> S8050 -> 有源蜂鸣器（高电平响）
 *  红外灯使能      PB8         GPIO -> 传感器板 S8050（高电平点亮红外LED）
 *  板载LED         PC13        GPIO （低电平亮）
 */
#ifndef CONFIG_H
#define CONFIG_H

/* ======================== 传感器 ======================== */
#define SENSOR_NUM          7       /* 循迹通道数 */
#define ADC_CH_NUM          8       /* ADC 扫描通道数 = 7路循迹 + 1路电池 */
#define ADC_IDX_VBAT        7

/* 1 = 白底黑线（最常见）；0 = 黑底白线 */
#define LINE_BLACK_ON_WHITE 1

/* 归一化后 0..1000，1000 = 正对线。
 * LINE_NOISE  ：低于此值当作背景，不参与加权
 * LINE_DETECT ：任一通道超过此值认为"看见线" */
#define LINE_NOISE          150
#define LINE_DETECT         350
/* 至少这么多路同时看见线 -> 认为是十字/横线 */
#define LINE_CROSS_COUNT    6

/* 未校准时用的默认原始值范围（12位ADC，0..4095） */
#define CAL_DEFAULT_MIN     400
#define CAL_DEFAULT_MAX     3300
/* 校准时每一路 (max-min) 至少要这么大，否则判定该路异常 */
#define CAL_MIN_SPAN        400

/* ======================== 电机 ======================== */
#define PWM_FREQ_HZ         20000                     /* 20kHz，听不到啸叫 */
#define PWM_ARR             (72000000UL / PWM_FREQ_HZ - 1UL)   /* = 3599 */
#define MOTOR_CMD_MAX       1000    /* 速度指令范围 -1000..1000（千分比占空比） */
/* TT 电机额定 3~6V，2节18650 满电 8.4V，限制最大占空比防止烧电机 */
#define MOTOR_DUTY_LIMIT    900
/* 死区补偿：TT 电机小占空比转不动，非零指令额外加这么多 */
#define MOTOR_DEADZONE      60
/* 电机接反了就把对应的改成 1（不用重新接线） */
#define MOTOR_L_INVERT      0
#define MOTOR_R_INVERT      0

/* ======================== 控制 ======================== */
#define CTRL_PERIOD_MS      2       /* 控制周期 2ms = 500Hz */

/* PID 默认值（误差单位：位置 -3000..3000；输出单位：速度指令）
 * 这组参数在 test_host/sim.c 的仿真里调过，实车请用串口/蓝牙命令微调 */
#define PID_KP_DEFAULT      0.30f
#define PID_KI_DEFAULT      0.0f
#define PID_KD_DEFAULT      0.010f
#define PID_I_LIMIT         200.0f  /* 积分项限幅 */
#define PID_D_FILTER        0.5f    /* 微分低通系数 0..1，越小越平滑 */

/* 速度档位（基础速度，待机时长按 KEY1 切换；串口 spd 命令可设任意值） */
#define SPEED_SLOW          350
#define SPEED_MID           480
#define SPEED_FAST          620
/* 相切圆环模式：上电默认关闭，也可待机发送 ring 1 临时打开 */
#define RING_DEFAULT        0
#define RING_CONFIRM_MS     8u
#define RING_CLEAR_TRAVEL   550000u /* 速度指令 × ms，约 38 cm 连续单线 */
#define SPEED_DEFAULT_IDX   1

/* 弯道减速：|位置|=3000 时基础速度乘以 (1 - CURVE_SLOWDOWN) */
#define CURVE_SLOWDOWN      0.45f

/* 丢线处理：朝最后看到线的一侧原地转，超时还找不到就停车 */
#define LOST_TURN_SPEED     420
#define LOST_STOP_MS        1500

/* 横线（全黑）处理：0 = 直接冲过去（十字路口）；1 = 看到横线就停（终点线）
 * 停车线需要在发车后至少 STOP_LINE_ARM_MS 毫秒才生效，防止起跑线误停 */
#define STOP_ON_CROSS_LINE  0
#define STOP_LINE_ARM_MS    3000

/* 自动校准：把车放在线上，原地左右摆动让每一路都扫过黑线和白底
 * 摆动幅度大约 ±30°；如果摆不过线，加大 CAL_SWING_MS 或 CAL_TURN_SPEED */
#define CAL_TURN_SPEED      300
#define CAL_SWING_MS        300     /* 单次摆动时间 */
#define CAL_SWINGS          3       /* 左右来回次数 */

/* ======================== 电池 ======================== */
/* 分压 20k/10k -> Vbat = Vadc * 3。ADC 参考 3.3V。
 * 如果实测电压有偏差，改 VBAT_SCALE（万用表实测值 / OLED显示值 * 原值） */
#define VBAT_SCALE          (3.3f * 3.0f / 4095.0f)
#define VBAT_WARN           6.8f    /* 低于此电压报警 */
#define VBAT_CUTOFF         6.2f    /* 低于此电压禁止发车（保护18650） */

/* ======================== 其它 ======================== */
/* OLED 在底板上排针朝车尾安装，旋转 180° 后从车后方看字是正的；装反了改成 0 */
#define OLED_FLIP           1
#define UART_BAUD           115200
#define LOG_PERIOD_MS       50      /* 串口日志输出周期 */
#define KEY_LONG_MS         800

#endif /* CONFIG_H */
