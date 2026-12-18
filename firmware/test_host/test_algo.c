/**
 * test_algo.c —— 算法单元测试（电脑上运行）
 */
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include "config.h"
#include "linesensor.h"
#include "pid.h"
#include "control.h"

static int fails = 0;
#define CHECK(cond, ...) do { if (!(cond)) { printf("FAIL %s:%d: ", __FILE__, __LINE__); printf(__VA_ARGS__); printf("\n"); fails++; } } while (0)

static void test_normalize(void)
{
    line_cal_t c;
    for (int i = 0; i < SENSOR_NUM; i++) { c.min[i] = 400; c.max[i] = 3400; }
    uint16_t raw[SENSOR_NUM] = {400, 3400, 1900, 100, 4095, 2650, 400};
    uint16_t n[SENSOR_NUM];
    line_normalize(&c, raw, n);
    CHECK(n[0] == 0, "min->0 got %u", n[0]);
    CHECK(n[1] == 1000, "max->1000 got %u", n[1]);
    CHECK(n[2] == 500, "mid->500 got %u", n[2]);
    CHECK(n[3] == 0, "below min clamps got %u", n[3]);
    CHECK(n[4] == 1000, "above max clamps got %u", n[4]);
    CHECK(n[5] == 750, "3/4 got %u", n[5]);
}

static void test_position(void)
{
    uint16_t n[SENSOR_NUM];
    line_result_t r = {0};
    /* 线正中 */
    uint16_t a[SENSOR_NUM] = {0, 0, 0, 1000, 0, 0, 0};
    for (int i = 0; i < SENSOR_NUM; i++) n[i] = a[i];
    line_compute(n, &r);
    CHECK(r.on_line && r.pos == 0, "center pos=%ld", (long)r.pos);
    /* 线在 S4 和 S5 正中间 -> +500 */
    uint16_t b[SENSOR_NUM] = {0, 0, 0, 800, 800, 0, 0};
    for (int i = 0; i < SENSOR_NUM; i++) n[i] = b[i];
    line_compute(n, &r);
    CHECK(r.pos == 500, "between 4/5 pos=%ld", (long)r.pos);
    /* 最左边 */
    uint16_t c[SENSOR_NUM] = {1000, 0, 0, 0, 0, 0, 0};
    for (int i = 0; i < SENSOR_NUM; i++) n[i] = c[i];
    line_compute(n, &r);
    CHECK(r.pos == -3000 && r.count == 1, "leftmost pos=%ld count=%u", (long)r.pos, r.count);
    /* 丢线：保持上次位置 */
    uint16_t d[SENSOR_NUM] = {20, 30, 10, 0, 40, 10, 0};
    for (int i = 0; i < SENSOR_NUM; i++) n[i] = d[i];
    line_compute(n, &r);
    CHECK(!r.on_line && r.pos == -3000, "lost keeps pos=%ld", (long)r.pos);
    /* 全黑 */
    for (int i = 0; i < SENSOR_NUM; i++) n[i] = 950;
    line_compute(n, &r);
    CHECK(r.count == SENSOR_NUM && r.pos == 0, "all black count=%u pos=%ld", r.count, (long)r.pos);
}

static void test_cal(void)
{
    line_cal_t c;
    int bad;
    line_cal_begin(&c);
    uint16_t w[SENSOR_NUM] = {400, 410, 420, 430, 440, 450, 460};
    uint16_t k[SENSOR_NUM] = {3300, 3310, 3320, 3330, 3340, 3350, 600};   /* S7 坏了 */
    line_cal_update(&c, w);
    line_cal_update(&c, k);
    CHECK(!line_cal_valid(&c, &bad) && bad == 6, "bad sensor detect bad=%d", bad);
    k[6] = 3000;
    line_cal_update(&c, k);
    CHECK(line_cal_valid(&c, &bad), "cal valid");
}

static void test_pid(void)
{
    pidc_t p;
    pid_init(&p, 0.2f, 0.0f, 0.0f, 100.0f, 1.0f, 1000.0f);
    float u = pid_update(&p, 0.0f, 1000.0f, 0.002f);
    CHECK(fabsf(u + 200.0f) < 1e-3f, "P only u=%f", u);
    pid_init(&p, 0.0f, 0.0f, 0.01f, 100.0f, 1.0f, 1000.0f);
    pid_update(&p, 0, 0, 0.002f);
    u = pid_update(&p, 0, 10, 0.002f);      /* d(meas)/dt = 5000/s -> u = -50 */
    CHECK(fabsf(u + 50.0f) < 1e-2f, "D u=%f", u);
    pid_init(&p, 0.0f, 10.0f, 0.0f, 100.0f, 1.0f, 1000.0f);
    for (int i = 0; i < 10000; i++) u = pid_update(&p, 0, -1000, 0.002f);
    CHECK(fabsf(u - 100.0f) < 1e-3f, "I clamp u=%f", u);
}

static void test_control(void)
{
    ctrl_params_t prm; ctrl_state_t st; line_result_t lr = {0};
    int16_t l, r;
    ctrl_default_params(&prm);
    prm.base_speed = 500;
    ctrl_reset(&st, &prm);
    lr.on_line = 1; lr.count = 1; lr.pos = 2000;     /* 线在右边 */
    ctrl_step(&st, &prm, &lr, 2, &l, &r);
    CHECK(l > r, "line right -> turn right l=%d r=%d", l, r);
    lr.pos = -2000;
    ctrl_reset(&st, &prm);
    ctrl_step(&st, &prm, &lr, 2, &l, &r);
    CHECK(l < r, "line left -> turn left l=%d r=%d", l, r);
    /* 丢线后朝最后方向转 */
    lr.on_line = 0; lr.count = 0;
    ctrl_status_t s = ctrl_step(&st, &prm, &lr, 2, &l, &r);
    CHECK(s == CTRL_SEARCH && l < 0 && r > 0, "lost search left s=%d l=%d r=%d", s, l, r);
    /* 丢线超时停车 */
    for (int i = 0; i < 1000; i++) s = ctrl_step(&st, &prm, &lr, 2, &l, &r);
    CHECK(s == CTRL_STOPPED && l == 0 && r == 0, "lost timeout stop s=%d", s);
    /* 十字直行 */
    ctrl_reset(&st, &prm);
    lr.on_line = 1; lr.count = 7; lr.pos = 0;
    s = ctrl_step(&st, &prm, &lr, 2, &l, &r);
    CHECK(s == CTRL_CROSS && l == 500 && r == 500, "cross straight");
    /* 占空比映射 */
    CHECK(ctrl_cmd_to_duty(0) == 0, "duty 0");
    CHECK(ctrl_cmd_to_duty(100) == 100 + MOTOR_DEADZONE, "duty dz");
    CHECK(ctrl_cmd_to_duty(-1000) == -MOTOR_DUTY_LIMIT, "duty limit");
    /* 校准摆动：左右时间相等、最终停下 */
    long sum = 0; int t;
    for (t = 0; t < 10000; t += 2) {
        if (!ctrl_cal_swing((uint32_t)t, &l, &r)) break;
        sum += r;       /* r>0 左转 */
    }
    CHECK(t == 2 * CAL_SWINGS * CAL_SWING_MS, "swing duration %d", t);
    CHECK(labs(sum) <= CAL_TURN_SPEED * 2, "swing balanced sum=%ld", sum);
}

static void test_ring_filter(void)
{
    ctrl_state_t st;
    ctrl_params_t p;
    int16_t l, r;
    line_result_t split = {.on_line=1, .count=2, .mask=0x09, .pos=-1500};
    line_result_t single = {.on_line=1, .count=1, .mask=0x08};
    ctrl_default_params(&p);
    ctrl_reset(&st, &p);
    ctrl_step(&st, &p, &split, 2, &l, &r);
    CHECK(st.last_pos == split.pos && !st.branch, "normal mode changed");
    ctrl_reset(&st, &p);
    st.rings = 1;
    for (int i = 0; i < 10; i++) {
        ctrl_step(&st, &p, &split, 2, &l, &r);
        ctrl_step(&st, &p, &single, 2, &l, &r);
    }
    CHECK(!st.branch && !st.ring_side, "isolated split triggered entry");
    for (int i = 0; i < 4; i++) ctrl_step(&st, &p, &split, 2, &l, &r);
    CHECK(st.branch == -1 && st.last_pos == -3000, "missed left entry");
    for (int i = 0; i < 50; i++) ctrl_step(&st, &p, &single, 2, &l, &r);
    ctrl_step(&st, &p, &split, 2, &l, &r);
    CHECK(st.branch == -1 && st.ring_side == -1, "early exit");
}

int main(void)
{
    test_ring_filter();
    test_normalize();
    test_position();
    test_cal();
    test_pid();
    test_control();
    if (fails) { printf("%d test(s) FAILED\n", fails); return 1; }
    printf("all algorithm tests passed\n");
    return 0;
}
