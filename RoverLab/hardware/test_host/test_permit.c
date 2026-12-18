/**
 * test_main.c —— 主程序逻辑测试（电脑上运行）：按键、串口命令、校准、保存参数、电池提示
 *
 * 做法：把 ../src/main.c 直接 #include 进来（这样能调用里面的 static 函数、读写 static 变量），
 * 和真的 ui.c / motor.c / storage.c / 算法代码一起编译；
 * 只把硬件换成假的：GPIO 寄存器、系统时钟、Flash 擦写、OLED、串口。
 */
#include <stdio.h>
#include <string.h>

#define main fw_main            /* 固件的 main() 改个名字，测试用自己的 main() */
#include "../src/main.c"
#undef main

/* ======================== 假硬件 ======================== */
GPIO_TypeDef stubGPIOA, stubGPIOB, stubGPIOC;
TIM_TypeDef  stubTIM3;
TIM_HandleTypeDef htim3 = { .Instance = &stubTIM3 };
volatile uint16_t g_adc[ADC_CH_NUM];

static uint32_t fake_tick = 1000;
uint32_t HAL_GetTick(void) { return fake_tick; }
void HAL_Delay(uint32_t ms) { fake_tick += ms; }

void HAL_GPIO_WritePin(GPIO_TypeDef *port, uint16_t pin, GPIO_PinState s)
{
    if (s == GPIO_PIN_SET) port->ODR |= pin;
    else                   port->ODR &= ~(uint32_t)pin;
}
GPIO_PinState HAL_GPIO_ReadPin(GPIO_TypeDef *port, uint16_t pin)
{
    return (port->IDR & pin) ? GPIO_PIN_SET : GPIO_PIN_RESET;
}

/* Flash：只记录擦除次数（真机上擦一页时 CPU 会停 20~40ms） */
static int flash_erases = 0;
HAL_StatusTypeDef HAL_FLASH_Unlock(void) { return HAL_OK; }
HAL_StatusTypeDef HAL_FLASH_Lock(void) { return HAL_OK; }
HAL_StatusTypeDef HAL_FLASHEx_Erase(FLASH_EraseInitTypeDef *er, uint32_t *page_err)
{
    flash_erases++;
    *page_err = 0xFFFFFFFFu;
    return HAL_OK;
}
HAL_StatusTypeDef HAL_FLASH_Program(uint32_t type, uint32_t addr, uint64_t data) { return HAL_OK; }

/* OLED：把要显示的字记下来，每行 21 个字符 */
static char screen[8][22];
int  oled_init(void) { return 1; }
int  oled_ok(void) { return 1; }
void oled_clear(void)
{
    memset(screen, ' ', sizeof(screen));
    for (int p = 0; p < 8; p++) screen[p][21] = 0;
}
void oled_str(uint8_t col, uint8_t page, const char *s)
{
    if (page > 7) return;
    for (int c = col; *s && c < 21; c++) screen[page][c] = *s++;
}
void oled_bar(uint8_t x, uint8_t w, uint16_t val) { }
void oled_flush(void) { }

/* 串口：输出攒起来 */
static char serial_out[2048];
void serial_write(const char *s) { strncat(serial_out, s, sizeof(serial_out) - strlen(serial_out) - 1); }
int  serial_getline(char *line, int maxlen) { return 0; }

void board_init(void) { }


#include <assert.h>
int main(void) {
    ctrl_default_params(&prm);
    line_cal_default(&cal);
    vbat=4.9f;
    cal_ok=1;
    try_start(100); assert(state==ST_IDLE);
    handle_cmd("V:CL",110); try_start(120); assert(state==ST_IDLE);
    handle_cmd("V:CC",130); handle_cmd("go",135); assert(state==ST_IDLE);
    handle_key(KEY1_SHORT,140); assert(state==ST_RUN);
    handle_cmd("V:HH",150); control_tick(160);
    assert(cmd_l==0 && cmd_r==0 && state==ST_RUN);
    handle_cmd("V:LL",170); control_tick(521); assert(state==ST_IDLE);
    handle_cmd("V:CC",550); control_tick(560); assert(state==ST_IDLE);
    try_start(570); assert(state==ST_RUN);
    handle_cmd("V:XX",580); assert(state==ST_IDLE);
    handle_cmd("V:CC",590); try_start(600); handle_key(KEY1_DOWN,610);
    assert(state==ST_IDLE);
    puts("Permission, timeout and operator stop checks passed.");
    return 0;
}
