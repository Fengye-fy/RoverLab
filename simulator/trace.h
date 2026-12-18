// Bounding boxes reject distant groups without changing nearest-segment order.
#define BLOCK 32
typedef struct {double l,r,b,t;} Box;
static Box boxes[MAXPTS/BLOCK+1];
static void index_track(void){
    for(int i=0;i<tn;i+=BLOCK){
        Box q={tx[i],tx[i],ty[i],ty[i]};
        for(int j=i+1;j<=i+BLOCK && j<tn;j++){
            q.l=fmin(q.l,tx[j]); q.r=fmax(q.r,tx[j]);
            q.b=fmin(q.b,ty[j]); q.t=fmax(q.t,ty[j]);
        }
        boxes[i/BLOCK]=q;
    }
}
static int skip(int i,double x,double y,double best){
    Box q=boxes[i];
    double dx=x<q.l?q.l-x:x>q.r?x-q.r:0;
    double dy=y<q.b?q.b-y:y>q.t?y-q.t:0;
    return dx*dx+dy*dy>best+1e-14;
}
static double integral, amplitude, width, offset, gain;
static const char *reason;
static float frames[20002][21];
static int count;
static void record(double t,double x,double y,double th,double vl,double vr,int l,int r,
                   int s,double e,double peak,double squared,long n,int lost,uint16_t *norm,int side){
    float *a=frames[count++];
    a[0]=t; a[1]=x; a[2]=y; a[3]=th; a[4]=vl; a[5]=vr; a[6]=l; a[7]=r;
    a[8]=s; a[9]=1000*e; a[10]=1000*peak; a[11]=1000*sqrt(squared/n); a[12]=lost;
    a[13]=side;
    for(int i=0;i<7;i++) a[14+i]=norm[i];
}
