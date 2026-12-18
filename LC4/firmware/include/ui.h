/**
 * ui.h —— 按键 / 蜂鸣器 / 小工具
 */
#ifndef UI_H
#define UI_H

#include <stdint.h>

typedef enum {
    KEY_NONE = 0,
    KEY1_DOWN, KEY1_SHORT, KEY1_LONG,
    KEY2_DOWN, KEY2_SHORT, KEY2_LONG,
} key_event_t;

/* 每 10ms 调用一次，返回按键事件：
 *   DOWN  ：刚按下（消抖后）
 *   LONG  ：按住超过 KEY_LONG_MS（按住期间就发出）
 *   SHORT ：松手时，并且这次按下没发过 LONG、也没被 key_ignore_until_release() 处理掉
 * 同一次扫描两个键都有事件时，只报 KEY1 的（KEY1 是停车键） */
key_event_t key_scan(uint32_t now);
/* 现在按着的键，这次按下算是处理完了：松手前不再产生 LONG / SHORT（比如按下就停车之后） */
void key_ignore_until_release(void);

void beep(uint16_t ms);                         /* 响一声 */
void beep_n(uint8_t n);                         /* 响 n 声（短） */
void beep_task(uint32_t now);                   /* 主循环里调用 */

/* 不用 printf 的轻量格式化，返回写入的字符数 */
int fmt_int(char *dst, int32_t v, int width);   /* width>0 时右对齐补空格 */
int fmt_fixed(char *dst, float v, int decimals);/* 定点小数 */
float parse_float(const char *s, int *ok);

#endif
