/**
 * oled.h —— 0.96寸 SSD1306 128x64 I2C OLED（地址 0x3C），带显存，flush 时整屏刷新
 *   只能显示 ASCII 32..95，小写字母自动显示成大写。
 *   注意：1.3寸的 SH1106 屏不兼容，请买 0.96寸 SSD1306。
 */
#ifndef OLED_H
#define OLED_H

#include <stdint.h>

int  oled_init(void);           /* 返回 1 = 屏幕存在 */
int  oled_ok(void);
void oled_clear(void);
void oled_str(uint8_t col, uint8_t page, const char *s);   /* col: 0..20 字符列, page: 0..7 行 */
void oled_bar(uint8_t x, uint8_t w, uint16_t val);         /* 画竖条（第5~7行，24像素高），val 0..1000 */
void oled_flush(void);          /* 整屏刷新约 25ms，跑车时不要调用 */

#endif
