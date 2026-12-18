/* LC4: pairs of DRV8833 inputs share logic only, never motor outputs. */
#include "motor.h"
#include "board.h"
#include "control.h"
static void drive(uint32_t ch, uint16_t dir_pin, int16_t cmd, int invert)
{
    int d = ctrl_cmd_to_duty(cmd);
    if (invert) d = -d;
    /* IN1 PWM, IN2 direction. Forward alternates drive/coast.
       Reverse alternates brake/reverse, so invert PWM duty. */
    HAL_GPIO_WritePin(GPIOB, dir_pin, d<0 ? GPIO_PIN_SET : GPIO_PIN_RESET);
    uint32_t high = d<0 ? 1000+d : d;
    __HAL_TIM_SET_COMPARE(&htim3,ch,high*(PWM_ARR+1UL)/1000UL);
}
void motor_set(int16_t left,int16_t right){
    drive(TIM_CHANNEL_3,AIN1_PIN,left,MOTOR_L_INVERT);
    drive(TIM_CHANNEL_4,BIN1_PIN,right,MOTOR_R_INVERT);
}
void motor_coast(void){ motor_set(0,0); }
void motor_enable(int on){
    HAL_GPIO_WritePin(STBY_PORT,STBY_PIN,on ? GPIO_PIN_SET : GPIO_PIN_RESET);
}
