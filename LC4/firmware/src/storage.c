#include <string.h>
#include "storage.h"
#include "board.h"

#define STORE_ADDR   0x0800FC00UL       /* 64KB Flash 的最后一页（第63页） */
#define STORE_MAGIC  0x4C433430UL       /* "LCAR" */
#define STORE_VER    2

typedef struct {
    uint32_t magic;
    uint32_t version;
    line_cal_t cal;
    float kp, ki, kd;
    int32_t base_speed;
    uint32_t cal_ok;
    uint32_t checksum;
} store_t;

static uint32_t sum32(const void *p, uint32_t len)
{
    const uint8_t *b = (const uint8_t *)p;
    uint32_t s = 0x12345678UL;
    for (uint32_t i = 0; i < len; i++) s = (s << 5) + s + b[i];   /* djb2 */
    return s;
}

int storage_load(line_cal_t *cal, ctrl_params_t *prm, uint8_t *cal_ok)
{
    store_t st;
    memcpy(&st, (const void *)STORE_ADDR, sizeof(st));
    if (st.magic != STORE_MAGIC || st.version != STORE_VER) return 0;
    if (st.checksum != sum32(&st, sizeof(st) - sizeof(uint32_t))) return 0;
    *cal = st.cal;
    prm->kp = st.kp;
    prm->ki = st.ki;
    prm->kd = st.kd;
    prm->base_speed = (int16_t)st.base_speed;
    *cal_ok = (uint8_t)st.cal_ok;
    return 1;
}

int storage_save(const line_cal_t *cal, const ctrl_params_t *prm, uint8_t cal_ok)
{
    store_t st;
    memset(&st, 0, sizeof(st));
    st.magic = STORE_MAGIC;
    st.version = STORE_VER;
    st.cal = *cal;
    st.kp = prm->kp;
    st.ki = prm->ki;
    st.kd = prm->kd;
    st.base_speed = prm->base_speed;
    st.cal_ok = cal_ok;
    st.checksum = sum32(&st, sizeof(st) - sizeof(uint32_t));

    FLASH_EraseInitTypeDef er = {0};
    uint32_t page_err = 0;
    er.TypeErase = FLASH_TYPEERASE_PAGES;
    er.PageAddress = STORE_ADDR;
    er.NbPages = 1;

    HAL_FLASH_Unlock();
    int ok = (HAL_FLASHEx_Erase(&er, &page_err) == HAL_OK);
    const uint32_t *w = (const uint32_t *)&st;
    for (uint32_t i = 0; ok && i < sizeof(st) / 4; i++) {
        ok = (HAL_FLASH_Program(FLASH_TYPEPROGRAM_WORD, STORE_ADDR + i * 4, w[i]) == HAL_OK);
    }
    HAL_FLASH_Lock();
    return ok;
}
