"""Build the CC BY performance feed from pinned, verified public datasets."""
import collections, gzip, hashlib, json, math, re, sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent
SRC=ROOT.parent.parent/'output'/'hardware-data'
REV='93d210436d6666dfdb0075ae907c313b0e8e2d16'
LICENSE='https://creativecommons.org/licenses/by/4.0/'
BOOKS={'2rkpsss6fd':('d5996ce4-77b2-4246-aa60-b4ccf26e5770','85203c4b3ad6fbdd05221e1be7fd41ce733376c0f316d7fd5542b604a6854605'),
 'dbxg33r2fs':('af2528ef-8069-4f4c-8382-47c6c8ff8563','589f37501369c26dd89ab8d376ce37dee98042f86101faf1b47b87aae14083a4')}
FPV={'motors':'6405a6d073763c30beec5e08729062d3654686ca','props':'0f06f8accc2582c0fb58e97a217651e5d585410d','stacks':'b63edc254cf3ca3caed58cfc15ce95111642db84','batteries':'22e8e3830dcae8cd939dc83bce75e19b12262e33','quads':'ec4c5cb47f541e74bd46e5e1f0aa11ecec884121','vtx':'d28b1f385e0bf32422c653f6f19fa3e054291f3c','cameras':'c734d1c5c3285e7fe7c885b9a2500d145074c240'}
def read(name):
    xlsx=name in BOOKS
    path=SRC/(name+('.xlsx' if xlsx else '.json'))
    if not path.exists():
        import requests
        SRC.mkdir(exist_ok=True,parents=True)
        url=('https://data.mendeley.com/public-files/datasets/'+name+'/files/'+BOOKS[name][0]+'/file_downloaded' if xlsx else 'https://raw.githubusercontent.com/fpvdb/fpv-db-data/'+REV+'/'+name+'.json')
        res=requests.get(url,timeout=120);res.raise_for_status()
        body=res.content
    else:body=path.read_bytes()
    if xlsx:ok=hashlib.sha256(body).hexdigest()==BOOKS[name][1]
    else:ok=hashlib.sha1(b'blob '+str(len(body)).encode()+bytes(1)+body).hexdigest()==FPV[name]
    if not ok:raise ValueError('Snapshot changed: '+name)
    if not path.exists():path.write_bytes(body)
    if not xlsx:return json.loads(body)
    import openpyxl
    return openpyxl.load_workbook(path,read_only=True,data_only=True)
def dc_traces():
    book=read('2rkpsss6fd')
    for sh in book.worksheets[1:]:
        batches={}
        prev=()
        for row in sh.iter_rows(values_only=True):
            for j in range(0,len(row)-11,13):
                t=row[j]
                if t=='time':
                    assert row[j+2]=='Velocity' and row[j+4]=='Current' and row[j+9]=='MotorVoltage' and row[j+11]=='PWM'
                    label=sh.title
                    if sh.title.startswith('Step'):
                        label+=' · '+str(prev[j+1])+'%'
                        if prev[j+3]!=None:label+=' · 负载 '+str(prev[j+3])
                    batches.setdefault(j,[]).append(dict(label=label,rows=[]))
                elif type(t) in (int,float):
                    trial=batches[j][-1]
                    point=[t,row[j+2],row[j+4],row[j+9],row[j+11],row[j+10],row[j+1]]
                    if trial['rows'] and t<=trial['rows'][-1][0]:
                        if point==trial['rows'][-1]:continue
                        print('timestamp reset',sh.title,j,t,trial['rows'][-1][0])
                        trial=dict(label=trial['label'],rows=[])
                        batches[j].append(trial)
                    trial['rows'].append(point)
            prev=row
        for j,curves in batches.items():
            for i,c in enumerate(curves):c['label']+=' · #'+str(i+1)
            yield sh.title,j,curves
    book.close()
def extract():
    dst=SRC/'dc-trials.json'
    trials=list(dc_traces())
    dst.write_text(json.dumps(trials,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    print('groups',len(trials),'trials',sum(len(c) for _,_,c in trials),'rows',sum(len(t['rows']) for _,_,cs in trials for t in cs))
if __name__=='__main__' and '--extract' in sys.argv:extract()
def make(id,name,category,params,credit,curves,refs,note):
    return dict(id=id,name=name,kind='performance',category=category,version='3.0.0',params=params,credit=credit,curves=curves,refs=refs,note=note)
def thrust_tables(table):
    groups=collections.defaultdict(list)
    for item in table:
        item=dict(item)
        if isinstance(item['throttle'],str):
            assert re.fullmatch('[0-9]+%',item['throttle'])
            item['throttle']=int(item['throttle'][:-1])
        groups[item['kv'],item['prop'],item['cells']].append(item)
    for (kv,prop,cells),points in groups.items():
        partial=any(p['throttle'] is None for p in points)
        buckets=collections.defaultdict(list)
        seen=set()
        for p in points:
            if p['throttle']!=None and p['throttle'] in seen:partial=True
            seen.add(p['throttle'])
        # Distinct voltages with repeated throttle steps are not one sweep.
        for p in points:
            key=p['voltage_v'] if partial and not cells else None
            buckets[key].append(p)
        for sub in buckets.values():
            volt=[v['voltage_v'] for v in sub if v['voltage_v']!=None]
            levels=[r['throttle'] for r in sub]
            sweep=None not in levels and len(set(levels))==len(levels) and len(levels)>1
            if volt and max(volt)>min(volt)*1.25:sweep=False
            if sweep:sub=sorted(sub,key=lambda t:t['throttle'])
            cols=['throttle_pct','thrust_gf','current_a','rpm','voltage_v','efficiency_gw']
            if not sweep:cols=['sample','thrust_gf','current_a','rpm','voltage_v','efficiency_gw','throttle_pct']
            rows=[]
            for j,r in enumerate(sub):
                rest=[r[k] for k in ('thrust_g','current_a','rpm','voltage_v','efficiency_gw')]
                rows.append([r['throttle'],*rest] if sweep else [j+1,*rest,r['throttle']])
            vrange='' if not volt else ' · '+(str(min(volt)) if min(volt)==max(volt) else f'{min(volt)}–{max(volt)}')+' V'
            label=f'{kv} KV · {prop} · {cells or "串数未知"}{vrange}'
            yield dict(label=label+('' if sweep else ' · 采样点'),cols=cols,rows=rows,kv=kv,prop=prop,cells=cells)
def fpv():
    for file in FPV:
        data=read(file)
        assert data['license'].startswith('CC BY 4.0') and data['generated']=='2026-12-17'
        for item in data['items']:
            typ=item['type']
            specs=item['specs'].copy()
            curves=list(thrust_tables(specs.pop('thrust_table',[])))
            credit=dict(author='FPV-DB',url='https://fpv-db.com/',license=LICENSE,version=data['generated'],
                source='https://github.com/fpvdb/fpv-db-data/blob/'+REV+'/'+file+'.json',key=item['slug'],
                changes='按型号拆包，归一化百分数，按 KV、桨型与供电工况分组。原表缺失值留空。')
            slug=re.sub('[^a-z0-9-]','-',item['slug'].lower()).strip('-')
            ident='fpv-'+typ+'-'+slug
            if len(ident)>48:ident=ident[:37].rstrip('-')+'-'+hashlib.sha256(ident.encode()).hexdigest()[:10]
            yield make(ident,item['brand']+' '+item['model'],typ,specs,credit,curves,item['sources'],item.get('note') or '')
def cell():
    book=read('dbxg33r2fs')
    by_temp=collections.defaultdict(list)
    for t,soc,v,r,v2,r2 in book['SOC and IR results'].iter_rows(min_row=3,values_only=True):
        by_temp[t].append([soc,v,r,v2,r2])
    assert len(by_temp)==8 and all([r[0] for r in rs]==list(range(0,101,10)) for rs in by_temp.values())
    curves=[dict(label=f'{t} °C · 振动前后',cols=['soc_pct','ocv_v','ir_mohm','after_v','after_mohm'],rows=rows) for t,rows in by_temp.items()]
    credit=dict(author='Ran Li, Oscar Vargas, Feiyang He',url='https://doi.org/10.17632/dbxg33r2fs.1',license=LICENSE,version='1',source='https://data.mendeley.com/datasets/dbxg33r2fs/1',changes='选取 SOC and IR results 工作表，按温度分组，保留振动前后数据。')
    yield make('cell-samsung-18650-20r','Samsung NCR 18650 20R','cell',{'temperature_c':list(by_temp),'samples':88},credit,curves,[],'仅对应受测电芯。内阻单位为毫欧，不能套用到其他型号或整组电池。')
    book.close()
def dc():
    credit=dict(author='Wallace dos Reis',url='https://doi.org/10.17632/2rkpsss6fd.2',license=LICENSE,version='2',source='https://data.mendeley.com/datasets/2rkpsss6fd/2',changes='按试验提取时间、转速、电流、电压、PWM、状态和编码器计数，去连续重复点和一行缺电压电流的重复时间戳残行，时间从微秒换算为毫秒。')
    for sheet,idx,trials in json.loads((SRC/'dc-trials.json').read_text('utf8')):
        # A stray partial summary shares the final timestamp in the 3% Motor A block.
        if sheet=='StepNoLoad-MotorA' and idx==0:
            assert trials[1]['rows']==[[2502476,2.390972,None,None,None,None,111504]]
            del trials[1]
            for i,t in enumerate(trials):t['label']=t['label'].split(' · #')[0]+' · #'+str(i+1)
        slug=sheet.lower().replace('.','-')+'-'+str(idx//13+1)
        for trial in trials:
            trial['cols']=['time_ms','rpm','current_a','voltage_v','pwm','status','encoder']
            for row in trial['rows']:row[0]/=1000
        label=trials[0]['label'].split(' · #')[0]
        yield make('dc-'+slug,'直流蜗轮减速电机 · '+label,'dc',{'sheet':sheet,'trials':len(trials),'samples':sum(len(t['rows']) for t in trials),'rate_hz':100},credit,trials,[],'同型号样机 A/B 的动态响应。负载为试验编号，状态 0 制动、1 顺时针、2 逆时针。仅供对照，不能视作 TT 电机曲线。')
def build():
    rows=[*fpv(),*cell(),*dc()]
    assert len({p['id'] for p in rows})==len(rows)
    print('entries',len(rows),'largest',max(len(json.dumps(p)) for p in rows))
    for category in sorted({p['category'] for p in rows}):
        group=[p for p in rows if p['category']==category]
        cs=[c for p in group for c in p['curves']]
        print(category,len(group),sum(bool(p['curves']) for p in group),len(cs),sum(len(c['rows']) for c in cs))
    raw=json.dumps(rows,allow_nan=False,ensure_ascii=False,separators=(',',':')).encode()
    (ROOT/'performance.json.gz').write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
if __name__=='__main__' and '--build' in sys.argv:build()
