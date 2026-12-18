/**
 * sim.c —— 在电脑上对循迹算法做闭环仿真（运动学模型 + 传感器模型）
 *
 * 用的是和单片机完全相同的 linesensor.c / pid.c / control.c，
 * 用来验证控制逻辑、找一组合适的默认 PID 参数。
 *
 * 用法：
 *   sim                      用 config.h 默认参数跑三个速度档，打印结果
 *   sim run KP KD SPEED      指定参数跑一次
 *   sim csv KP KD SPEED      跑一次并把轨迹输出到 sim_track.csv / sim_car.csv
 *   sim rings [radius_m]    左右相切环，各绕一次后回到直线
 *   sim grid                 网格搜索 KP/KD
 */
#include <math.h>
#ifndef M_PI
#define M_PI 3.14159265358979323846
#endif
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "config.h"
#include "linesensor.h"
#include "control.h"
#ifdef LINECAR_PRO
#include "feedback.h"
#endif

/* ---------------- 车辆参数（和 3D 模型一致） ---------------- */
#define WHEEL_TRACK   0.121   /* 两轮中心距 m */
#define SENSOR_AHEAD  0.125   /* 传感器阵列到驱动轴的距离 m */
#define SENSOR_PITCH  0.0127  /* 传感器间距 m */
#define V_FULL        0.68    /* 占空比100%时的轮速 m/s（TT 1:48, 65mm轮, 7.4V 带载） */
#define FRICTION_DUTY 80      /* 小于这个占空比轮子不转（千分比） */
#define MOTOR_TAU     0.06    /* 电机一阶惯性时间常数 s */
#define LINE_WIDTH    0.018   /* 黑线宽度 m（18mm 电工胶带） */
#define SPOT_R        0.004   /* 传感器光斑半径 m */
#define SIM_DT        0.0005  /* 仿真步长 s */

/* ---------------- 赛道（折线） ---------------- */
#define MAXPTS 20000
static double tx[MAXPTS], ty[MAXPTS];
static int tn = 0;
static double cx, cy, ch;   /* 画笔位置/朝向 */

static void tpush(void) { if (tn < MAXPTS) { tx[tn] = cx; ty[tn] = cy; tn++; } }
static void straight(double len)
{
    int n = (int)(len / 0.003) + 1;
    for (int i = 0; i < n; i++) {
        cx += cos(ch) * len / n;
        cy += sin(ch) * len / n;
        tpush();
    }
}
static void arc(double r, double deg)   /* deg>0 左转 */
{
    double ang = deg * M_PI / 180.0;
    int n = (int)(fabs(ang) * r / 0.003) + 1;
    for (int i = 0; i < n; i++) {
        double da = ang / n;
        cx += cos(ch + da / 2) * 2 * r * sin(fabs(da) / 2);
        cy += sin(ch + da / 2) * 2 * r * sin(fabs(da) / 2);
        ch += da;
        tpush();
    }
}
static void corner(double deg) { ch += deg * M_PI / 180.0; }   /* 直角弯（零半径） */

static int rings, ring_mode;
static double radius = 0.25;
static void build_track(void)
{
    tn = 0; cx = 0; cy = 0; ch = 0; tpush();
    if (rings) {
        straight(0.7);
        arc(radius, 360);
        straight(1.0);
        arc(radius, -360);
        straight(0.7);
        return;
    }
    straight(0.8);
    arc(0.30, 90);
    straight(0.4);
    arc(0.25, -90);      /* S 弯 */
    straight(0.3);
    corner(90);          /* 左直角 */
    straight(0.5);
    arc(0.40, 180);
    straight(0.4);
    corner(-90);         /* 右直角 */
    straight(0.6);
    arc(0.20, -120);     /* 急弯 */
    straight(0.4);
    corner(-90);
    straight(0.25);      /* 两个连续直角 */
    corner(90);
    straight(0.8);
}

/* 点到赛道的最短距离；同时返回最近点在赛道上的序号 */
static double dist_to_track(double px, double py, int *seg_out)
{
    double best = 1e9; int bi = 0;
    for (int i = 0; i + 1 < tn; i++) {
        double ax = tx[i], ay = ty[i], bx = tx[i + 1], by = ty[i + 1];
        double vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
        double L = vx * vx + vy * vy;
        double t = L > 0 ? (wx * vx + wy * vy) / L : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        double dx = ax + t * vx - px, dy = ay + t * vy - py;
        double d = dx * dx + dy * dy;
        if (d < best) { best = d; bi = i; }
    }
    if (seg_out) *seg_out = bi;
    return sqrt(best);
}

/* 简单可复现的伪随机噪声 */
static unsigned rng = 12345;
static double noise(double amp)
{
    rng = rng * 1103515245u + 12345u;
    return ((double)((rng >> 8) & 0xFFFF) / 65535.0 - 0.5) * 2 * amp;
}

/* 与 motor.c 相同的指令->占空比映射 */
extern int16_t ctrl_cmd_to_duty(int16_t cmd);

static double duty_to_speed(int duty)
{
    int a = duty < 0 ? -duty : duty;
    if (a <= FRICTION_DUTY) return 0;
    double v = V_FULL * (a - FRICTION_DUTY) / (1000.0 - FRICTION_DUTY);
    return duty < 0 ? -v : v;
}

typedef struct {
    int finished;       /* 1 = 跑完全程 */
    double time;        /* 用时 s */
    double max_err;     /* 最大横向偏差 m（传感器中心到线） */
    double rms_err;
    int lost_events;
} sim_result_t;

static sim_result_t simulate(float kp, float kd, int speed, FILE *csv)
{
    sim_result_t res = {0};
    line_cal_t cal;
    ctrl_params_t prm;
    ctrl_state_t st;
    ctrl_default_params(&prm);
    prm.kp = kp; prm.kd = kd; prm.base_speed = (int16_t)speed;
    ctrl_reset(&st, &prm);
    st.rings = ring_mode;
#ifdef LINECAR_PRO
    double travel_l = 0, travel_r = 0;
    pulses[0] = pulses[1] = 0;
    feedback_begin(0);
#endif

    /* 每路传感器白/黑原始值略有差异，模拟真实器件离散性 */
    double white[SENSOR_NUM], black[SENSOR_NUM];
    for (int i = 0; i < SENSOR_NUM; i++) {
        white[i] = 380 + 40 * (i % 3);
        black[i] = 3150 + 70 * (i % 2);
        cal.min[i] = (uint16_t)(white[i] - 30);   /* 相当于已做过校准 */
        cal.max[i] = (uint16_t)(black[i] + 30);
    }

    double x = 0, y = 0, th = 0, vl = 0, vr = 0;
    int16_t cmd_l = 0, cmd_r = 0;
    double t = 0, ctrl_acc = 0, err_sq = 0; long nerr = 0;
    ctrl_status_t prev = CTRL_TRACKING;
    int stage = 0;
    double tmax = 40.0;

    while (t < tmax) {
        /* ---- 控制器（每 CTRL_PERIOD_MS 执行一次） ---- */
        if (ctrl_acc <= 0) {
            ctrl_acc += CTRL_PERIOD_MS * 0.001;
            uint16_t raw[SENSOR_NUM], norm[SENSOR_NUM];
            double sx = x + cos(th) * SENSOR_AHEAD, sy = y + sin(th) * SENSOR_AHEAD;
            for (int i = 0; i < SENSOR_NUM; i++) {
                double lat = (3 - i) * SENSOR_PITCH;      /* S1(i=0) 在最左 = +y */
                double px = sx - sin(th) * lat, py = sy + cos(th) * lat;
                double d = dist_to_track(px, py, NULL);
                double cov = (LINE_WIDTH / 2 + SPOT_R - d) / (2 * SPOT_R);
                if (cov < 0) cov = 0;
                if (cov > 1) cov = 1;
                double v = white[i] + (black[i] - white[i]) * cov + noise(25);
                if (v < 0) v = 0;
                if (v > 4095) v = 4095;
                raw[i] = (uint16_t)v;
            }
            line_result_t lr = {0};
            lr.pos = st.last_pos;
            line_normalize(&cal, raw, norm);
            line_compute(norm, &lr);
            ctrl_status_t s = ctrl_step(&st, &prm, &lr, CTRL_PERIOD_MS, &cmd_l, &cmd_r);
#ifdef LINECAR_PRO
            pulses[0] = (uint32_t)(int32_t)round(travel_l * PRO_PPR / 0.2042);
            pulses[1] = (uint32_t)(int32_t)round(travel_r * PRO_PPR / 0.2042);
            fb.yaw = th * 180.0 / M_PI;
            const char *fault = feedback_drive(st.run_ms, &st, &cmd_l, &cmd_r);
            if (fault) { printf("Pro: %s\n", fault); break; }
#endif
            if (s == CTRL_SEARCH && prev != CTRL_SEARCH) res.lost_events++;
            prev = s;
            if (s == CTRL_STOPPED) break;

            int seg; double e = dist_to_track(sx, sy, &seg);
            err_sq += e * e; nerr++;
            if (e > res.max_err && s == CTRL_TRACKING) res.max_err = e;
            if (rings) {
                if (stage == 0 && sy > 1.8 * radius && th > 2) stage++;
                if (stage == 1 && sy < -1.8 * radius && th < 4) stage++;
            }
            if (seg >= tn - 3) { res.finished = !rings || (stage == 2 && fabs(th) < 0.2 && !st.ring_side); break; }   /* 到终点 */
            if (csv) fprintf(csv, "%.4f,%.4f,%.4f,%.4f,%d,%d,%d,%d\n", t, x, y, th, (int)lr.pos, cmd_l, cmd_r, (int)s);
        }
        /* ---- 车辆运动学 ---- */
        double tl = duty_to_speed(ctrl_cmd_to_duty(cmd_l));
        double tr = duty_to_speed(ctrl_cmd_to_duty(cmd_r));
        vl += (tl - vl) * SIM_DT / MOTOR_TAU;
        vr += (tr - vr) * SIM_DT / MOTOR_TAU;
        double v = (vl + vr) / 2, w = (vr - vl) / WHEEL_TRACK;
        x += v * cos(th) * SIM_DT;
        y += v * sin(th) * SIM_DT;
        th += w * SIM_DT;
#ifdef LINECAR_PRO
        travel_l += vl * SIM_DT;
        travel_r += vr * SIM_DT;
#endif
        t += SIM_DT;
        ctrl_acc -= SIM_DT;
    }
    res.time = t;
    res.rms_err = nerr ? sqrt(err_sq / nerr) : 0;
    return res;
}

static void print_res(const char *tag, float kp, float kd, int spd, sim_result_t r)
{
    printf("%-6s kp=%.3f kd=%.4f speed=%d : %s  time=%.2fs  max_err=%.1fmm  rms=%.1fmm  lost=%d\n",
           tag, kp, kd, spd, r.finished ? "FINISHED" : "FAILED  ", r.time, r.max_err * 1000, r.rms_err * 1000, r.lost_events);
}

int main(int argc, char **argv)
{
    rings = argc >= 2 && !strcmp(argv[1], "rings");
    if (argc >= 3 && rings) radius = atof(argv[2]);
    ring_mode = rings || (argc >= 2 && !strcmp(argv[1], "mixed"));
    build_track();
    if (argc >= 5 && (!strcmp(argv[1], "run") || !strcmp(argv[1], "csv"))) {
        float kp = (float)atof(argv[2]), kd = (float)atof(argv[3]);
        int spd = atoi(argv[4]);
        FILE *f = NULL;
        if (!strcmp(argv[1], "csv")) {
            FILE *ft = fopen("sim_track.csv", "w");
            for (int i = 0; i < tn; i++) fprintf(ft, "%.4f,%.4f\n", tx[i], ty[i]);
            fclose(ft);
            f = fopen("sim_car.csv", "w");
            fprintf(f, "t,x,y,th,pos,cmd_l,cmd_r,status\n");
        }
        sim_result_t r = simulate(kp, kd, spd, f);
        if (f) fclose(f);
        print_res("run", kp, kd, spd, r);
        return r.finished ? 0 : 1;
    }
    if (argc >= 2 && !strcmp(argv[1], "grid")) {
        const int speeds[3] = {SPEED_SLOW, SPEED_MID, SPEED_FAST};
        float best_kp = 0, best_kd = 0; double best = 1e9;
        for (float kp = 0.08f; kp <= 0.601f; kp += 0.02f) {
            for (float kd = 0.0f; kd <= 0.0401f; kd += 0.002f) {
                double score = 0; int ok = 1;
                for (int k = 0; k < 3; k++) {
                    sim_result_t r = simulate(kp, kd, speeds[k], NULL);
                    if (!r.finished) { ok = 0; break; }
                    score += r.rms_err * 1000 + 0.3 * r.max_err * 1000 + 2.0 * r.lost_events + r.time;
                }
                if (ok && score < best) { best = score; best_kp = kp; best_kd = kd; }
            }
        }
        printf("best: kp=%.3f kd=%.4f score=%.2f\n", best_kp, best_kd, best);
        for (int k = 0; k < 3; k++) print_res("best", best_kp, best_kd, speeds[k], simulate(best_kp, best_kd, speeds[k], NULL));
        return 0;
    }
    /* 默认：用 config.h 的参数跑三个档位 */
    const int speeds[3] = {SPEED_SLOW, SPEED_MID, SPEED_FAST};
    int fails = 0;
    for (int k = 0; k < 3; k++) {
        FILE *trace = rings && argc >= 4 && k == 1 ? fopen(argv[3], "w") : NULL;
        sim_result_t r = simulate(PID_KP_DEFAULT, PID_KD_DEFAULT, speeds[k], trace);
        if (trace) fclose(trace);
        print_res("config", PID_KP_DEFAULT, PID_KD_DEFAULT, speeds[k], r);
        if (!r.finished || (ring_mode && r.lost_events)) fails++;
    }
    return fails;
}
