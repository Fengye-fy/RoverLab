#include "ui.h"
#include "board.h"

/* ---------------- 按键 ---------------- */
typedef struct {
    GPIO_TypeDef *port;
    uint16_t pin;
    uint8_t  stable;        /* 消抖后的状态：1 = 按下 */
    uint8_t  cnt;
    uint8_t  handled;       /* 这次按下已经处理完（发过长按，或被主程序处理掉），松手时不再发短按 */
    uint32_t t_down;
} button_t;

static button_t keys[2] = {
    {KEY1_PORT, KEY1_PIN, 0, 0, 0, 0},
    {KEY2_PORT, KEY2_PIN, 0, 0, 0, 0},
};

key_event_t key_scan(uint32_t now)
{
    key_event_t ev = KEY_NONE;
    for (int k = 0; k < 2; k++) {
        button_t *K = &keys[k];
        key_event_t e = KEY_NONE;
        uint8_t raw = (HAL_GPIO_ReadPin(K->port, K->pin) == GPIO_PIN_RESET);   /* 低电平 = 按下 */
        if (raw != K->stable) {
            if (++K->cnt >= 3) {            /* 连续 3 次(30ms)一致才认 */
                K->stable = raw;
                K->cnt = 0;
                if (raw) {
                    K->t_down = now;
                    K->handled = 0;
                    e = (k == 0) ? KEY1_DOWN : KEY2_DOWN;
                } else if (!K->handled) {
                    e = (k == 0) ? KEY1_SHORT : KEY2_SHORT;
                }
            }
        } else {
            K->cnt = 0;
        }
        if (K->stable && !K->handled && (now - K->t_down) >= KEY_LONG_MS) {
            K->handled = 1;
            e = (k == 0) ? KEY1_LONG : KEY2_LONG;
        }
        if (ev == KEY_NONE) ev = e;         /* 两个键同时有事件时 KEY1 优先 */
    }
    return ev;
}

void key_ignore_until_release(void)
{
    for (int k = 0; k < 2; k++) keys[k].handled = 1;
}

/* ---------------- 蜂鸣器（非阻塞） ---------------- */
static uint32_t bz_until = 0;
static uint8_t  bz_left = 0;
static uint8_t  bz_on = 0;
static uint32_t bz_next = 0;

void beep(uint16_t ms)
{
    HAL_GPIO_WritePin(BEEP_PORT, BEEP_PIN, GPIO_PIN_SET);
    bz_on = 1;
    bz_left = 0;
    bz_until = HAL_GetTick() + ms;
}

void beep_n(uint8_t n)
{
    if (n == 0) return;
    beep(60);
    bz_left = (uint8_t)(n - 1);
}

void beep_task(uint32_t now)
{
    if (bz_on && (int32_t)(now - bz_until) >= 0) {
        HAL_GPIO_WritePin(BEEP_PORT, BEEP_PIN, GPIO_PIN_RESET);
        bz_on = 0;
        bz_next = now + 80;
    } else if (!bz_on && bz_left && (int32_t)(now - bz_next) >= 0) {
        uint8_t left = bz_left;
        beep(60);
        bz_left = (uint8_t)(left - 1);
    }
}

/* ---------------- 格式化 ---------------- */
int fmt_int(char *dst, int32_t v, int width)
{
    char tmp[12];
    int n = 0, neg = v < 0;
    uint32_t u = neg ? (uint32_t)(-(v + 1)) + 1u : (uint32_t)v;
    do { tmp[n++] = (char)('0' + u % 10u); u /= 10u; } while (u);
    if (neg) tmp[n++] = '-';
    int len = 0;
    for (int i = n; i < width; i++) dst[len++] = ' ';
    while (n) dst[len++] = tmp[--n];
    dst[len] = 0;
    return len;
}

int fmt_fixed(char *dst, float v, int decimals)
{
    int len = 0;
    if (v < 0) { dst[len++] = '-'; v = -v; }
    int32_t scale = 1;
    for (int i = 0; i < decimals; i++) scale *= 10;
    int32_t iv = (int32_t)(v * (float)scale + 0.5f);
    len += fmt_int(dst + len, iv / scale, 0);
    if (decimals > 0) {
        dst[len++] = '.';
        int32_t frac = iv % scale;
        for (int32_t d = scale / 10; d > 0; d /= 10) {
            dst[len++] = (char)('0' + (frac / d) % 10);
        }
    }
    dst[len] = 0;
    return len;
}

float parse_float(const char *s, int *ok)
{
    float sign = 1.0f, v = 0.0f, f = 0.1f;
    int digits = 0;
    while (*s == ' ') s++;
    if (*s == '-') { sign = -1.0f; s++; } else if (*s == '+') { s++; }
    while (*s >= '0' && *s <= '9') { v = v * 10.0f + (float)(*s - '0'); s++; digits++; }
    if (*s == '.') {
        s++;
        while (*s >= '0' && *s <= '9') { v += f * (float)(*s - '0'); f *= 0.1f; s++; digits++; }
    }
    if (ok) *ok = (digits > 0);
    return sign * v;
}
