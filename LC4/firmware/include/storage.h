/**
 * storage.h —— 把校准值和 PID 参数存到芯片 Flash 最后一页（0x0800FC00，1KB）
 */
#ifndef STORAGE_H
#define STORAGE_H

#include "linesensor.h"
#include "control.h"

int storage_load(line_cal_t *cal, ctrl_params_t *prm, uint8_t *cal_ok);   /* 返回 1 = 读到有效数据 */
int storage_save(const line_cal_t *cal, const ctrl_params_t *prm, uint8_t cal_ok);

#endif
