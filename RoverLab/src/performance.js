// Unit convention in curves follows the column keys. Blank samples stay null.
export const categories={motor:'无刷电机',dc:'直流电机试验',cell:'电芯测试',battery:'电池组',prop:'螺旋桨',stack:'飞控与电调',camera:'摄像头',vtx:'图传',quad:'整机参考'}
const captions={throttle_pct:'油门 %',thrust_gf:'推力 gf',voltage_v:'电压 V',current_a:'电流 A',rpm:'转速 rpm',efficiency_gw:'力效 gf/W',soc_pct:'电量 %',ocv_v:'开路电压 V',ir_mohm:'内阻 mΩ',after_v:'振动后电压 V',after_mohm:'振动后内阻 mΩ',time_ms:'时间 ms',pwm:'PWM 计数',encoder:'编码器计数',status:'方向状态',sample:'采样序号',
weight_g:'质量 g',energy_wh:'能量 Wh',capacity_mah:'容量 mAh',cells:'串数',chemistry:'化学体系',c_rating:'放电倍率',connector:'插头',price_usd:'参考价 USD',price_per_wh_usd:'单价 USD/Wh',dimensions_mm:'尺寸 mm',kv_options:'KV 选项',max_cells:'供电范围',stator:'定子',configuration:'极槽配置',shaft:'轴径',mount_mm:'孔距 mm',max_thrust_g:'最大推力 gf',thrust_conditions:'测试说明',resistance_mohm:'电阻 mΩ',recommended_props:'推荐桨',temperature_c:'温度 °C',samples:'采样数',rate_hz:'采样率 Hz',trials:'试验数',sheet:'数据表',mount:'安装',diameter_in:'直径 in',pitch_in:'螺距 in',blades:'叶片',material:'材质',input_voltage:'输入电压',gyro:'陀螺仪',mcu:'微控制器',esc_current_a:'电调电流 A',sensor:'传感器',fov_deg:'视场角 °',resolution:'分辨率',wheelbase_mm:'轴距 mm'}
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x)
const str=x=>typeof x==='string'&&x.length>0&&x.length<10000
const positive=x=>Number.isFinite(x)&&x>0
const url=x=>str(x)&&/^https:\/\//.test(x)
function validCurve(c){
 return plain(c)&&str(c.label)&&Array.isArray(c.cols)&&c.cols.length>=2&&c.cols.length<=10&&c.cols.every(k=>typeof k==='string'&&/^[a-z_]+$/.test(k)&&Object.hasOwn(captions,k))&&Array.isArray(c.rows)&&c.rows.length>0&&c.rows.length<=4096&&c.rows.every((r,i)=>Array.isArray(r)&&r.length===c.cols.length&&Number.isFinite(r[0])&&(!i||r[0]>c.rows[i-1][0])&&r.every(v=>v===null||Number.isFinite(v)))
}
export function checkData(p,summary){
 if(!Object.hasOwn(categories,p.category))throw Error('未知性能分类')
 if(summary){
   if(!/^[a-f0-9]{64}$/.test(p.sha256)||!Number.isInteger(p.series)||p.series<0||p.series>128)throw Error('性能目录条目无效')
 }else if(!plain(p.params)||!Array.isArray(p.curves)||p.curves.length>128||!p.curves.every(validCurve)||!str(p.credit?.author)||!url(p.credit.url)||!url(p.credit.source)||!str(p.credit.changes)||p.credit.license!=='https://creativecommons.org/licenses/by/4.0/'||!Array.isArray(p.refs)||!p.refs.every(url)||typeof p.note!=='string')throw Error('性能数据或来源无效')
 return p
}
// Only complete monotone sweeps with recorded supply and current can supply an inverse lookup.
export function usable(c){
 return validCurve(c)&&c.cols.join(',')==='throttle_pct,thrust_gf,current_a,rpm,voltage_v,efficiency_gw'&&c.rows.length>=3&&c.rows.every(([x,t,a,,v],i)=>x>=0&&x<=100&&positive(t)&&t<15000&&positive(v)&&v<=100&&positive(a)&&a<=500&&(!i||t>c.rows[i-1][1]))
}
export function checkBench(v){
 if(v.bench===undefined)return
 if(!plain(v.bench)||!(v.stock===4||v.platform==='x4'))throw Error('性能映射与平台不匹配')
 for(const [k,b] of Object.entries(v.bench)){
  if(!plain(b)||!str(b.name)||!url(b.credit?.url)||!(k==='motor'?usable(b.curve):k==='battery'&&positive(b.wh)&&b.wh<2000&&positive(b.grams)&&b.grams<10000))throw Error('动力标定配置无效')
 }
}
export function atThrust(curve,gf){
 const rows=curve.rows
 if(gf<rows[0][1]||gf>rows.at(-1)[1])return null
 const i=Math.max(1,rows.findIndex(r=>r[1]>=gf)),a=rows[i-1],b=rows[i]
 const u=(gf-a[1])/(b[1]-a[1]),mix=j=>a[j]+u*(b[j]-a[j])
 return {watts:mix(2)*mix(4),pct:mix(0)}
}
const css=name=>getComputedStyle(document.documentElement).getPropertyValue('--'+name).trim()
const tag=(k,t,cls)=>{const n=document.createElement(k);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n}
function link(name,href){
 const a=tag('a',name);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a
}
function plot(host,c,save,p){
 host.replaceChildren()
 const axis=tag('select'),canvas=tag('canvas'),readout=tag('output'),slider=tag('input'),download=tag('button','当前工况 CSV ↓')
 axis.id='benchMetric';axis.setAttribute('aria-label','曲线指标')
 canvas.width=800;canvas.height=360;canvas.id='curvePlot'
 slider.type='range';slider.min=0;slider.max=c.rows.length-1;slider.step=1;slider.value=Math.floor(c.rows.length/2)
 slider.setAttribute('aria-label','选择采样点')
 for(let i=1;i<c.cols.length;i++)if(c.rows.some(r=>r[i]!=null))axis.add(new Option(captions[c.cols[i]],i))
 const bar=tag('div',null,'row')
 bar.append(axis,download)
 host.append(bar,canvas,slider,readout)
 const rows=c.rows,x0=rows[0][0],x1=rows.at(-1)[0],ctx=canvas.getContext('2d')
 const num=x=>String(+x.toPrecision(5))
 function draw(){
  const col=+axis.value,k=+slider.value,r=rows[k]
  const ys=rows.map(r=>r[col]).filter(Number.isFinite)
  const lo=Math.min(...ys),hi=Math.max(...ys)
  const X=x=>x1===x0?420:112+650*(x-x0)/(x1-x0)
  const Y=y=>hi===lo?158:288-250*(y-lo)/(hi-lo)
  ctx.fillStyle=css('surface-1');ctx.fillRect(0,0,800,360);ctx.font='21px Consolas, sans-serif'
  ctx.textAlign='right'
  for(let i=0;i<=4;i++){
   const y=38+250*i/4
   ctx.fillStyle=css('hair-2');ctx.fillRect(106,y,666,2);ctx.fillStyle=css('text-2')
   if(hi!==lo||i===2)ctx.fillText(num(hi-(hi-lo)*i/4),96,y+6)
  }
  ctx.fillText(num(x1),775,329);ctx.textAlign='left';ctx.fillText(num(x0),106,329)
  ctx.textAlign='center';ctx.fillText(captions[c.cols[0]],430,333)
  ctx.strokeStyle=css('jade-line');ctx.fillStyle=css('jade-line');ctx.lineWidth=3;ctx.beginPath()
  let pen=false
  for(const row of rows){
   if(row[col]==null){pen=false;continue}
   const x=X(row[0]),y=Y(row[col])
   if(pen)ctx.lineTo(x,y);else ctx.moveTo(x,y)
   pen=true
   if(rows.length<=50)ctx.fillRect(x-4,y-4,8,8)
  }
  ctx.stroke();ctx.fillStyle=css('warn');ctx.fillRect(X(r[0])-1,20,2,273)
  if(r[col]!=null){ctx.beginPath();ctx.arc(X(r[0]),Y(r[col]),8,0,Math.PI*2);ctx.fill()}
  readout.textContent=r.map((n,i)=>captions[c.cols[i]]+' '+(n==null?'—':num(n))).join('　')
 }
 axis.onchange=slider.oninput=draw
 canvas.onpointermove=e=>{
   const b=canvas.getBoundingClientRect(),x=x0+((e.clientX-b.left)*800/b.width-112)/650*(x1-x0)
   slider.value=rows.reduce((best,r,i)=>Math.abs(r[0]-x)<Math.abs(rows[best][0]-x)?i:best,0);draw()
 }
 download.onclick=()=>{
   const a=p.credit,fields=['condition','source_author','url','license','source_version','changes','source']
   const text=x=>'"'+String(x).replace(/^([=+@-])/,"'$1").replaceAll('"','""')+'"'
   const attribution=[c.label,a.author,a.url,a.license,a.version,a.changes,a.source].map(text)
   const lines=[[...c.cols,...fields].join(','),...rows.map((r,i)=>[...r,...(i?fields.map(()=>''):attribution)].join(','))]
   save(p.id+'-'+(p.curves.indexOf(c)+1)+'.csv','\ufeff'+lines.join('\n'))
 }
 draw()
}
export function performancePanel(area,p,v,save,apply){
 const source=tag('div',undefined,'credit'),a=p.credit
 source.append(link(a.author,a.url),' · ',link('CC BY 4.0',a.license),' · ',link('原始资料',a.source),' · '+a.version)
 area.append(source)
 const canFly=v.stock===4||v.platform==='x4'
 const common={id:p.id,name:p.name,version:p.version,credit:a}
 if(p.curves.length){
   const menu=tag('select'),host=tag('div',undefined,'chartbox'),action=tag('div')
   menu.id='benchSeries';menu.setAttribute('aria-label','工况')
   p.curves.forEach((c,i)=>menu.add(new Option(c.label,i)))
   area.append(menu,host,action)
   menu.onchange=()=>{
    const c=p.curves[+menu.value]
    plot(host,c,save,p);action.replaceChildren()
    if(p.category==='motor'){
     if(c.cols[0]==='sample')action.append(tag('p','原表油门不全、重复或只有单点。按采样顺序展示，不作为油门曲线。'))
     else if(usable(c)&&canFly&&['m1','m2','m3','m4'].every(k=>v.install?.[k])){
       const btn=tag('button','应用到四个旋翼并复位','wide primary')
       btn.id='applyBench'
       btn.onclick=()=>apply('motor',{...common,curve:c})
       action.append(btn)
     }else action.append(tag('p',usable(c)?'装配 X4 四旋翼后可应用该工况。':'仅供查阅。仿真需至少三个完整的递增推力点。'))
    }
   }
   menu.onchange()
 }else area.append(tag('p','来源仅提供规格，未附测试曲线。'))
 if(p.category==='battery'&&canFly&&v.install?.power&&positive(p.params.energy_wh)&&positive(p.params.weight_g)&&p.params.energy_wh<2000&&p.params.weight_g<10000){
   const b=tag('button','应用电池能量和质量并复位','wide primary');b.id='applyBench'
   b.onclick=()=>apply('battery',{...common,wh:p.params.energy_wh,grams:p.params.weight_g,cells:p.params.cells})
   area.append(b)
 }
 if(p.note&&['cell','dc'].includes(p.category))area.append(tag('p',p.note.slice(0,240)))
 for(const [k,val] of Object.entries(p.params)){
  const row=tag('div',undefined,'specrow')
  row.append(tag('span',captions[k]||k),tag('b',val==null?'—':typeof val==='object'?JSON.stringify(val):String(val)))
  area.append(row)
 }
 const btn=tag('button','导出完整性能包 JSON ↓','wide')
 btn.onclick=()=>save(p.id+'.json',p)
 const d=tag('details');d.append(tag('summary','数据处理与原始出处'),tag('p',a.changes))
 if(p.note)d.append(tag('p',p.note))
 for(const url of p.refs)d.append(link(url,url),tag('br'))
 area.append(d,btn)
}
