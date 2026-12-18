/**
 * control.c —— PID 循迹 + 弯道减速 + 丢线找回 + 横线处理
 *
 * 约定：pos > 0 表示线在车的右边 -> 需要右转 -> 左轮快、右轮慢
 */
#include "control.h"
#include "config.h"

static int16_t clamp16(int32_t v, int32_t lim)
{
    if (v > lim) return (int16_t)lim;
    if (v < -lim) return (int16_t)(-lim);
    return (int16_t)v;
}

void ctrl_default_params(ctrl_params_t *p)
{
    p->kp = PID_KP_DEFAULT;
    p->ki = PID_KI_DEFAULT;
    p->kd = PID_KD_DEFAULT;
    p->base_speed = SPEED_MID;
    p->curve_slowdown = CURVE_SLOWDOWN;
    p->lost_turn = LOST_TURN_SPEED;
    p->lost_stop_ms = LOST_STOP_MS;
    p->stop_on_cross = STOP_ON_CROSS_LINE;
}

void ctrl_reset(ctrl_state_t *s, const ctrl_params_t *p)
{
    *s = (ctrl_state_t){0};
    pid_init(&s->pid, p->kp, p->ki, p->kd, PID_I_LIMIT, PID_D_FILTER, (float)MOTOR_CMD_MAX);
    s->status = CTRL_TRACKING;
}

/* 相切处先看到两条线，随后合并、再次分开。锁住同一侧直到驶离，
 * 下次遇到分叉时选相反侧出环。普通单线仍使用模拟量重心。 */
static int32_t ring_position(ctrl_state_t *s, const line_result_t *line,
                             uint32_t dt_ms, int speed)
{
    int lo[2], hi[2], groups = 0;
    for (int i = 0; i < SENSOR_NUM; i++) {
        if (!(line->mask & (1u << i))) continue;
        if (i == 0 || !(line->mask & (1u << (i - 1)))) {
            if (groups == 2) { s->split_ms = 0; return line->pos; }
            lo[groups++] = i;
        }
        hi[groups - 1] = i;
    }
    if (groups != 2) {
        s->split_ms = 0;
        if (s->branch) {
            s->clear_travel += speed * dt_ms;
            /* 跨过中间的合线段 */
            if (!s->hold_exit && s->clear_travel >= RING_CLEAR_TRAVEL) s->branch = 0;
        }
        return line->pos;
    }
    s->clear_travel = 0;
    int mid = SENSOR_NUM / 2;
    if (!s->branch) {
        int side = s->ring_side ? -s->ring_side :
                   (lo[0] + hi[0] + lo[1] + hi[1] < 4 * mid ? -1 : 1);
        if (side != s->candidate) s->split_ms = 0;
        s->candidate = side;
        s->split_ms += dt_ms;
        if (s->split_ms < RING_CONFIRM_MS) return s->last_pos;
        s->branch = side;
        s->ring_side = s->ring_side ? 0 : side;
    }
    int k = s->branch > 0;
    return (lo[k] + hi[k] - 2 * mid) * 500;
}

ctrl_status_t ctrl_step(ctrl_state_t *s, const ctrl_params_t *p, const line_result_t *line,
                        uint32_t dt_ms, int16_t *left, int16_t *right)
{
    const float dt = (float)dt_ms * 0.001f;
    s->run_ms += dt_ms;

    /* 参数可能被串口改过，每次同步一下 */
    s->pid.kp = p->kp;
    s->pid.ki = p->ki;
    s->pid.kd = p->kd;

    if (s->status == CTRL_STOPPED) {
        *left = 0;
        *right = 0;
        return s->status;
    }

    /* ---------- 1. 横线 / 十字 ---------- */
    if (line->count >= LINE_CROSS_COUNT) {
        s->split_ms = 0;
        if (p->stop_on_cross && s->run_ms > STOP_LINE_ARM_MS) {
            s->status = CTRL_STOPPED;
            *left = 0;
            *right = 0;
            return s->status;
        }
        /* 十字路口：保持直行，不更新 PID，避免被全黑干扰 */
        s->status = CTRL_CROSS;
        s->lost_ms = 0;
        *left = p->base_speed;
        *right = p->base_speed;
        return s->status;
    }

    /* ---------- 2. 丢线 ---------- */
    if (!line->on_line) {
        s->split_ms = 0;
        s->lost_ms += dt_ms;
        if (s->lost_ms > p->lost_stop_ms) {
            s->status = CTRL_STOPPED;
            *left = 0;
            *right = 0;
            return s->status;
        }
        s->status = CTRL_SEARCH;
        /* 朝最后看到线的方向原地转（直角弯就是靠这个过的） */
        if (s->last_pos >= 0) {     /* 线在右边 -> 右转 */
            *left = p->lost_turn;
            *right = (int16_t)(-p->lost_turn);
        } else {
            *left = (int16_t)(-p->lost_turn);
            *right = p->lost_turn;
        }
        return s->status;
    }

    /* ---------- 3. 正常循迹 ---------- */
    if (s->status == CTRL_SEARCH) {
        pid_reset(&s->pid);         /* 刚找回线，清掉旧的微分/积分 */
    }
    s->status = CTRL_TRACKING;
    s->lost_ms = 0;
    int32_t pos = s->rings ? ring_position(s, line, dt_ms, p->base_speed) : line->pos;
    s->last_pos = pos;

    float u = pid_update(&s->pid, 0.0f, (float)pos, dt);   /* u = -Kp*pos ... */

    /* 弯道减速：偏得越多越慢 */
    float apos = (float)(pos < 0 ? -pos : pos) / 3000.0f;
    if (apos > 1.0f) apos = 1.0f;
    float base = (float)p->base_speed * (1.0f - p->curve_slowdown * apos);

    *left  = clamp16((int32_t)(base - u), MOTOR_CMD_MAX);
    *right = clamp16((int32_t)(base + u), MOTOR_CMD_MAX);
    return s->status;
}

int16_t ctrl_cmd_to_duty(int16_t cmd)
{
    if (cmd == 0) return 0;
    int32_t a = cmd < 0 ? -(int32_t)cmd : cmd;
    a += MOTOR_DEADZONE;
    if (a > MOTOR_DUTY_LIMIT) a = MOTOR_DUTY_LIMIT;
    return (int16_t)(cmd < 0 ? -a : a);
}

int ctrl_cal_swing(uint32_t t_ms, int16_t *left, int16_t *right)
{
    const uint32_t T = CAL_SWING_MS;
    const uint32_t total = 2u * CAL_SWINGS * T;
    if (t_ms >= total) {
        *left = 0;
        *right = 0;
        return 0;
    }
    /* 首尾各半段，中间整段交替：左右转的总时间相等，结束时车头基本回到原方向 */
    uint32_t seg = (t_ms + T / 2u) / T;
    int16_t s = (seg % 2u == 0u) ? CAL_TURN_SPEED : (int16_t)(-CAL_TURN_SPEED);
    *left = (int16_t)(-s);     /* s>0：左转（左轮后退，右轮前进） */
    *right = s;
    return 1;
}
