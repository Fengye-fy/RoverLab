#ifdef LINECAR_PRO
#include "feedback.h"
#include <stddef.h>
#include <math.h>

feedback_t fb;
volatile uint32_t pulses[2];

void feedback_begin(uint32_t now)
{
    fb.tick = fb.gyro_tick = now;
    fb.range_tick = now - 50;
    fb.yaw = 0;
    fb.ring = fb.searching = 0;
    for (int i = 0; i < 2; i++) fb.wheel[i] = (wheel_t){.prev=pulses[i]};
}

static float limit(float x, float lim) { return x > lim ? lim : x < -lim ? -lim : x; }

/* 速度外部指令保留为前馈，20 ms 更新一次各轮 PI 修正。 */
const char *feedback_drive(uint32_t now, ctrl_state_t *ctl, int16_t *left, int16_t *right)
{
    if (ctl->status == CTRL_SEARCH) {
        if (!fb.searching) fb.search_start = fb.yaw;
        if (fabsf(fb.yaw - fb.search_start) > 115) return "SEARCH LIMIT";
    }
    fb.searching = ctl->status == CTRL_SEARCH;
    if (ctl->ring_side && !fb.ring) fb.ring_start = fb.yaw;
    fb.ring = ctl->ring_side;
    ctl->hold_exit = 0;
    if (fb.ring) {
        float angle = -fb.ring * (fb.yaw - fb.ring_start);
        if (angle < -60 || angle > 445) return "RING ERROR";
        ctl->hold_exit = angle < 220;
    }
    uint32_t dt = now - fb.tick;
    int16_t *cmd[2] = {left, right};
    for (int i = 0; i < 2; i++) {
        wheel_t *w = &fb.wheel[i];
        int target = *cmd[i];
        if (dt >= 20) {
            uint32_t count = pulses[i];
            int32_t delta = (int32_t)(count - w->prev);
            w->prev = count;
            /* 65 mm 轮，满速暂估 680 mm/s */
            float v = delta * (204.2f * 1000000.0f / (PRO_PPR * 680.0f)) / dt;
            w->speed += 0.45f * (v - w->speed);
            if ((target > 220 && delta <= 0) || (target < -220 && delta >= 0))
                w->stall_ms += dt;
            else w->stall_ms = 0;
            if (w->stall_ms >= 300) return i ? "RIGHT ENCODER" : "LEFT ENCODER";
            float e = target - w->speed;
            w->integral = limit(w->integral + 0.00055f * dt * e, 65);
            w->trim = limit(0.12f * e + w->integral, 100);
        }
        if ((target > -100 && target < 100) || target * w->speed < 0)
            w->trim = w->integral = 0;
        *cmd[i] = (int16_t)limit(target + w->trim, MOTOR_CMD_MAX);
    }
    if (dt >= 20) fb.tick = now;
    return NULL;
}
#endif
