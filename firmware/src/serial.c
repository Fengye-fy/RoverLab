#include "serial.h"
#include "board.h"

#define TXBUF 512
#define RXBUF 128

static volatile uint8_t  txb[TXBUF];
static volatile uint16_t tx_head, tx_tail;
static volatile uint8_t  rxb[RXBUF];
static volatile uint16_t rx_head, rx_tail;

void serial_write(const char *s)
{
    while (*s) {
        uint16_t next = (uint16_t)((tx_head + 1) % TXBUF);
        if (next == tx_tail) break;             /* 缓冲满了就丢掉，绝不阻塞控制循环 */
        txb[tx_head] = (uint8_t)*s++;
        tx_head = next;
    }
    __HAL_UART_ENABLE_IT(&huart1, UART_IT_TXE);
}

int serial_getline(char *line, int maxlen)
{
    static char acc[64];
    static int n = 0;
    while (rx_tail != rx_head) {
        char c = (char)rxb[rx_tail];
        rx_tail = (uint16_t)((rx_tail + 1) % RXBUF);
        if (c == '\r' || c == '\n') {
            if (n == 0) continue;
            int k = 0;
            for (; k < n && k < maxlen - 1; k++) line[k] = acc[k];
            line[k] = 0;
            n = 0;
            return 1;
        }
        if (n < (int)sizeof(acc) - 1) acc[n++] = c;
    }
    return 0;
}

void USART1_IRQHandler(void)
{
    uint32_t sr = USART1->SR;
    if (sr & (USART_SR_RXNE | USART_SR_ORE)) {
        uint8_t c = (uint8_t)USART1->DR;        /* 读 DR 同时清除 RXNE/ORE */
        uint16_t next = (uint16_t)((rx_head + 1) % RXBUF);
        if (next != rx_tail) {
            rxb[rx_head] = c;
            rx_head = next;
        }
    }
    if ((sr & USART_SR_TXE) && (USART1->CR1 & USART_CR1_TXEIE)) {
        if (tx_tail != tx_head) {
            USART1->DR = txb[tx_tail];
            tx_tail = (uint16_t)((tx_tail + 1) % TXBUF);
        } else {
            USART1->CR1 &= ~USART_CR1_TXEIE;    /* 发完了，关 TXE 中断 */
        }
    }
}
