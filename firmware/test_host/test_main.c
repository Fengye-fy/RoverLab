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

/* ======================== 测试工具 ======================== */
static int fails = 0;
#define CHECK(cond, ...) do { if (!(cond)) { printf("FAIL %s:%d: ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); fails++; } } while (0)

/* 按键低电平 = 按下 */
static void key1(int pressed)
{
    if (pressed) stubGPIOB.IDR &= ~(uint32_t)KEY1_PIN;
    else         stubGPIOB.IDR |= KEY1_PIN;
}
static void key2(int pressed)
{
    if (pressed) stubGPIOB.IDR &= ~(uint32_t)KEY2_PIN;
    else         stubGPIOB.IDR |= KEY2_PIN;
}

/* 和主循环一样：每 10ms 扫一次按键并处理 */
static void run_keys_ms(uint32_t ms)
{
    for (uint32_t t = 0; t < ms; t += 10) {
        fake_tick += 10;
        handle_key(key_scan(fake_tick), fake_tick);
    }
}

static int motor_driver_enabled(void) { return (STBY_PORT->ODR & STBY_PIN) != 0; }

/* 让固件回到上电后的待机状态（和 main() 开头的初始化一致；Flash 里没有存过参数） */
static void reset_fw(void)
{
    stubGPIOB.IDR |= KEY1_PIN | KEY2_PIN;                   /* 松开所有按键，等按键状态机回到空闲 */
    for (int i = 0; i < 10; i++) { fake_tick += 10; (void)key_scan(fake_tick); }
    line_cal_default(&cal);
    cal_ok = 1;
    ctrl_default_params(&prm);
    speed_idx = SPEED_DEFAULT_IDX;
    prm.base_speed = speed_tab[speed_idx];
    vbat = 7.6f;
    enter_state(ST_IDLE, fake_tick);
    msg[0] = 0;
    serial_out[0] = 0;
    flash_erases = 0;
}

/* 一组"之前已经校准好"的值 */
static const line_cal_t GOOD_CAL = {
    {420, 430, 440, 450, 460, 470, 480},
    {3200, 3210, 3220, 3230, 3240, 3250, 3260},
};

/* 校准刚开始一会儿：每一路都只看到同一个值（校准值已被清空、只更新了一点） */
static void feed_partial_calibration_data(void)
{
    for (int i = 0; i < SENSOR_NUM; i++) g_adc[i] = 1000;
    for (int k = 0; k < 5; k++) { fake_tick += 2; control_tick(fake_tick); }
}

/* ======================== 速度 ======================== */

/* 会坏的地方：发车时又把速度改回档位表里的值 */
static void test_spd_command_is_kept_when_starting(void)
{
    reset_fw();
    handle_cmd("spd 520", fake_tick);
    handle_cmd("go", fake_tick);
    CHECK(state == ST_RUN, "go should start the car, state=%d", state);
    CHECK(prm.base_speed == 520, "spd 520 then go: base_speed=%d (want 520)", prm.base_speed);
}

/* 会坏的地方：长按 KEY1 换挡后，发车用的不是新档位的速度 */
static void test_key1_long_press_gear_is_used_when_starting(void)
{
    reset_fw();
    speed_idx = 0;                              /* 当前是慢速档 */
    prm.base_speed = SPEED_SLOW;
    key1(1); run_keys_ms(1000); key1(0); run_keys_ms(100);     /* 长按一次 -> 中速档 */
    handle_cmd("go", fake_tick);
    CHECK(state == ST_RUN, "go should start the car, state=%d", state);
    CHECK(prm.base_speed == SPEED_MID, "after one KEY1 long press: base_speed=%d (want %d)", prm.base_speed, SPEED_MID);
}

/* 会坏的地方：用 spd 设了自定义速度，屏幕上还显示档位名，看起来像是档位速度 */
static void test_idle_screen_shows_no_gear_name_for_custom_speed(void)
{
    reset_fw();
    handle_cmd("spd 520", fake_tick);
    draw_oled(fake_tick);
    CHECK(strstr(screen[2], "520") != NULL, "speed line should show 520: '%s'", screen[2]);
    CHECK(strstr(screen[2], "MID") == NULL, "custom speed 520 is shown as gear MID: '%s'", screen[2]);
}

/* ======================== KEY1 停车 ======================== */

/* 会坏的地方：运行中 KEY1 要等松手才停 */
static void test_key1_press_stops_running_car_before_release(void)
{
    reset_fw();
    handle_cmd("go", fake_tick);
    key1(1); run_keys_ms(100);                  /* 按下 100ms，还没松手 */
    CHECK(state == ST_IDLE, "KEY1 held 100ms while running: state=%d (want IDLE)", state);
    CHECK(!motor_driver_enabled(), "TB6612 STBY should be low after stopping with KEY1");
}

/* 会坏的地方：按住 KEY1 超过 0.8s 变成长按，运行中被忽略，车停不下来；或者停下后又被当成长按换挡 */
static void test_holding_key1_stops_car_without_switching_gear(void)
{
    reset_fw();
    handle_cmd("go", fake_tick);
    key1(1); run_keys_ms(1500);                 /* 按住 1.5s 不放 */
    CHECK(state == ST_IDLE, "KEY1 held 1.5s while running: state=%d (want IDLE)", state);
    key1(0); run_keys_ms(200);
    CHECK(state == ST_IDLE, "releasing KEY1 after the stop restarted the car (state=%d)", state);
    CHECK(prm.base_speed == SPEED_MID, "holding KEY1 to stop also switched speed to %d", prm.base_speed);
}

/* 会坏的地方：停车用的那次按键，松手时又被当成"发车" */
static void test_release_after_key1_stop_does_not_restart(void)
{
    reset_fw();
    handle_cmd("go", fake_tick);
    key1(1); run_keys_ms(100);
    key1(0); run_keys_ms(200);
    CHECK(state == ST_IDLE, "releasing KEY1 after the stop restarted the car (state=%d)", state);
}

/* 会坏的地方：慌乱中两个键一起按，KEY2 的事件把 KEY1 的"按下"盖掉，车要等松手才停；
 * 或者停车后松手，KEY2 的短按又被当成"开始自动校准"，车原地摆起来 */
static void test_pressing_both_keys_stops_car_and_starts_nothing_on_release(void)
{
    reset_fw();
    handle_cmd("go", fake_tick);
    key1(1); key2(1); run_keys_ms(100);
    CHECK(state == ST_IDLE, "KEY1+KEY2 pressed together while running: state=%d (want IDLE)", state);
    key1(0); key2(0); run_keys_ms(200);
    CHECK(state == ST_IDLE, "releasing both keys after the stop started state=%d (want IDLE)", state);
}

/* 会坏的地方：待机时短按 KEY1 不发车了 */
static void test_key1_short_press_in_idle_starts_car(void)
{
    reset_fw();
    key1(1); run_keys_ms(100); key1(0); run_keys_ms(100);
    CHECK(state == ST_RUN, "short KEY1 press in idle: state=%d (want RUN)", state);
    CHECK(motor_driver_enabled(), "TB6612 STBY should be high while running");
}

/* ======================== 校准中止 ======================== */

/* 会坏的地方：校准中途 stop，把清空了一半的校准值留在内存里（再 save 就写进 Flash 了） */
static void test_serial_stop_during_calibration_keeps_old_calibration(void)
{
    reset_fw();
    cal = GOOD_CAL;
    handle_cmd("cal", fake_tick);
    CHECK(state == ST_CAL_AUTO, "cal should start auto calibration, state=%d", state);
    feed_partial_calibration_data();
    handle_cmd("stop", fake_tick);
    CHECK(state == ST_IDLE, "stop: state=%d (want IDLE)", state);
    CHECK(!motor_driver_enabled(), "motors should be off after stop");
    CHECK(memcmp(&cal, &GOOD_CAL, sizeof(cal)) == 0,
          "stop during calibration lost the old calibration (S1 min/max now %u/%u, want 420/3200)",
          cal.min[0], cal.max[0]);
}

/* 会坏的地方：自动校准时 KEY1 没反应，没法用按键中止 */
static void test_key1_press_cancels_auto_calibration(void)
{
    reset_fw();
    cal = GOOD_CAL;
    handle_cmd("cal", fake_tick);
    feed_partial_calibration_data();
    key1(1); run_keys_ms(100);
    CHECK(state == ST_IDLE, "KEY1 during auto calibration: state=%d (want IDLE)", state);
    CHECK(!motor_driver_enabled(), "motors should be off after cancelling calibration");
    CHECK(memcmp(&cal, &GOOD_CAL, sizeof(cal)) == 0, "cancelled auto calibration must keep the old values");
    key1(0); run_keys_ms(200);
    CHECK(state == ST_IDLE, "releasing KEY1 after cancelling calibration started the car (state=%d)", state);
}

/* 会坏的地方：手动校准时只能 KEY2 结束（结果不好也会被采用），没法取消 */
static void test_key1_press_cancels_manual_calibration(void)
{
    reset_fw();
    cal = GOOD_CAL;
    key2(1); run_keys_ms(1000); key2(0); run_keys_ms(100);     /* 长按 KEY2 -> 手动校准 */
    CHECK(state == ST_CAL_MANUAL, "KEY2 long press should start manual calibration, state=%d", state);
    feed_partial_calibration_data();
    key1(1); run_keys_ms(100); key1(0); run_keys_ms(200);
    CHECK(state == ST_IDLE, "KEY1 during manual calibration: state=%d (want IDLE)", state);
    CHECK(memcmp(&cal, &GOOD_CAL, sizeof(cal)) == 0, "cancelled manual calibration must keep the old values");
}

/* ======================== 保存参数 ======================== */

/* 会坏的地方：跑车时 save 去擦 Flash，CPU 停 20~40ms，这段时间车没人管 */
static void test_save_is_refused_while_running(void)
{
    reset_fw();
    handle_cmd("go", fake_tick);
    handle_cmd("save", fake_tick);
    CHECK(flash_erases == 0, "save while running erased flash %d time(s)", flash_erases);
    CHECK(state == ST_RUN, "save must not stop the car, state=%d", state);
}

/* 会坏的地方：校准到一半 save，把不完整的校准值写进 Flash */
static void test_save_is_refused_during_calibration(void)
{
    reset_fw();
    handle_cmd("cal", fake_tick);
    feed_partial_calibration_data();
    handle_cmd("save", fake_tick);
    CHECK(flash_erases == 0, "save during calibration erased flash %d time(s)", flash_erases);
}

/* 会坏的地方：待机时也存不了参数 */
static void test_save_in_idle_writes_flash(void)
{
    reset_fw();
    handle_cmd("save", fake_tick);
    CHECK(flash_erases == 1, "save in idle: flash erased %d time(s) (want 1)", flash_erases);
}

/* ======================== 电池提示 ======================== */

/* 会坏的地方：VBAT_WARN 没用上 / 电量充足也提示 / USB 供电调试时也提示 */
static void test_low_battery_warning_only_below_warn_level(void)
{
    const struct { float v; int warn; } cases[] = {
        { (VBAT_CUTOFF + VBAT_WARN) / 2.0f, 1 },   /* 还能发车，但该充电了 */
        { VBAT_WARN + 0.5f,                 0 },   /* 电量充足 */
        { 2.0f,                             0 },   /* <3V：USB / ST-Link 供电调试 */
    };
    for (unsigned k = 0; k < sizeof(cases) / sizeof(cases[0]); k++) {
        reset_fw();
        vbat = cases[k].v;
        handle_cmd("go", fake_tick);
        CHECK(state == ST_RUN, "vbat=%.2f should still start, state=%d", cases[k].v, state);
        int warned = (strstr(msg, "BAT") != NULL);
        CHECK(warned == cases[k].warn, "vbat=%.2f: battery warning=%d (want %d), msg='%s'",
              cases[k].v, warned, cases[k].warn, msg);
    }
}

static void test_ring_mode(void)
{
    reset_fw();
    handle_cmd("ring 1", fake_tick);
    handle_cmd("go", fake_tick);
    CHECK(state == ST_RUN && ctl.rings, "ring mode did not start");
    handle_cmd("ring 0", fake_tick);
    CHECK(ring_mode && ctl.rings, "mode changed while running");
    ctl.ring_side = -1;
    handle_cmd("stop", fake_tick);
    handle_cmd("go", fake_tick);
    CHECK(ctl.rings && !ctl.ring_side, "restart must clear previous ring");
    handle_cmd("stop", fake_tick);
    handle_cmd("ring 0", fake_tick);
    handle_cmd("go", fake_tick);
    CHECK(!ctl.rings, "ring mode did not turn off");
}

#ifdef LINECAR_PRO
#include "pro_cases.h"
#endif

int main(void)
{
#ifdef LINECAR_PRO
    test_pro();
#endif
    test_ring_mode();
    test_spd_command_is_kept_when_starting();
    test_key1_long_press_gear_is_used_when_starting();
    test_idle_screen_shows_no_gear_name_for_custom_speed();
    test_key1_press_stops_running_car_before_release();
    test_holding_key1_stops_car_without_switching_gear();
    test_release_after_key1_stop_does_not_restart();
    test_pressing_both_keys_stops_car_and_starts_nothing_on_release();
    test_key1_short_press_in_idle_starts_car();
    test_serial_stop_during_calibration_keeps_old_calibration();
    test_key1_press_cancels_auto_calibration();
    test_key1_press_cancels_manual_calibration();
    test_save_is_refused_while_running();
    test_save_is_refused_during_calibration();
    test_save_in_idle_writes_flash();
    test_low_battery_warning_only_below_warn_level();
    if (fails) { printf("%d check(s) FAILED\n", fails); return 1; }
    printf("all main-program tests passed\n");
    return 0;
}
