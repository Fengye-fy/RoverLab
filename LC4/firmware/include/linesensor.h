/**
 * linesensor.h —— 循迹传感器数据处理（纯算法，不依赖硬件，可在电脑上测试）
 */
#ifndef LINESENSOR_H
#define LINESENSOR_H

#include <stdint.h>
#include "config.h"

typedef struct {
    uint16_t min[SENSOR_NUM];   /* 白底时的原始值（黑线白底时较小） */
    uint16_t max[SENSOR_NUM];   /* 黑线时的原始值 */
} line_cal_t;

typedef struct {
    int32_t  pos;       /* 线的位置：-3000(最左) .. 0(正中) .. +3000(最右)；每个传感器间隔 1000 */
    uint8_t  on_line;   /* 1 = 至少一路看到线 */
    uint8_t  count;     /* 看到线的路数 */
    uint16_t mask;      /* bit i = 第 i 路看到线 */
    uint16_t peak;      /* 最大归一化值 */
} line_result_t;

/* 把校准值设为"未校准"默认值 */
void line_cal_default(line_cal_t *c);
/* 开始一次校准：min=4095, max=0 */
void line_cal_begin(line_cal_t *c);
/* 校准过程中不断喂原始数据 */
void line_cal_update(line_cal_t *c, const uint16_t *raw);
/* 检查校准是否有效；无效时 *bad_idx = 第一路异常通道号(0起) */
int  line_cal_valid(const line_cal_t *c, int *bad_idx);

/* 原始值 -> 0..1000（1000 = 正对线，自动处理黑线/白线） */
void line_normalize(const line_cal_t *c, const uint16_t *raw, uint16_t *norm);
/* 由归一化值计算线的位置 */
void line_compute(const uint16_t *norm, line_result_t *r);

#endif
