int *run(int track,double rad,int mode,double kp,double ki,double kd,int speed,
         double tape,double start,double right,double noise_level){
    static int data[6];
    count=0; reason=NULL; rng=12345;
    rings=track; radius=rad; ring_mode=mode;
    integral=ki; width=tape/1000; offset=start/1000; gain=right/100; amplitude=noise_level;
    build_track(); index_track();
    sim_result_t result=simulate(kp,kd,speed,NULL);
    data[0]=tn; data[1]=(int)tx; data[2]=(int)ty;
    data[3]=count; data[4]=(int)frames;
    data[5]=(int)(reason?reason:result.finished?"PASS":result.time>=40?"TIME":"MISSED");
    return data;
}
