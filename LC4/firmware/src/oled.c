#include <string.h>
#include "oled.h"
#include "board.h"

#define OLED_ADDR   (0x3C << 1)

extern const uint8_t font6x8[64][6];

static uint8_t fb[8][128];
static int present = 0;

static int cmd(uint8_t c)
{
    return HAL_I2C_Mem_Write(&hi2c2, OLED_ADDR, 0x00, I2C_MEMADD_SIZE_8BIT, &c, 1, 10) == HAL_OK;
}

int oled_init(void)
{
    static const uint8_t init_seq[] = {
        0xAE,       /* display off */
        0xD5, 0x80, /* clock div */
        0xA8, 0x3F, /* multiplex 64 */
        0xD3, 0x00, /* display offset */
        0x40,       /* start line 0 */
        0x8D, 0x14, /* charge pump on */
        0x20, 0x00, /* horizontal addressing mode */
#if OLED_FLIP
        0xA0,       /* 旋转180°：segment 不反转 */
        0xC0,       /*           COM 正向扫描 */
#else
        0xA1,       /* segment remap */
        0xC8,       /* COM scan dec */
#endif
        0xDA, 0x12, /* COM pins */
        0x81, 0xCF, /* contrast */
        0xD9, 0xF1, /* precharge */
        0xDB, 0x40, /* vcomh */
        0xA4,       /* resume RAM */
        0xA6,       /* normal (not inverted) */
        0xAF        /* display on */
    };
    HAL_Delay(50);
    present = (HAL_I2C_IsDeviceReady(&hi2c2, OLED_ADDR, 2, 10) == HAL_OK);
    if (!present) return 0;
    for (unsigned i = 0; i < sizeof(init_seq); i++) {
        if (!cmd(init_seq[i])) { present = 0; return 0; }
    }
    oled_clear();
    oled_flush();
    return 1;
}

int oled_ok(void) { return present; }

void oled_clear(void) { memset(fb, 0, sizeof(fb)); }

void oled_str(uint8_t col, uint8_t page, const char *s)
{
    if (page > 7) return;
    uint16_t x = (uint16_t)col * 6;
    while (*s && x + 6 <= 128) {
        char c = *s++;
        if (c >= 'a' && c <= 'z') c = (char)(c - 32);
        if (c < 32 || c > 95) c = '?';
        memcpy(&fb[page][x], font6x8[c - 32], 6);
        x += 6;
    }
}

void oled_bar(uint8_t x, uint8_t w, uint16_t val)
{
    if (val > 1000) val = 1000;
    int top = 24 - (int)(val * 24u / 1000u);            /* 第一个点亮像素的行号(0..24) */
    for (uint8_t i = 0; i < w && x + i < 128; i++) {
        for (uint8_t p = 5; p <= 7; p++) {
            uint8_t b = 0;
            for (int bit = 0; bit < 8; bit++) {
                int row = (p - 5) * 8 + bit;            /* 0 = 第5页最上面一行 */
                if (row >= top || row == 23) b |= (uint8_t)(1u << bit);   /* row 23 = 底线 */
            }
            fb[p][x + i] = b;
        }
    }
}

void oled_flush(void)
{
    if (!present) return;
    static const uint8_t win[] = {0x21, 0x00, 0x7F, 0x22, 0x00, 0x07};
    for (unsigned i = 0; i < sizeof(win); i++) cmd(win[i]);
    if (HAL_I2C_Mem_Write(&hi2c2, OLED_ADDR, 0x40, I2C_MEMADD_SIZE_8BIT, &fb[0][0], sizeof(fb), 100) != HAL_OK) {
        present = 0;    /* 屏幕掉线就不再刷，避免拖慢程序 */
    }
}
