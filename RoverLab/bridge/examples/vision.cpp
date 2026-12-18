// Simple simulated camera + seven-channel line following. Requires no OpenCV.
#include "../roverlab.h"
#include <algorithm>

static void control(const RLFrame *s, const unsigned char *rgb, RLCommand *cmd) {
    static double stopUntil, nextStop;
    static bool slow;
    if (s->new_run) { stopUntil=nextStop=0; slow=false; }
    if (s->quad || s->done || !std::isfinite(s->line[0])) return;
    if (rgb) {
        int red=0, yellow=0, green=0;
        for (int i=0; i<RL_RGB; i+=3) {
            auto r=rgb[i], g=rgb[i+1], b=rgb[i+2];
            red+=r>220 && g<75 && b<100;
            yellow+=r>220 && g>165 && g<240 && b<65;
            green+=g>215 && r<65 && b>75 && b<165;
        }
        if (red>=150 && s->time>=nextStop) {
            stopUntil=s->time+2;
            nextStop=s->time+5;
        }
        if (yellow>=150) slow=true;
        if (green>=150) slow=false;
    }
    if (s->time<stopUntil || (std::isfinite(s->range_m) && s->range_m<0.32)) return;
    double sum=0, offset=0;
    for (int i=0;i<7;i++) {
        sum+=s->line[i];
        offset+=s->line[i]*(3-i);
    }
    if (sum>0.2) {
        cmd->forward=slow?0.18:0.32;
        cmd->yaw=std::clamp(0.52*offset/sum,-1.5,1.5);
    }
}
int main() { return rl_run(control); }

