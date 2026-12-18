/* RoverLab simulation ABI v1: C11 / C++17. Linux and Windows x86-64.
 * Include in one translation unit. stdout is reserved for the bridge.
 * SI units, world XYZ or body forward/left/up. Missing readings use NAN.
 */
#ifndef ROVERLAB_H
#define ROVERLAB_H
#include <stdio.h>
#include <math.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif

enum { RL_RED=1, RL_YELLOW=2, RL_GREEN=3, RL_W=192, RL_H=112, RL_RGB=RL_W*RL_H*3 };
typedef struct {
    double time, seq, new_run, quad, done;
    double position[3], orientation[4]; /* world XYZ, quaternion XYZW */
    double linear[3], angular[3];       /* body velocity, body rates */
    double line[7], range_m, range_max_m, wheel_mps[2], energy_wh;
    double target[3], vision, image_bytes;
} RLFrame;
typedef struct {
    double forward, left, up, yaw;
    int land, use_pwm;
    double pwm[2];
} RLCommand;

typedef void (*RLControl)(const RLFrame *, const unsigned char *, RLCommand *);

static int rl_run(RLControl control) {
    RLFrame frame;
    static unsigned char rgb[RL_RGB];
    if (sizeof(double)!=8 || sizeof(frame)!=35*8) return 2;
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    puts("READY");
    fflush(stdout);
    while (fread(&frame, sizeof(frame), 1, stdin)==1) {
        if (frame.image_bytes!=0 && (frame.image_bytes!=RL_RGB ||
                                     fread(rgb, 1, RL_RGB, stdin)!=RL_RGB)) return 3;
        RLCommand cmd;
        cmd.forward=cmd.left=cmd.up=cmd.yaw=cmd.pwm[0]=cmd.pwm[1]=0;
        cmd.land=cmd.use_pwm=0;
        control(&frame, frame.image_bytes ? rgb : NULL, &cmd);
        if (cmd.use_pwm && !frame.quad)
            printf("{\"pwm\":[%.8g,%.8g]}\n", cmd.pwm[0], cmd.pwm[1]);
        else
            printf("{\"forward\":%.8g,\"left\":%.8g,\"up\":%.8g,\"yaw\":%.8g,\"land\":%s}\n",
                   cmd.forward, cmd.left, cmd.up, cmd.yaw, cmd.land ? "true":"false");
        fflush(stdout);
    }
    return ferror(stdin) ? 1 : 0;
}
#endif

