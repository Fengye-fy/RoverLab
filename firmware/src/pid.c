#include "pid.h"

static float clampf(float v, float lim)
{
    if (v > lim) return lim;
    if (v < -lim) return -lim;
    return v;
}

void pid_init(pidc_t *p, float kp, float ki, float kd, float i_limit, float d_alpha, float out_limit)
{
    p->kp = kp;
    p->ki = ki;
    p->kd = kd;
    p->i_limit = i_limit;
    p->d_alpha = d_alpha;
    p->out_limit = out_limit;
    pid_reset(p);
}

void pid_reset(pidc_t *p)
{
    p->integ = 0.0f;
    p->prev_meas = 0.0f;
    p->d_filt = 0.0f;
    p->first = 1;
}

float pid_update(pidc_t *p, float setpoint, float meas, float dt)
{
    float err = setpoint - meas;

    /* 积分（带限幅，抗饱和） */
    p->integ += p->ki * err * dt;
    p->integ = clampf(p->integ, p->i_limit);

    /* 微分：对测量值求导，避免设定值突变产生冲击；再做一阶低通 */
    float d = 0.0f;
    if (!p->first && dt > 0.0f) {
        d = -(meas - p->prev_meas) / dt;
    }
    p->first = 0;
    p->prev_meas = meas;
    p->d_filt += p->d_alpha * (d - p->d_filt);

    float out = p->kp * err + p->integ + p->kd * p->d_filt;
    return clampf(out, p->out_limit);
}
