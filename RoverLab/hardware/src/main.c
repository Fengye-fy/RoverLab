/**
 * main.c —— 循迹小车主程序
 *
 * 操作方法：
 *   KEY1 短按 ：发车
 *   KEY1 按下 ：运行中立即停车；校准中取消校准、保留原来的校准值（都不用等松手）
 *   KEY1 长按 ：待机时切换速度档（慢 / 中 / 快）
 *   KEY2 短按 ：自动校准（车放在黑线上，会原地左右摆动约2秒）
 *   KEY2 长按 ：手动校准开始；用手推着车左右扫过黑线几次，再短按 KEY2 结束
 *   校准成功时，校准值和当前参数一起存进 Flash，断电不丢。
 *
 * 串口/蓝牙 115200 命令（每条以回车结尾）：
 *   help | show | go | stop | cal | save | raw | ring 1 | ring 0 | log 1 | log 0
 *   kp 0.30 | ki 0 | kd 0.010 | spd 480
 *   spd 设的是自定义速度（OLED 显示 USER），长按 KEY1 换挡后回到档位速度；
 *   save 只能在待机时用（擦写 Flash 时程序要停 20~40ms）
 */
#include <string.h>
#include "board.h"
#include "config.h"
#include "linesensor.h"
#include "control.h"
#include "motor.h"
#include "oled.h"
#include "ui.h"
#include "serial.h"
#include "storage.h"
#ifdef LINECAR_PRO
#include "feedback.h"
#endif

typedef enum { ST_IDLE = 0, ST_RUN, ST_CAL_AUTO, ST_CAL_MANUAL } state_t;

static const int16_t speed_tab[3] = {SPEED_SLOW, SPEED_MID, SPEED_FAST};
static const char *const speed_name[3] = {"SLOW", "MID", "FAST"};

static state_t       state = ST_IDLE;
static line_cal_t    cal, cal_backup;
static uint8_t       cal_ok = 0;
static ctrl_params_t prm;
static ctrl_state_t  ctl;
static line_result_t line;
static uint16_t      raw[SENSOR_NUM], norm[SENSOR_NUM];
static int16_t       cmd_l, cmd_r;
static uint8_t       speed_idx = SPEED_DEFAULT_IDX;
static float         vbat = 0.0f;
static uint32_t      t_state = 0;       /* 进入当前状态的时间 */
static uint32_t      t_lowbat = 0;
static uint8_t       ring_mode = RING_DEFAULT;
static uint8_t       log_on = 0;
/* Vision board sends bounded permissions. It can never start a run. */
static uint32_t permit_ms;
static int permit_seen;
static char permit='X';
static int permit_fresh(uint32_t now) {
    return permit_seen && now-permit_ms <= 350 && permit!='X';
}
static char          msg[22] = "";      /* OLED 第4行提示信息 */
static uint32_t      msg_until = 0;
static uint8_t       oled_dirty = 1;

/* ------------------------------------------------------------------ */
static void set_msg(const char *s, uint32_t now)
{
    strncpy(msg, s, sizeof(msg) - 1);
    msg[sizeof(msg) - 1] = 0;
    msg_until = now + 3000;
    oled_dirty = 1;
}

static void print_kv(const char *k, float v, int dec)
{
    char b[24];
    serial_write(k);
    fmt_fixed(b, v, dec);
    serial_write(b);
}

static void show_params(void)
{
    char b[16];
    print_kv("kp=", prm.kp, 3);
    print_kv(" ki=", prm.ki, 3);
    print_kv(" kd=", prm.kd, 4);
    serial_write(" spd=");
    fmt_int(b, prm.base_speed, 0);
    serial_write(b);
    serial_write(ring_mode ? " ring=1" : " ring=0");
    print_kv(" vbat=", vbat, 2);
    serial_write(cal_ok ? " cal=OK\r\n" : " cal=NO\r\n");
    serial_write("cal min/max:");
    for (int i = 0; i < SENSOR_NUM; i++) {
        serial_write(" ");
        fmt_int(b, cal.min[i], 0); serial_write(b);
        serial_write("/");
        fmt_int(b, cal.max[i], 0); serial_write(b);
    }
    serial_write("\r\n");
}

static void enter_state(state_t s, uint32_t now)
{
    state = s;
    t_state = now;
    oled_dirty = 1;
    switch (s) {
    case ST_IDLE:
        motor_set(0, 0);
        motor_enable(0);
        break;
    case ST_RUN:
        ctrl_reset(&ctl, &prm);
        ctl.rings = ring_mode;
        ctl.last_pos = line.pos;
        motor_enable(1);
        break;
    case ST_CAL_AUTO:
    case ST_CAL_MANUAL:
        cal_backup = cal;
        line_cal_begin(&cal);
        motor_enable(s == ST_CAL_AUTO);
        break;
    }
}

static void finish_calibration(uint32_t now)
{
    int bad = -1;
    motor_set(0, 0);
    if (line_cal_valid(&cal, &bad)) {
        cal_ok = 1;
        storage_save(&cal, &prm, cal_ok);
        set_msg("CAL OK, SAVED", now);
        serial_write("calibration OK\r\n");
        beep_n(2);
    } else {
        char b[22] = "CAL FAIL S";
        fmt_int(b + 10, bad + 1, 0);
        cal = cal_backup;          /* 失败就恢复原来的校准值 */
        set_msg(b, now);
        serial_write("calibration FAILED, check sensor / height\r\n");
        beep(600);
    }
    enter_state(ST_IDLE, now);
}

/* 校准中途取消（KEY1 或串口 stop）：恢复校准前的数据 */
static void abort_calibration(uint32_t now)
{
    cal = cal_backup;
    enter_state(ST_IDLE, now);
    set_msg("CAL CANCELLED", now);
    serial_write("calibration cancelled\r\n");
}

static void try_start(uint32_t now)
{
    if (!permit_fresh(now) || permit=='H') { beep(600); return; }
#ifdef LINECAR_PRO
    feedback_begin(now);
    const char *fault = feedback_poll(now, 0);
    if (fault) { set_msg(fault, now); beep(600); return; }
#endif
    if (vbat < VBAT_CUTOFF) {      
        set_msg("BATTERY LOW!", now);
        beep(600);
        return;
    }
    if (vbat > 3.0f && vbat < VBAT_WARN) set_msg("LOW BAT, CHARGE SOON", now);   /* 能发车，提示该充电了 */
    if (!cal_ok) { beep(600); return; }      /* 没校准更要紧，会盖掉电量提示 */
    beep_n(1);
    enter_state(ST_RUN, now);
}

/* ------------------------------------------------------------------ */
static void control_tick(uint32_t now)
{
    for (int i = 0; i < SENSOR_NUM; i++) raw[i] = g_adc[i];
    line_normalize(&cal, raw, norm);
    line_compute(norm, &line);

    switch (state) {
    case ST_RUN: {
        if (!permit_fresh(now)) {
            enter_state(ST_IDLE, now);
            beep(600);
            break;
        }
        if (permit=='H') {
            cmd_l=cmd_r=0;
            motor_coast();
            ctrl_reset(&ctl, &prm);
            ctl.rings=ring_mode;
            break;
        }
        ctrl_params_t limited=prm;
        int limit=permit=='L'?240:400;
        if (limited.base_speed>limit) limited.base_speed=limit;
        ctrl_status_t st = ctrl_step(&ctl, &limited, &line, CTRL_PERIOD_MS, &cmd_l, &cmd_r);
#ifdef LINECAR_PRO
        if (st != CTRL_STOPPED) {
            const char *fault = feedback_poll(now, 1);
            if (!fault) fault = feedback_drive(now, &ctl, &cmd_l, &cmd_r);
            if (fault) {
                enter_state(ST_IDLE, now);
                set_msg(fault, now);
                serial_write(fault);
                serial_write("\r\n");
                beep_n(3);
                break;
            }
        }
#endif
        motor_set(cmd_l, cmd_r);
        if (st == CTRL_STOPPED) {
            set_msg(line.count >= LINE_CROSS_COUNT ? "FINISH LINE" : "LINE LOST, STOP", now);
            beep_n(3);
            enter_state(ST_IDLE, now);
        }
        break;
    }
    case ST_CAL_AUTO:
        line_cal_update(&cal, raw);
        if (ctrl_cal_swing(now - t_state, &cmd_l, &cmd_r)) {
            motor_set(cmd_l, cmd_r);
        } else {
            finish_calibration(now);
        }
        break;
    case ST_CAL_MANUAL:
        line_cal_update(&cal, raw);
        break;
    default:
        cmd_l = cmd_r = 0;
        break;
    }
}

static void handle_key(key_event_t ev, uint32_t now)
{
    /* 运行 / 校准中：KEY1 一按下就停（不等松手，按住不放也能停）。
     * 这次按着的键到此为止，松手时不会再被当成发车、换挡或校准 */
    if ((ev == KEY1_DOWN || ev == KEY1_SHORT || ev == KEY1_LONG) && state != ST_IDLE) {
        key_ignore_until_release();
        if (state == ST_RUN) { enter_state(ST_IDLE, now); set_msg("STOPPED", now); }
        else abort_calibration(now);
        return;
    }
    switch (ev) {
    case KEY1_SHORT:
        if (state == ST_IDLE) try_start(now);
        break;
    case KEY1_LONG:
        if (state == ST_IDLE) {
            speed_idx = (uint8_t)((speed_idx + 1) % 3);
            prm.base_speed = speed_tab[speed_idx];
            set_msg(speed_name[speed_idx], now);
            beep_n((uint8_t)(speed_idx + 1));
        }
        break;
    case KEY2_SHORT:
        if (state == ST_IDLE && vbat >= VBAT_CUTOFF) { beep_n(1); enter_state(ST_CAL_AUTO, now); }
        else if (state == ST_CAL_MANUAL) finish_calibration(now);
        break;
    case KEY2_LONG:
        if (state == ST_IDLE) {
            beep(200);
            enter_state(ST_CAL_MANUAL, now);
            set_msg("PUSH CAR OVER LINE", now);
        }
        break;
    default:
        break;
    }
}

static void handle_cmd(const char *s, uint32_t now)
{
    if (!strcmp(s,"V:CC") || !strcmp(s,"V:LL") || !strcmp(s,"V:HH") || !strcmp(s,"V:XX")) {
        permit_seen=1;
        permit_ms=now;
        permit=s[2];
        if (permit=='X' && state==ST_RUN) enter_state(ST_IDLE,now);
        return;
    }
    if (!strcmp(s,"go") || !strcmp(s,"cal")) { serial_write("local keys only\r\n"); return; }
    int ok = 0;
    float v;
#ifdef LINECAR_PRO
    if (!strcmp(s, "pro")) {
        char buf[16];
        if (state == ST_IDLE) {
            const char *fault = feedback_poll(now, 0);
            if (fault) { serial_write(fault); serial_write("\r\n"); }
        }
        serial_write("L="); fmt_int(buf, (int32_t)pulses[0], 0); serial_write(buf);
        serial_write(" R="); fmt_int(buf, (int32_t)pulses[1], 0); serial_write(buf);
        serial_write(" cm="); fmt_int(buf, fb.distance, 0); serial_write(buf);
        print_kv(" yaw=", fb.yaw, 1);
        serial_write("\r\n");
        return;
    }
#endif
    if (!strcmp(s, "help")) {
        serial_write("cmds: show go stop cal save raw ring 1|0 log 1|0 kp x ki x kd x spd n\r\n");
    } else if (!strcmp(s, "show")) {
        show_params();
    } else if (!strcmp(s, "ring 1") || !strcmp(s, "ring 0")) {
        if (state != ST_IDLE) serial_write("stop first\r\n");
        else {
            ring_mode = (s[5] == '1');
            serial_write(ring_mode ? "ring=1\r\n" : "ring=0\r\n");
        }
    } else if (!strcmp(s, "go")) {
        if (state == ST_IDLE) try_start(now);
    } else if (!strcmp(s, "stop")) {
        if (state == ST_CAL_AUTO || state == ST_CAL_MANUAL) abort_calibration(now);
        else enter_state(ST_IDLE, now);
    } else if (!strcmp(s, "cal")) {
        if (state == ST_IDLE && vbat >= VBAT_CUTOFF) enter_state(ST_CAL_AUTO, now);
    } else if (!strcmp(s, "save")) {
        /* 只在待机时保存：擦 Flash 时 CPU 要停 20~40ms，校准中的数据也不完整 */
        if (state != ST_IDLE) serial_write("stop first\r\n");
        else serial_write(storage_save(&cal, &prm, cal_ok) ? "saved\r\n" : "save failed\r\n");
    } else if (!strcmp(s, "raw")) {
        char b[8];
        for (int i = 0; i < SENSOR_NUM; i++) { fmt_int(b, raw[i], 5); serial_write(b); }
        serial_write("\r\n");
    } else if (!strncmp(s, "log ", 4)) {
        log_on = (s[4] == '1');
    } else if (!strncmp(s, "kp ", 3)) {
        v = parse_float(s + 3, &ok); if (ok && v >= 0) prm.kp = v;
        show_params();
    } else if (!strncmp(s, "ki ", 3)) {
        v = parse_float(s + 3, &ok); if (ok && v >= 0) prm.ki = v;
        show_params();
    } else if (!strncmp(s, "kd ", 3)) {
        v = parse_float(s + 3, &ok); if (ok && v >= 0) prm.kd = v;
        show_params();
    } else if (!strncmp(s, "spd ", 4)) {
        v = parse_float(s + 4, &ok);
        if (ok && v >= 0 && v <= MOTOR_CMD_MAX) prm.base_speed = (int16_t)v;
        show_params();
    } else {
        serial_write("? (type help)\r\n");
    }
    oled_dirty = 1;
}

static void send_log(uint32_t now)
{
    char b[96];
    int n = 0;
    b[n++] = 'D'; b[n++] = ',';
    n += fmt_int(b + n, (int32_t)now, 0); b[n++] = ',';
    n += fmt_int(b + n, line.pos, 0); b[n++] = ',';
    n += fmt_int(b + n, cmd_l, 0); b[n++] = ',';
    n += fmt_int(b + n, cmd_r, 0); b[n++] = ',';
    n += fmt_int(b + n, (int32_t)ctl.status, 0);
    for (int i = 0; i < SENSOR_NUM; i++) { b[n++] = ','; n += fmt_int(b + n, norm[i], 0); }
    b[n++] = '\r'; b[n++] = '\n'; b[n] = 0;
    serial_write(b);
}

static void draw_oled(uint32_t now)
{
    char b[24];
    int n;
    oled_clear();
    if (state == ST_RUN) {
        oled_str(0, 0, "RUNNING...");
        oled_str(0, 2, "KEY1: STOP");
    } else if (state == ST_CAL_AUTO) {
        oled_str(0, 0, "AUTO CALIBRATING");
        oled_str(0, 2, "KEY1: CANCEL");
    } else if (state == ST_CAL_MANUAL) {
        oled_str(0, 0, "MANUAL CALIBRATION");
        oled_str(0, 1, "PUSH CAR OVER LINE");
        oled_str(0, 2, "THEN PRESS KEY2");
        oled_str(0, 3, "KEY1: CANCEL");
    } else {
        oled_str(0, 0, ring_mode ? "LINECAR RING" : "LINECAR");
        n = 0;
        memcpy(b, "BAT ", 4); n = 4;
        n += fmt_fixed(b + n, vbat, 2);
        b[n++] = 'V'; b[n] = 0;
        oled_str((uint8_t)(21 - n), 0, b);

        n = 0; memcpy(b, "KP", 2); n = 2;
        n += fmt_fixed(b + n, prm.kp, 3);
        memcpy(b + n, " KD", 3); n += 3;
        n += fmt_fixed(b + n, prm.kd, 4);
        b[n] = 0;
        oled_str(0, 1, b);

        /* 用 spd 命令设的速度不属于任何一档，显示 USER */
        const char *sn = (prm.base_speed == speed_tab[speed_idx]) ? speed_name[speed_idx] : "USER";
        n = 0; memcpy(b, "SPD ", 4); n = 4;
        strcpy(b + n, sn); n += (int)strlen(sn);
        b[n++] = ' ';
        n += fmt_int(b + n, prm.base_speed, 0);
        strcpy(b + n, cal_ok ? "  CAL OK" : "  CAL --");
        oled_str(0, 2, b);

        n = 0; memcpy(b, "POS ", 4); n = 4;
        if (line.on_line) n += fmt_int(b + n, line.pos, 5);
        else { strcpy(b + n, "  ---"); n += 5; }
        b[n] = 0;
        oled_str(0, 3, b);
    }
    if (msg[0] && (int32_t)(msg_until - now) > 0) oled_str(0, 4, msg);
    else msg[0] = 0;
    /* 7 路传感器柱状图 */
    for (int i = 0; i < SENSOR_NUM; i++) oled_bar((uint8_t)(2 + i * 18), 14, norm[i]);
    oled_flush();
}

/* ------------------------------------------------------------------ */
int main(void)
{
    board_init();
    motor_set(0, 0);
    motor_enable(0);
    ir_set(1);                              /* 打开传感器红外灯 */

    line_cal_default(&cal);
    ctrl_default_params(&prm);
    if (storage_load(&cal, &prm, &cal_ok)) {
        for (uint8_t i = 0; i < 3; i++) if (speed_tab[i] == prm.base_speed) speed_idx = i;
    } else {
        prm.base_speed = speed_tab[speed_idx];
    }
    ctrl_reset(&ctl, &prm);

    HAL_Delay(20);
    vbat = (float)g_adc[ADC_IDX_VBAT] * VBAT_SCALE;
    /* No display fitted. */
#ifdef LINECAR_PRO
    feedback_init();
    set_msg(fb.ready ? "PRO READY" : "PRO INIT FAIL", HAL_GetTick());
#endif
    serial_write("\r\nLC4 Vision ready. type help\r\n");
    beep_n(1);

    uint32_t t_ctrl = HAL_GetTick(), t_key = t_ctrl, t_slow = t_ctrl, t_log = t_ctrl, t_oled = t_ctrl;
    char cmdline[48];

    while (1) {
        uint32_t now = HAL_GetTick();

        /* 控制循环：固定 2ms */
        if (now - t_ctrl >= CTRL_PERIOD_MS) {
            t_ctrl += CTRL_PERIOD_MS;
            if (now - t_ctrl > 20) t_ctrl = now;   /* 被耽误太久就重新对齐 */
            control_tick(now);
        }

        /* 按键 10ms 扫描 */
        if (now - t_key >= 10) {
            t_key = now;
            handle_key(key_scan(now), now);
        }

        /* 慢任务 20ms：电池电压、LED、蜂鸣器 */
        if (now - t_slow >= 20) {
            t_slow = now;
            float v = (float)g_adc[ADC_IDX_VBAT] * VBAT_SCALE;
            vbat += 0.05f * (v - vbat);
            if ((state == ST_RUN || state == ST_CAL_AUTO) && vbat < VBAT_CUTOFF) {
                if (t_lowbat == 0) t_lowbat = now;
                if (now - t_lowbat > 500) {
                    enter_state(ST_IDLE, now);
                    set_msg("BATTERY LOW, STOP", now);
                    beep(1000);
                }
            } else {
                t_lowbat = 0;
            }
            /* LED：运行时常亮，待机时 1Hz 闪，看到线时亮 */
            led_set(state == ST_RUN ? 1 : (line.on_line || ((now / 500) & 1)));
        }
        beep_task(now);

        /* 串口命令 */
        if (serial_getline(cmdline, sizeof(cmdline))) handle_cmd(cmdline, now);
        if (log_on && now - t_log >= LOG_PERIOD_MS) {
            t_log = now;
            send_log(now);
        }

        /* OLED：只在待机/手动校准时刷新（整屏刷新要 25ms，会打断控制） */
        if ((state == ST_IDLE || state == ST_CAL_MANUAL) && oled_ok() && now - t_oled >= 150) {
            t_oled = now;
            draw_oled(now);
            oled_dirty = 0;
        } else if (oled_dirty && oled_ok() && (state == ST_RUN || state == ST_CAL_AUTO)) {
            draw_oled(now);          /* 进入运行/校准时画一次静态画面 */
            oled_dirty = 0;
            t_ctrl = HAL_GetTick();
            if (state == ST_CAL_AUTO) t_state = t_ctrl;   /* 摆动计时从画完屏开始 */
        }
    }
}
