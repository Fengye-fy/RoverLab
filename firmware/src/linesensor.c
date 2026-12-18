/**
 * linesensor.c —— 校准、归一化、加权平均求线位置
 */
#include "linesensor.h"

void line_cal_default(line_cal_t *c)
{
    for (int i = 0; i < SENSOR_NUM; i++) {
        c->min[i] = CAL_DEFAULT_MIN;
        c->max[i] = CAL_DEFAULT_MAX;
    }
}

void line_cal_begin(line_cal_t *c)
{
    for (int i = 0; i < SENSOR_NUM; i++) {
        c->min[i] = 4095;
        c->max[i] = 0;
    }
}

void line_cal_update(line_cal_t *c, const uint16_t *raw)
{
    for (int i = 0; i < SENSOR_NUM; i++) {
        if (raw[i] < c->min[i]) c->min[i] = raw[i];
        if (raw[i] > c->max[i]) c->max[i] = raw[i];
    }
}

int line_cal_valid(const line_cal_t *c, int *bad_idx)
{
    for (int i = 0; i < SENSOR_NUM; i++) {
        if (c->max[i] <= c->min[i] || (c->max[i] - c->min[i]) < CAL_MIN_SPAN) {
            if (bad_idx) *bad_idx = i;
            return 0;
        }
    }
    if (bad_idx) *bad_idx = -1;
    return 1;
}

void line_normalize(const line_cal_t *c, const uint16_t *raw, uint16_t *norm)
{
    for (int i = 0; i < SENSOR_NUM; i++) {
        int32_t lo = c->min[i];
        int32_t span = (int32_t)c->max[i] - lo;
        int32_t v;
        if (span <= 0) {
            v = 0;
        } else {
            v = ((int32_t)raw[i] - lo) * 1000 / span;
            if (v < 0) v = 0;
            if (v > 1000) v = 1000;
        }
#if !LINE_BLACK_ON_WHITE
        v = 1000 - v;   /* 白线：反射强 -> 电压低 -> 取反 */
#endif
        norm[i] = (uint16_t)v;
    }
}

void line_compute(const uint16_t *norm, line_result_t *r)
{
    int32_t sum_w = 0, sum_wx = 0;
    uint16_t peak = 0, mask = 0;
    uint8_t count = 0;

    for (int i = 0; i < SENSOR_NUM; i++) {
        uint16_t v = norm[i];
        if (v > peak) peak = v;
        if (v >= LINE_DETECT) {
            mask |= (uint16_t)(1u << i);
            count++;
        }
        int32_t w = (int32_t)v - LINE_NOISE;     /* 去掉背景噪声 */
        if (w > 0) {
            int32_t x = (i - (SENSOR_NUM - 1) / 2) * 1000;   /* -3000..3000 */
            sum_w  += w;
            sum_wx += w * x;
        }
    }

    r->peak = peak;
    r->mask = mask;
    r->count = count;
    r->on_line = (peak >= LINE_DETECT) ? 1 : 0;
    if (r->on_line && sum_w > 0) {
        r->pos = sum_wx / sum_w;
    }
    /* 没看到线时 pos 保持上一次的值，由控制层处理丢线 */
}
