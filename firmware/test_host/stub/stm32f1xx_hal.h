/**
 * 仅用于电脑上做语法/类型检查的 HAL 桩（不是真的 HAL，不能运行）。
 * 名字、类型与 STM32CubeF1 HAL 保持一致；真机编译用的是 PlatformIO 自带的 HAL。
 */
#ifndef STUB_STM32F1XX_HAL_H
#define STUB_STM32F1XX_HAL_H
#include <stdint.h>
#include <stddef.h>

typedef enum { HAL_OK = 0, HAL_ERROR, HAL_BUSY, HAL_TIMEOUT } HAL_StatusTypeDef;
typedef enum { DISABLE = 0, ENABLE = 1 } FunctionalState;
typedef enum { GPIO_PIN_RESET = 0, GPIO_PIN_SET } GPIO_PinState;

typedef struct { volatile uint32_t CRL, CRH, IDR, ODR, BSRR, BRR, LCKR; } GPIO_TypeDef;
typedef struct { volatile uint32_t SR, DR, BRR, CR1, CR2, CR3, GTPR; } USART_TypeDef;
typedef struct { volatile uint32_t x[32]; } ADC_TypeDef;
typedef struct { volatile uint32_t CR1, CR2, SMCR, DIER, SR, EGR, CCMR1, CCMR2, CCER, CNT, PSC, ARR, RCR, CCR1, CCR2, CCR3, CCR4; } TIM_TypeDef;
typedef struct { volatile uint32_t x[16]; } I2C_TypeDef;
typedef struct { volatile uint32_t CCR, CNDTR, CPAR, CMAR; } DMA_Channel_TypeDef;

extern GPIO_TypeDef stubGPIOA, stubGPIOB, stubGPIOC;
extern USART_TypeDef stubUSART1;
extern ADC_TypeDef stubADC1;
extern TIM_TypeDef stubTIM3;
extern I2C_TypeDef stubI2C2;
extern DMA_Channel_TypeDef stubDMA1_Channel1;
#define GPIOA (&stubGPIOA)
#define GPIOB (&stubGPIOB)
#define GPIOC (&stubGPIOC)
#define USART1 (&stubUSART1)
#define ADC1 (&stubADC1)
#define TIM3 (&stubTIM3)
#define I2C2 (&stubI2C2)
#define DMA1_Channel1 (&stubDMA1_Channel1)

#define USART_SR_RXNE   (1u << 5)
#define USART_SR_ORE    (1u << 3)
#define USART_SR_TXE    (1u << 7)
#define USART_CR1_TXEIE (1u << 7)

#define GPIO_PIN_0  ((uint16_t)0x0001)
#define GPIO_PIN_1  ((uint16_t)0x0002)
#define GPIO_PIN_2  ((uint16_t)0x0004)
#define GPIO_PIN_3  ((uint16_t)0x0008)
#define GPIO_PIN_4  ((uint16_t)0x0010)
#define GPIO_PIN_5  ((uint16_t)0x0020)
#define GPIO_PIN_6  ((uint16_t)0x0040)
#define GPIO_PIN_7  ((uint16_t)0x0080)
#define GPIO_PIN_8  ((uint16_t)0x0100)
#define GPIO_PIN_9  ((uint16_t)0x0200)
#define GPIO_PIN_10 ((uint16_t)0x0400)
#define GPIO_PIN_11 ((uint16_t)0x0800)
#define GPIO_PIN_12 ((uint16_t)0x1000)
#define GPIO_PIN_13 ((uint16_t)0x2000)
#define GPIO_PIN_14 ((uint16_t)0x4000)
#define GPIO_PIN_15 ((uint16_t)0x8000)

typedef struct { uint32_t Pin, Mode, Pull, Speed; } GPIO_InitTypeDef;
#define GPIO_MODE_INPUT      0x00u
#define GPIO_MODE_OUTPUT_PP  0x01u
#define GPIO_MODE_AF_PP      0x02u
#define GPIO_MODE_AF_OD      0x12u
#define GPIO_MODE_ANALOG     0x03u
#define GPIO_NOPULL          0x00u
#define GPIO_PULLUP          0x01u
#define GPIO_SPEED_FREQ_LOW  0x02u
#define GPIO_SPEED_FREQ_HIGH 0x03u

/* RCC */
typedef struct { uint32_t PLLState, PLLSource, PLLMUL; } RCC_PLLInitTypeDef;
typedef struct { uint32_t OscillatorType, HSEState, HSEPredivValue, LSEState, HSIState, HSICalibrationValue, LSIState; RCC_PLLInitTypeDef PLL; } RCC_OscInitTypeDef;
typedef struct { uint32_t ClockType, SYSCLKSource, AHBCLKDivider, APB1CLKDivider, APB2CLKDivider; } RCC_ClkInitTypeDef;
typedef struct { uint32_t PeriphClockSelection, RTCClockSelection, AdcClockSelection, UsbClockSelection; } RCC_PeriphCLKInitTypeDef;
#define RCC_OSCILLATORTYPE_HSE 1u
#define RCC_HSE_ON 1u
#define RCC_HSE_PREDIV_DIV1 0u
#define RCC_HSI_ON 1u
#define RCC_PLL_ON 2u
#define RCC_PLLSOURCE_HSE 1u
#define RCC_PLL_MUL9 7u
#define RCC_CLOCKTYPE_SYSCLK 1u
#define RCC_CLOCKTYPE_HCLK 2u
#define RCC_CLOCKTYPE_PCLK1 4u
#define RCC_CLOCKTYPE_PCLK2 8u
#define RCC_SYSCLKSOURCE_PLLCLK 2u
#define RCC_SYSCLK_DIV1 0u
#define RCC_HCLK_DIV1 0u
#define RCC_HCLK_DIV2 4u
#define FLASH_LATENCY_2 2u
#define RCC_PERIPHCLK_ADC 2u
#define RCC_ADCPCLK2_DIV6 2u
HAL_StatusTypeDef HAL_RCC_OscConfig(RCC_OscInitTypeDef *);
HAL_StatusTypeDef HAL_RCC_ClockConfig(RCC_ClkInitTypeDef *, uint32_t);
HAL_StatusTypeDef HAL_RCCEx_PeriphCLKConfig(RCC_PeriphCLKInitTypeDef *);
#define __HAL_RCC_GPIOA_CLK_ENABLE() do {} while (0)
#define __HAL_RCC_GPIOB_CLK_ENABLE() do {} while (0)
#define __HAL_RCC_GPIOC_CLK_ENABLE() do {} while (0)
#define __HAL_RCC_GPIOD_CLK_ENABLE() do {} while (0)
#define __HAL_RCC_AFIO_CLK_ENABLE()  do {} while (0)
#define __HAL_RCC_DMA1_CLK_ENABLE()  do {} while (0)
#define __HAL_RCC_ADC1_CLK_ENABLE()  do {} while (0)
#define __HAL_RCC_TIM3_CLK_ENABLE()  do {} while (0)
#define __HAL_RCC_I2C2_CLK_ENABLE()  do {} while (0)
#define __HAL_RCC_USART1_CLK_ENABLE() do {} while (0)
#define __HAL_AFIO_REMAP_SWJ_NOJTAG() do {} while (0)

/* DMA */
typedef struct { uint32_t Direction, PeriphInc, MemInc, PeriphDataAlignment, MemDataAlignment, Mode, Priority; } DMA_InitTypeDef;
typedef struct __DMA_HandleTypeDef { DMA_Channel_TypeDef *Instance; DMA_InitTypeDef Init; void *Parent; } DMA_HandleTypeDef;
#define DMA_PERIPH_TO_MEMORY 0u
#define DMA_PINC_DISABLE 0u
#define DMA_MINC_ENABLE 0x80u
#define DMA_PDATAALIGN_HALFWORD 0x100u
#define DMA_MDATAALIGN_HALFWORD 0x400u
#define DMA_CIRCULAR 0x20u
#define DMA_PRIORITY_HIGH 0x2000u
HAL_StatusTypeDef HAL_DMA_Init(DMA_HandleTypeDef *);
#define __HAL_LINKDMA(__HANDLE__, __PPP_DMA_FIELD__, __DMA_HANDLE__) \
    do { (__HANDLE__)->__PPP_DMA_FIELD__ = &(__DMA_HANDLE__); (__DMA_HANDLE__).Parent = (__HANDLE__); } while (0)

/* ADC */
typedef struct { uint32_t DataAlign, ScanConvMode; FunctionalState ContinuousConvMode; uint32_t NbrOfConversion; FunctionalState DiscontinuousConvMode; uint32_t NbrOfDiscConversion, ExternalTrigConv; } ADC_InitTypeDef;
typedef struct { ADC_TypeDef *Instance; ADC_InitTypeDef Init; DMA_HandleTypeDef *DMA_Handle; } ADC_HandleTypeDef;
typedef struct { uint32_t Channel, Rank, SamplingTime; } ADC_ChannelConfTypeDef;
#define ADC_SCAN_ENABLE 0x100u
#define ADC_SOFTWARE_START 0xE0000u
#define ADC_DATAALIGN_RIGHT 0u
#define ADC_CHANNEL_0 0u
#define ADC_CHANNEL_1 1u
#define ADC_CHANNEL_2 2u
#define ADC_CHANNEL_3 3u
#define ADC_CHANNEL_4 4u
#define ADC_CHANNEL_5 5u
#define ADC_CHANNEL_6 6u
#define ADC_CHANNEL_7 7u
#define ADC_REGULAR_RANK_1 1u
#define ADC_REGULAR_RANK_2 2u
#define ADC_REGULAR_RANK_3 3u
#define ADC_REGULAR_RANK_4 4u
#define ADC_REGULAR_RANK_5 5u
#define ADC_REGULAR_RANK_6 6u
#define ADC_REGULAR_RANK_7 7u
#define ADC_REGULAR_RANK_8 8u
#define ADC_SAMPLETIME_239CYCLES_5 7u
HAL_StatusTypeDef HAL_ADC_Init(ADC_HandleTypeDef *);
HAL_StatusTypeDef HAL_ADC_ConfigChannel(ADC_HandleTypeDef *, ADC_ChannelConfTypeDef *);
HAL_StatusTypeDef HAL_ADCEx_Calibration_Start(ADC_HandleTypeDef *);
HAL_StatusTypeDef HAL_ADC_Start_DMA(ADC_HandleTypeDef *, uint32_t *, uint32_t);

/* TIM */
typedef struct { uint32_t Prescaler, CounterMode, Period, ClockDivision, RepetitionCounter, AutoReloadPreload; } TIM_Base_InitTypeDef;
typedef struct { TIM_TypeDef *Instance; TIM_Base_InitTypeDef Init; } TIM_HandleTypeDef;
typedef struct { uint32_t OCMode, Pulse, OCPolarity, OCNPolarity, OCFastMode, OCIdleState, OCNIdleState; } TIM_OC_InitTypeDef;
#define TIM_COUNTERMODE_UP 0u
#define TIM_CLOCKDIVISION_DIV1 0u
#define TIM_AUTORELOAD_PRELOAD_ENABLE 0x80u
#define TIM_OCMODE_PWM1 0x60u
#define TIM_OCPOLARITY_HIGH 0u
#define TIM_OCFAST_DISABLE 0u
#define TIM_CHANNEL_3 0x8u
#define TIM_CHANNEL_4 0xCu
HAL_StatusTypeDef HAL_TIM_PWM_Init(TIM_HandleTypeDef *);
HAL_StatusTypeDef HAL_TIM_PWM_ConfigChannel(TIM_HandleTypeDef *, TIM_OC_InitTypeDef *, uint32_t);
HAL_StatusTypeDef HAL_TIM_PWM_Start(TIM_HandleTypeDef *, uint32_t);
#define __HAL_TIM_SET_COMPARE(__HANDLE__, __CHANNEL__, __COMPARE__) \
    (((__CHANNEL__) == TIM_CHANNEL_3) ? ((__HANDLE__)->Instance->CCR3 = (__COMPARE__)) : ((__HANDLE__)->Instance->CCR4 = (__COMPARE__)))

/* I2C */
typedef struct { uint32_t ClockSpeed, DutyCycle, OwnAddress1, AddressingMode, DualAddressMode, OwnAddress2, GeneralCallMode, NoStretchMode; } I2C_InitTypeDef;
typedef struct { I2C_TypeDef *Instance; I2C_InitTypeDef Init; } I2C_HandleTypeDef;
#define I2C_DUTYCYCLE_2 0u
#define I2C_ADDRESSINGMODE_7BIT 0x4000u
#define I2C_DUALADDRESS_DISABLE 0u
#define I2C_GENERALCALL_DISABLE 0u
#define I2C_NOSTRETCH_DISABLE 0u
#define I2C_MEMADD_SIZE_8BIT 1u
HAL_StatusTypeDef HAL_I2C_Init(I2C_HandleTypeDef *);
HAL_StatusTypeDef HAL_I2C_Mem_Write(I2C_HandleTypeDef *, uint16_t, uint16_t, uint16_t, uint8_t *, uint16_t, uint32_t);
HAL_StatusTypeDef HAL_I2C_Mem_Read(I2C_HandleTypeDef *, uint16_t, uint16_t, uint16_t, uint8_t *, uint16_t, uint32_t);
HAL_StatusTypeDef HAL_I2C_IsDeviceReady(I2C_HandleTypeDef *, uint16_t, uint32_t, uint32_t);

/* UART */
typedef struct { uint32_t BaudRate, WordLength, StopBits, Parity, Mode, HwFlowCtl, OverSampling; } UART_InitTypeDef;
typedef struct { USART_TypeDef *Instance; UART_InitTypeDef Init; } UART_HandleTypeDef;
#define UART_WORDLENGTH_8B 0u
#define UART_STOPBITS_1 0u
#define UART_PARITY_NONE 0u
#define UART_MODE_TX_RX 0xCu
#define UART_HWCONTROL_NONE 0u
#define UART_OVERSAMPLING_16 0u
#define UART_IT_RXNE 0x20u
#define UART_IT_TXE 0x80u
HAL_StatusTypeDef HAL_UART_Init(UART_HandleTypeDef *);
#define __HAL_UART_ENABLE_IT(__HANDLE__, __INTERRUPT__) ((__HANDLE__)->Instance->CR1 |= (__INTERRUPT__))

/* FLASH */
typedef struct { uint32_t TypeErase, Banks, PageAddress, NbPages; } FLASH_EraseInitTypeDef;
#define FLASH_TYPEERASE_PAGES 0u
#define FLASH_TYPEPROGRAM_WORD 2u
HAL_StatusTypeDef HAL_FLASH_Unlock(void);
HAL_StatusTypeDef HAL_FLASH_Lock(void);
HAL_StatusTypeDef HAL_FLASHEx_Erase(FLASH_EraseInitTypeDef *, uint32_t *);
HAL_StatusTypeDef HAL_FLASH_Program(uint32_t, uint32_t, uint64_t);

/* NVIC / core */
typedef enum { USART1_IRQn = 37 } IRQn_Type;
void HAL_NVIC_SetPriority(IRQn_Type, uint32_t, uint32_t);
void HAL_NVIC_EnableIRQ(IRQn_Type);
static inline void __disable_irq(void) {}

/* misc */
HAL_StatusTypeDef HAL_Init(void);
void HAL_IncTick(void);
uint32_t HAL_GetTick(void);
void HAL_Delay(uint32_t);
void HAL_GPIO_Init(GPIO_TypeDef *, GPIO_InitTypeDef *);
void HAL_GPIO_WritePin(GPIO_TypeDef *, uint16_t, GPIO_PinState);
GPIO_PinState HAL_GPIO_ReadPin(GPIO_TypeDef *, uint16_t);
void HAL_GPIO_TogglePin(GPIO_TypeDef *, uint16_t);

#endif
