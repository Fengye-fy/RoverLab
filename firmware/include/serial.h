/**
 * serial.h —— USART1 中断收发（环形缓冲，不阻塞），可接 USB-TTL 或 HC-05/HC-06 蓝牙
 */
#ifndef SERIAL_H
#define SERIAL_H

#include <stdint.h>

void serial_write(const char *s);
/* 收到完整一行（以 \r 或 \n 结尾）时返回 1，并把内容（不含换行）拷到 line */
int  serial_getline(char *line, int maxlen);

#endif
