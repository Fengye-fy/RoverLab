"""RoverLab read-only hardware catalog. CLI imports are local and transactional."""
import argparse
import gzip
import hashlib
import json
import math
import re
import sqlite3
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parent
SPECS = {'camera': {'fov': (20,135)}, 'drive': {'rpm': (1,2000), 'tauMs': (10,2000)},
         'line': {'pitch': (3,100)}, 'range': {'maxM': (.1,50), 'cone': (1,120)}}
SPECS.update(rotor={'thrust':(.1,30),'spin':(-1,1)},fc={'tilt':(5,40),'yaw':(10,200)},power={'wh':(1,500)})
def validate_kit(k):
    if set(k)!={'shapes','pins','grams','file','platform','code'} or not 1<=len(k['shapes'])<=96:
        raise ValueError('kit')
    for shape in k['shapes']:
        if len(shape)!=8 or shape[0] not in ('box','x','y','z','wheel','blade') or not all(type(n) in (int,float) and abs(n)<=1000 for n in shape[1:7]) or min(shape[4:7])<=0 or not (type(shape[7])==int and 0<=shape[7]<=16777215):
            raise ValueError('geometry')
    if not 1<=len(k['pins'])<=40 or not all(isinstance(pin,list) and len(pin)==2 and all(isinstance(s,str) and 0<len(s)<161 for s in pin) for pin in k['pins']):
        raise ValueError('pins')
    if not re.fullmatch(r'[a-z0-9_-]{1,32}\.(py|c)',k['file']) or not 1<=k['grams']<=2000 or not 1<=len(k['code'])<=24000 or not 1<=len(k['platform'])<=160:
        raise ValueError('driver')
VERSION = r'(?:0|[1-9][0-9]{0,3})'
def validate_performance(r):
    if set(r)!={'id','name','kind','category','version','params','curves','credit','note','refs'} or r['category'] not in ('motor','dc','battery','cell','prop','quad','stack','camera','vtx'):
        raise ValueError('Invalid performance record')
    if not re.fullmatch('[a-z0-9-]{1,48}',r['id']) or not re.fullmatch(r'\.'.join([VERSION]*3),r['version']) or not 1<=len(r['name'])<=140:
        raise ValueError('Invalid performance id')
    if not isinstance(r['params'],dict) or not isinstance(r['curves'],list) or len(r['curves'])>128 or len(pack(r))>1572864:
        raise ValueError('Performance record too large')
    credit=r['credit']
    if credit['license']!='https://creativecommons.org/licenses/by/4.0/' or not all(credit[k] for k in ('author','source','changes','version','url')):
        raise ValueError('Missing source attribution')
    for c in r['curves']:
        if not 1<=len(c['rows'])<=4096 or not 2<=len(c['cols'])<=10 or not c['label']:raise ValueError('Invalid series')
        prev=-math.inf
        for row in c['rows']:
            if len(row)!=len(c['cols']) or any(x is not None and (type(x) not in (int,float) or not math.isfinite(x)) for x in row) or row[0]<=prev:
                raise ValueError('Invalid sample '+r['id'])
            prev=row[0]
def validate(row):
    if isinstance(row,dict) and row.get('kind')=='performance':return validate_performance(row)
    if not isinstance(row,dict) or set(row)-{'kit'} != {'id','version','name','kind','bus','note','params'}:
        raise ValueError('Unexpected fields')
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,47}',row['id']) or not re.fullmatch(r'\.'.join([VERSION]*3),row['version']):
        raise ValueError('Invalid id/version')
    for k,limit in [('name',72),('bus',48),('note',240)]:
        if not isinstance(row[k],str) or not row[k].strip() or len(row[k])>limit:
            raise ValueError(k)
    if 'kit' in row:validate_kit(row['kit'])
    if row['kind']=='rotor' and row['params']['spin'] not in (-1,1):raise ValueError('spin')
    spec=SPECS[row['kind']]
    if not isinstance(row['params'],dict) or set(row['params'])!=set(spec):
        raise ValueError('Missing or unknown parameter')
    for k,(lo,hi) in spec.items():
        x=row['params'][k]
        if type(x) not in (int,float) or not math.isfinite(x) or not lo<=x<=hi:
            raise ValueError(k)

def pack(x):
    return json.dumps(x,allow_nan=False,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()

def publish(db,source):
    rows=json.loads(gzip.decompress(Path(source).read_bytes())) if Path(source).suffix=='.gz' else json.loads(Path(source).read_text(encoding='utf-8-sig'))
    if not isinstance(rows,list) or not rows:
        raise ValueError('Expected nonempty array')
    with db:
        for row in rows:
            validate(row)
            digest=hashlib.sha256(pack(row)).hexdigest()
            keys=(row['id'],row['version'])
            old=db.execute('SELECT digest FROM parts WHERE id=? AND version=?',keys).fetchone()
            if old and old[0]!=digest:
                raise ValueError('Immutable version, increment version for '+row['id'])
            db.execute('INSERT OR IGNORE INTO parts VALUES(?,?,?,?)',(*keys,digest,pack(row)))
        if db.execute('SELECT count(*) FROM parts').fetchone()[0]>3000:
            raise ValueError('Maximum 3000 entries per catalog')

def files(db):
    index=[]; kits=[]; performance=[]
    blobs={}
    for ident,version,digest,body in db.execute('SELECT * FROM parts ORDER BY id, version'):
        r=json.loads(body)
        validate(r)
        if ident!=r['id'] or version!=r['version'] or hashlib.sha256(body).hexdigest()!=digest:
            raise ValueError('Catalog integrity error')
        item={**{k:r[k] for k in ('id','version','kind','name')},'sha256':digest}
        if r['kind']=='performance':
            performance.append(dict(item,category=r['category'],series=len(r['curves'])))
        else:(kits if 'kit' in r else index).append(item)
        blobs[f'items/{ident}/{version}.json']=body
    blobs['index.json']=pack(dict(schema=1,items=index,kits=kits,performance=performance))
    if len(blobs['index.json'])>512*1024:raise ValueError('Index exceeds v1 budget')
    return blobs

def serve(blobs,host,port):
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            key=self.path.partition('?')[0][1:]
            data=blobs.get(key)
            self.send_response(200 if data else 404)
            self.send_header('Access-Control-Allow-Origin','*')
            self.send_header('Content-Type','application/json; charset=utf-8')
            self.send_header('Cache-Control','no-cache' if key=='index.json' else 'max-age=86400')
            self.send_header('Content-Length',str(len(data or b'')))
            self.end_headers()
            if data:self.wfile.write(data)
        def do_OPTIONS(self):
            self.send_response(204)
            self.send_header('Access-Control-Allow-Origin','*')
            self.send_header('Access-Control-Allow-Methods','GET, OPTIONS')
            self.end_headers()
    server=ThreadingHTTPServer((host,port),Handler)
    print('Catalog at http://%s:%d/index.json'%server.server_address,flush=True)
    server.serve_forever()

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('action',choices=['publish','export','serve'])
    p.add_argument('--db',type=Path,default=ROOT/'parts.sqlite3')
    p.add_argument('--source',type=Path,default=ROOT/'parts.json')
    p.add_argument('--out',type=Path,default=ROOT/'public')
    p.add_argument('--host',default='127.0.0.1')
    p.add_argument('--port',type=int,default=8765)
    args=p.parse_args()
    db=sqlite3.connect(args.db)
    db.execute('CREATE TABLE IF NOT EXISTS parts (id TEXT, version TEXT, digest TEXT, body BLOB, PRIMARY KEY(id,version))')
    if args.action=='publish' or not db.execute('SELECT 1 FROM parts LIMIT 1').fetchone():
        publish(db,args.source)
        if args.source==ROOT/"parts.json":
            for extra in ['kits.json','performance.json.gz']:
                if (ROOT/extra).is_file():publish(db,ROOT/extra)
    blobs=files(db)
    db.close()
    print(len(blobs)-1,'hardware packages')
    if args.action=='export':
        for key,data in blobs.items():
            dest=args.out/key
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(data)
    if args.action=='serve':serve(blobs,args.host,args.port)

