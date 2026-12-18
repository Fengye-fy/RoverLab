/**
 * motor.c —— TB6612FNG 控制
 *   IN1 IN2 PWM  -> 输出
 *    1   0   H   -> 正转
 *    0   1   H   -> 反转
 *    1   1   x   -> 短路刹车
 *    0   0   x   -> 停止(滑行)
 */
#include "motor.h"
#include "board.h"
#include "control.h"

static void set_channel(GPIO_TypeDef *p1, uint16_t pin1, GPIO_TypeDef *p2, uint16_t pin2,
                        uint32_t tim_ch, int16_t cmd, int invert)
{
    int16_t duty = ctrl_cmd_to_duty(cmd);   /* 死区补偿 + 限幅，-900..900 */
    if (invert) duty = (int16_t)-duty;

    if (duty == 0) {
        HAL_GPIO_WritePin(p1, pin1, GPIO_PIN_SET);     /* 刹车 */
        HAL_GPIO_WritePin(p2, pin2, GPIO_PIN_SET);
        __HAL_TIM_SET_COMPARE(&htim3, tim_ch, 0);
        return;
    }
    if (duty > 0) {
        HAL_GPIO_WritePin(p1, pin1, GPIO_PIN_SET);
        HAL_GPIO_WritePin(p2, pin2, GPIO_PIN_RESET);
    } else {
        HAL_GPIO_WritePin(p1, pin1, GPIO_PIN_RESET);
        HAL_GPIO_WritePin(p2, pin2, GPIO_PIN_SET);
        duty = (int16_t)-duty;
    }
    uint32_t ccr = (uint32_t)duty * (PWM_ARR + 1UL) / 1000UL;
    __HAL_TIM_SET_COMPARE(&htim3, tim_ch, ccr);
}

void motor_enable(int on)
{
    HAL_GPIO_WritePin(STBY_PORT, STBY_PIN, on ? GPIO_PIN_SET : GPIO_PIN_RESET);
}

void motor_set(int16_t left, int16_t right)
{
    set_channel(AIN1_PORT, AIN1_PIN, AIN2_PORT, AIN2_PIN, TIM_CHANNEL_3, left, MOTOR_L_INVERT);
    set_channel(BIN1_PORT, BIN1_PIN, BIN2_PORT, BIN2_PIN, TIM_CHANNEL_4, right, MOTOR_R_INVERT);
}

void motor_coast(void)
{
    HAL_GPIO_WritePin(AIN1_PORT, AIN1_PIN, GPIO_PIN_RESET);
    HAL_GPIO_WritePin(AIN2_PORT, AIN2_PIN, GPIO_PIN_RESET);
    HAL_GPIO_WritePin(BIN1_PORT, BIN1_PIN, GPIO_PIN_RESET);
    HAL_GPIO_WritePin(BIN2_PORT, BIN2_PIN, GPIO_PIN_RESET);
    __HAL_TIM_SET_COMPARE(&htim3, TIM_CHANNEL_3, 0);
    __HAL_TIM_SET_COMPARE(&htim3, TIM_CHANNEL_4, 0);
}
