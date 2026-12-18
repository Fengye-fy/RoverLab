/* Compiled inside test_main.c with the V2 build flags and a fake I2C bus. */
I2C_HandleTypeDef hi2c2;
static int cm = 70, gyro, disconnected;
HAL_StatusTypeDef HAL_I2C_Mem_Write(I2C_HandleTypeDef *h, uint16_t addr, uint16_t reg,
    uint16_t size, uint8_t *b, uint16_t n, uint32_t timeout)
{
    return disconnected ? HAL_ERROR : HAL_OK;
}
HAL_StatusTypeDef HAL_I2C_Mem_Read(I2C_HandleTypeDef *h, uint16_t addr, uint16_t reg,
    uint16_t size, uint8_t *b, uint16_t n, uint32_t timeout)
{
    if (disconnected) return HAL_ERROR;
    if (addr == 0xd0 && reg == 0x75) b[0] = 0x68;
    else if (addr == 0x22 && reg == 1) b[0] = 1;
    else if (n == 2 && ((addr == 0x22 && reg == 3) || (addr == 0xd0 && reg == 0x47))) {
        int v = reg == 3 ? cm : gyro;
        b[0] = v >> 8; b[1] = v;
    } else return HAL_ERROR;
    return HAL_OK;
}

static void test_pro(void)
{
    reset_fw();
    disconnected = 1;
    feedback_init();
    try_start(fake_tick);
    CHECK(state == ST_IDLE, "started without devices");
    disconnected = 0;
    feedback_init();
    cm = 20;
    try_start(fake_tick);
    CHECK(state == ST_IDLE, "started near obstacle");
    cm = 70;
    try_start(fake_tick);
    CHECK(state == ST_RUN, "failed pro startup");
    cm = 23;
    control_tick(fake_tick += 50);
    CHECK(state == ST_IDLE && !(stubGPIOB.ODR & STBY_PIN), "obstacle did not disable motors");
    cm = 70;
    try_start(fake_tick);
    disconnected = 1;
    control_tick(fake_tick += 10);
    CHECK(state == ST_IDLE, "disconnected IMU ignored");
    disconnected = 0;
    try_start(fake_tick);
    gyro = 6550;
    for (int i = 0; i < 10; i++) {
        CHECK(!feedback_poll(fake_tick += 10, 1), "sensor read failed");
    }
    CHECK(fb.yaw > 9.99f && fb.yaw < 10.01f, "yaw integration %f", fb.yaw);
    gyro = 0;
    ctl.status = CTRL_SEARCH;
    int16_t l = 350, r = 350;
    feedback_drive(fake_tick, &ctl, &l, &r);
    fb.yaw += 120;
    CHECK(feedback_drive(fake_tick, &ctl, &l, &r) != NULL, "search angle not bounded");
    feedback_begin(fake_tick);
    ctl.status = CTRL_TRACKING;
    const char *error = NULL;
    for (int i = 0; i < 15; i++) {
        pulses[1] += 10;
        l = r = 350;
        error = feedback_drive(fake_tick += 20, &ctl, &l, &r);
        if (i == 5) CHECK(l > r, "slow wheel should receive higher command");
    }
    CHECK(error && !strcmp(error, "LEFT ENCODER"), "missing left encoder not detected");
    reset_fw();
    printf("Pro sensor and feedback checks complete\n");
}
