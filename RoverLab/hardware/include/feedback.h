#pragma once
#include <stdint.h>
#include "control.h"

/* A 相上升沿每轮脉冲数，实测后修改；B 相为高时算正向。 */
#define PRO_PPR 390
#define PRO_LEFT_SIGN 1
#define PRO_RIGHT_SIGN 1
#define PRO_STOP_CM 25
#define PRO_GYRO_SIGN 1 /* Z 朝上，逆时针为正 */

typedef struct {
    uint32_t prev, stall_ms;
    float speed, integral, trim;
} wheel_t;

typedef struct {
    wheel_t wheel[2];
    uint32_t tick, gyro_tick, range_tick;
    float yaw, bias, search_start, ring_start;
    int8_t ring;
    uint8_t searching, ready;
    int distance;
} feedback_t;

extern feedback_t fb;
extern volatile uint32_t pulses[2];
void feedback_init(void);
void feedback_begin(uint32_t now);
const char *feedback_poll(uint32_t now, int moving);
const char *feedback_drive(uint32_t now, ctrl_state_t *ctl, int16_t *left, int16_t *right);
