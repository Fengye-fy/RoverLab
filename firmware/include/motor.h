/**
 * motor.h —— TB6612FNG 双电机驱动（A 通道 = 左电机，B 通道 = 右电机）
 */
#ifndef MOTOR_H
#define MOTOR_H

#include <stdint.h>

void motor_enable(int on);                 /* STBY */
void motor_set(int16_t left, int16_t right);   /* -1000..1000，0 = 刹车 */
void motor_coast(void);                    /* 滑行（不刹车） */

#endif
