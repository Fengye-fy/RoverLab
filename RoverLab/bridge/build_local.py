"""Build only the local controller explicitly selected at launch."""
import argparse, asyncio, hashlib, json, os, re, secrets, subprocess, tempfile, webbrowser
from pathlib import Path
from types import SimpleNamespace
from bridge import HERE, run, serve

def build(entry, folder):
    suffix = entry.suffix.lower()
    source = entry.read_bytes()
    info = dict(name=entry.name, digest=hashlib.sha256(source).hexdigest(),
                roles=re.findall(r'@require\s+([\w ]+)', source.decode('utf-8')))
    args = SimpleNamespace(native=None, python=None)
    if suffix == '.py':
        try:
            compile(source, entry.name, 'exec')
        except SyntaxError as e:
            raise ValueError(f'{entry.name}:{e.lineno}:{e.offset} · {e.msg}') from e
        args.python = entry
    elif suffix in ('.c','.cc','.cpp','.cxx'):
        cpp = suffix != '.c'
        args.native = folder / ('control.exe' if os.name == 'nt' else 'control')
        compiler, std = ('g++','c++17') if cpp else ('gcc','c11')
        cmd = [compiler, '-std='+std, '-O2', '-I', str(HERE), str(entry), '-o', str(args.native), '-lm']
        result = subprocess.run(cmd, cwd=entry.parent, capture_output=True, timeout=45)
        if result.returncode:
            raise ValueError(result.stderr.decode('utf8','replace')[:3000])
    else:
        raise ValueError('请选择 C、C++ 或 Python 控制器入口')
    return args, info

async def host(entry, token, launch):
    lock = asyncio.Lock()
    worker = None
    async def stop():
        nonlocal worker
        if worker:
            worker.cancel()
            await asyncio.gather(worker, return_exceptions=True)
            worker = None

    async def handle(ws):
        nonlocal worker
        if not secrets.compare_digest(ws.request.path, '/'+token) or lock.locked():
            return await ws.close(1008)
        async with lock:
            if await ws.recv() != 'build':
                return
            await stop()
            try:
                args, info = await asyncio.to_thread(build, entry, folder)
                ready = asyncio.Event()
                worker = asyncio.create_task(run(args, ready))
                waiter = asyncio.create_task(ready.wait())
                await asyncio.wait([worker,waiter], return_when=asyncio.FIRST_COMPLETED)
                waiter.cancel()
                if worker.done():
                    await worker
                    raise RuntimeError('控制器未就绪')
                await ws.send(json.dumps(info))
            except Exception as e:
                await stop()
                await ws.send(json.dumps({'error': str(e) or '启动超时，请检查控制器入口'}))

    with tempfile.TemporaryDirectory(prefix='roverlab-') as directory:
        folder = Path(directory)
        async with serve(handle,'127.0.0.1',8767,origins=['null'],max_size=64,open_timeout=5):
            print('本机工程已选定',entry,flush=True)
            if launch:
                webbrowser.open((HERE.parents[1]/'RoverLab.html').as_uri()+'#build='+token)
            try:
                await asyncio.Future()
            finally:
                await stop()

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('file',nargs='?')
    path=parser.parse_args().file
    if not path:
        from tkinter.filedialog import askopenfilename
        path=askopenfilename(title='选择可信的本机控制器，编译时将执行此文件',filetypes=[('控制器','*.py *.cpp *.cc *.c *.cxx')])
    if path:
        try:
            asyncio.run(host(Path(path).resolve(strict=True),secrets.token_hex(24),True))
        except KeyboardInterrupt:
            pass
