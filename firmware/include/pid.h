/**
 * pid.h —— 位置式 PID（微分作用在测量值上 + 一阶低通，积分限幅）
 */
#ifndef PID_H
#define PID_H

typedef struct {
    float kp, ki, kd;
    float i_limit;      /* 积分项限幅（输出单位） */
    float d_alpha;      /* 微分低通 0..1 */
    float out_limit;    /* 输出限幅 */
    /* 内部状态 */
    float integ;
    float prev_meas;
    float d_filt;
    int   first;
} pidc_t;

void  pid_init(pidc_t *p, float kp, float ki, float kd, float i_limit, float d_alpha, float out_limit);
void  pid_reset(pidc_t *p);
/* setpoint - meas = 误差；dt 单位秒 */
float pid_update(pidc_t *p, float setpoint, float meas, float dt);

#endif
