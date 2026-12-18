/* Simulation only. LC4-like differential drive: normalized line -> 12-bit ADC
 * equivalents, proportional steering, per-wheel PI speed feedback -> signed PWM.
 * Inputs are simulated wheel speeds, not raw quadrature encoder edges. */
#include "../roverlab.h"

static double clamp(double v, double limit) {
    return fmax(-limit, fmin(limit, v));
}

static void control(const RLFrame *s, const unsigned char *rgb, RLCommand *cmd) {
    static double integrator[2], last;
    (void)rgb;
    if (s->new_run) {
        integrator[0]=integrator[1]=0;
        last=s->time;
    }
    if (s->quad || s->done) return;
    cmd->use_pwm=1;
    double dt=clamp(s->time-last, 0.10);
    last=s->time;
    int sum=0, offset=0;
    for (int i=0; i<7; ++i) {
        if (!isfinite(s->line[i])) return;
        int adc=(int)lround(4095.0 * fmin(1.0, fmax(0, s->line[i])));
        sum+=adc;
        offset+=adc*(i-3);
    }
    if (sum<700 || (isfinite(s->range_m) && s->range_m<0.32)) {
        integrator[0]=integrator[1]=0;
        return;
    }
    double turn=clamp(0.055*offset/sum, 0.15); /* positive is right */
    for (int i=0; i<2; ++i) {
        double target=0.29+(i==0 ? turn : -turn);
        double error=isfinite(s->wheel_mps[i]) ? target-s->wheel_mps[i] : 0.;
        integrator[i]=clamp(integrator[i]+dt*error, 0.20);
        cmd->pwm[i]=clamp(target/0.68 + 0.40*error + 1.1*integrator[i], 1.);
    }
}

int main(void) { return rl_run(control); }

