#ifdef LINECAR_PRO
#include "feedback.h"
#include "board.h"
#include <math.h>

#ifndef HOST_FEEDBACK
void EXTI15_10_IRQHandler(void)
{
    if (__HAL_GPIO_EXTI_GET_IT(GPIO_PIN_15)) {
        __HAL_GPIO_EXTI_CLEAR_IT(GPIO_PIN_15);
        pulses[0] += (GPIOB->IDR & GPIO_PIN_3) ? PRO_LEFT_SIGN : -PRO_LEFT_SIGN;
    }
}
void EXTI4_IRQHandler(void)
{
    if (__HAL_GPIO_EXTI_GET_IT(GPIO_PIN_4)) {
        __HAL_GPIO_EXTI_CLEAR_IT(GPIO_PIN_4);
        pulses[1] += (GPIOB->IDR & GPIO_PIN_9) ? PRO_RIGHT_SIGN : -PRO_RIGHT_SIGN;
    }
}
static void enc_init(void)
{
    GPIO_InitTypeDef g = {0};
    g.Pull = GPIO_PULLUP;
    g.Pin = GPIO_PIN_3 | GPIO_PIN_9;
    g.Mode = GPIO_MODE_INPUT;
    HAL_GPIO_Init(GPIOB, &g);
    g.Mode = GPIO_MODE_IT_RISING;
    g.Pin = GPIO_PIN_15;
    HAL_GPIO_Init(GPIOA, &g);
    g.Pin = GPIO_PIN_4;
    HAL_GPIO_Init(GPIOB, &g);
    HAL_NVIC_SetPriority(EXTI15_10_IRQn, 2, 0);
    HAL_NVIC_SetPriority(EXTI4_IRQn, 2, 0);
    HAL_NVIC_EnableIRQ(EXTI15_10_IRQn);
    HAL_NVIC_EnableIRQ(EXTI4_IRQn);
}
#endif

#define MPU (0x68u << 1)
#define URM (0x11u << 1)
static int read_reg(uint16_t dev, uint8_t reg, uint8_t *buf, int n)
{
    return HAL_I2C_Mem_Read(&hi2c2, dev, reg, I2C_MEMADD_SIZE_8BIT, buf, n, 2) == HAL_OK;
}
static int write_reg(uint16_t dev, uint8_t reg, uint8_t val)
{
    return HAL_I2C_Mem_Write(&hi2c2, dev, reg, I2C_MEMADD_SIZE_8BIT, &val, 1, 2) == HAL_OK;
}
static int16_t word(const uint8_t *b) { return (int16_t)((b[0] << 8) | b[1]); }

void feedback_init(void)
{
#ifndef HOST_FEEDBACK
    enc_init();
#endif
    fb = (feedback_t){0};
    uint8_t b[2];
    if (!read_reg(MPU, 0x75, b, 1) || b[0] != 0x68 ||
        !write_reg(MPU, 0x6b, 1) || !write_reg(MPU, 0x1b, 8) ||
        !write_reg(MPU, 0x1a, 3) ||
        !read_reg(URM, 1, b, 1) || b[0] != 1 || !write_reg(URM, 7, 0x80)) return;
    HAL_Delay(150);
    int sum = 0, low = 32767, high = -32768;
    for (int i = 0; i < 128; i++) {
        if (!read_reg(MPU, 0x47, b, 2)) return;
        int z = word(b);
        if (z < low) low = z;
        if (z > high) high = z;
        sum += z;
        HAL_Delay(4);
    }
    fb.bias = sum / 128.0f;
    if (high - low > 330 || fabsf(fb.bias) > 1300) return;
    fb.ready = 1;
}

const char *feedback_poll(uint32_t now, int moving)
{
    uint8_t b[2];
    if (!fb.ready) return "PRO INIT FAIL";
    if (!moving || now - fb.range_tick >= 50) {
        fb.range_tick = now;
        if (!read_reg(URM, 3, b, 2)) return "RANGE ERROR";
        fb.distance = word(b);
        if (fb.distance <= 0) return "RANGE INVALID";
        if (fb.distance <= PRO_STOP_CM) return "OBSTACLE";
    }
    uint32_t dt = now - fb.gyro_tick;
    if (moving && dt > 60) return "IMU TIMEOUT";
    if (!moving || dt >= 6) {
        if (!read_reg(MPU, 0x47, b, 2)) return "IMU ERROR";
        if (moving) fb.yaw += PRO_GYRO_SIGN * (word(b) - fb.bias) * dt / 65500.0f;
        fb.gyro_tick = now;
    }
    return NULL;
}

#endif
