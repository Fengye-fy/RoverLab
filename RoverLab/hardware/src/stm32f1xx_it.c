/**
 * stm32f1xx_it.c —— 中断服务函数
 *   USART1_IRQHandler 在 serial.c 里
 */
#include "board.h"

void SysTick_Handler(void)
{
    HAL_IncTick();
}

/* 出现硬件错误时立刻关掉电机驱动（直接写寄存器，不依赖 HAL 状态），再死循环 */
static void fault_stop(void)
{
    STBY_PORT->BRR = STBY_PIN;  /* STBY = 0 -> TB6612 待机 */
    while (1) { }
}

void NMI_Handler(void)        { }
void HardFault_Handler(void)  { fault_stop(); }
void MemManage_Handler(void)  { fault_stop(); }
void BusFault_Handler(void)   { fault_stop(); }
void UsageFault_Handler(void) { fault_stop(); }
void SVC_Handler(void)        { }
void DebugMon_Handler(void)   { }
void PendSV_Handler(void)     { }
