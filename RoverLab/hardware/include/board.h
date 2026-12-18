/**
 * board.h —— 板级初始化（时钟 / GPIO / ADC+DMA / TIM3 PWM / I2C2 / USART1）
 */
#ifndef BOARD_H
#define BOARD_H

#include "stm32f1xx_hal.h"
#include "config.h"

/* ---------- 引脚定义（与 PCB 一致） ---------- */
/* LC4 复用原板的宏名，AIN1_PIN 和 BIN1_PIN 在此连接两路 IN2，详见接线表 */
#define AIN1_PORT   GPIOB
#define AIN1_PIN    GPIO_PIN_15
#define AIN2_PORT   GPIOA
#define AIN2_PIN    GPIO_PIN_8
#define BIN1_PORT   GPIOB
#define BIN1_PIN    GPIO_PIN_13
#define BIN2_PORT   GPIOB
#define BIN2_PIN    GPIO_PIN_12
#define STBY_PORT   GPIOB
#define STBY_PIN    GPIO_PIN_14

#define KEY1_PORT   GPIOB
#define KEY1_PIN    GPIO_PIN_5
#define KEY2_PORT   GPIOB
#define KEY2_PIN    GPIO_PIN_6

#define BEEP_PORT   GPIOB
#define BEEP_PIN    GPIO_PIN_7
#define IREN_PORT   GPIOB
#define IREN_PIN    GPIO_PIN_8
#define LED_PORT    GPIOC
#define LED_PIN     GPIO_PIN_13

extern ADC_HandleTypeDef  hadc1;
extern DMA_HandleTypeDef  hdma_adc1;
extern TIM_HandleTypeDef  htim3;
extern I2C_HandleTypeDef  hi2c2;
extern UART_HandleTypeDef huart1;

/* DMA 持续刷新的 ADC 结果：[0..6] 循迹，[7] 电池 */
extern volatile uint16_t g_adc[ADC_CH_NUM];

void board_init(void);
void Error_Handler(void);

static inline void led_set(int on)  { HAL_GPIO_WritePin(LED_PORT, LED_PIN, on ? GPIO_PIN_RESET : GPIO_PIN_SET); }
static inline void ir_set(int on)   { HAL_GPIO_WritePin(IREN_PORT, IREN_PIN, on ? GPIO_PIN_SET : GPIO_PIN_RESET); }

#endif

