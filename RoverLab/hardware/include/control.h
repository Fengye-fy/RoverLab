/**
 * control.h —— 循迹控制核心（纯算法，可在电脑上仿真）
 *   输入：线位置结果；输出：左右电机速度指令(-1000..1000)
 */
#ifndef CONTROL_H
#define CONTROL_H

#include <stdint.h>
#include "linesensor.h"
#include "pid.h"

typedef struct {
    float   kp, ki, kd;
    int16_t base_speed;     /* 直道基础速度 */
    float   curve_slowdown; /* 弯道减速系数 0..1 */
    int16_t lost_turn;      /* 丢线后原地转向速度 */
    uint32_t lost_stop_ms;  /* 丢线超过这么久停车 */
    uint8_t stop_on_cross;  /* 看到横线是否停车 */
} ctrl_params_t;

typedef enum {
    CTRL_TRACKING = 0,  /* 正常循迹 */
    CTRL_CROSS,         /* 正在通过十字/横线 */
    CTRL_SEARCH,        /* 丢线，正在找线 */
    CTRL_STOPPED,       /* 找不到线 / 到终点，已停车 */
} ctrl_status_t;

typedef struct {
    pidc_t   pid;
    int32_t  last_pos;      /* 最后一次看到线时的位置 */
    uint32_t lost_ms;       /* 已丢线时间 */
    uint32_t run_ms;        /* 发车后经过的时间 */
    ctrl_status_t status;
    uint8_t rings;          /* 每次 reset 后由调用方开启 */
    int8_t ring_side;       /* 入环方向，左 -1，右 +1；0 = 等待入口 */
    int8_t branch;          /* 本次相切区选择的分支 */
    uint32_t clear_travel;  /* 连续单线期间累计的速度指令 × ms */
    uint8_t hold_exit;      /* 陀螺仪尚未确认绕环转角 */
    int8_t candidate;
    uint32_t split_ms;
} ctrl_state_t;

void ctrl_default_params(ctrl_params_t *p);
void ctrl_reset(ctrl_state_t *s, const ctrl_params_t *p);
/* 每个控制周期调用一次；dt_ms 为周期（毫秒） */
ctrl_status_t ctrl_step(ctrl_state_t *s, const ctrl_params_t *p, const line_result_t *line,
                        uint32_t dt_ms, int16_t *left, int16_t *right);

/* 速度指令 -> 实际占空比（千分比）：加死区补偿、限幅。motor.c 和仿真共用 */
int16_t ctrl_cmd_to_duty(int16_t cmd);

/* 自动校准的原地摆动动作：t_ms = 开始后的时间。返回 1 = 还在摆，0 = 结束（输出 0） */
int ctrl_cal_swing(uint32_t t_ms, int16_t *left, int16_t *right);

#endif
