"""RoverLab localhost bridge. Controllers are selected on the command line only."""
import argparse
import asyncio
import base64
import json
import math
import os
from pathlib import Path
import struct
import sys

try:
    from websockets.asyncio.server import serve
except ImportError:
    raise SystemExit('请先安装依赖：python -m pip install -r requirements.txt')

HERE = Path(__file__).resolve().parent
AXES = ('forward', 'left', 'up', 'yaw')


def validate(state):
    def number(n):
        return type(n) in (int, float) and math.isfinite(n) and abs(n) <= 1e12

    if not isinstance(state, dict) or state.get('type') != 'state' or state.get('version') != 1:
        raise ValueError('需要 RoverLab v1 状态帧')
    if (state.get('platform') not in ('car', 'quad') or type(state.get('done')) is not bool
            or not isinstance(state.get('run'), str) or not 1 <= len(state['run']) <= 128
            or type(state.get('seq')) is not int or not 0 <= state['seq'] < 2**53
            or not number(state.get('time')) or not 0 <= state['time'] < 2**31):
        raise ValueError('无效运行编号、平台或时间戳')
    for key, length in [('position', 3), ('orientation', 4), ('linear', 3), ('angular', 3),
                        ('line', 7), ('wheels', 2), ('target', 3),
                        ('cameraPosition', 3), ('rangePosition', 3)]:
        value = state.get(key)
        if value is None and key in ('line', 'wheels', 'target', 'cameraPosition', 'rangePosition'):
            continue
        if not isinstance(value, list) or len(value) != length or not all(map(number, value)):
            raise ValueError('无效向量 ' + key)
    for key in ('range', 'rangeMax', 'energyWh', 'rangeFov', 'cameraFov'):
        if state.get(key) is not None and (not number(state[key]) or state[key] < 0):
            raise ValueError('无效读数 ' + key)
    if state.get('vision') is not None and not isinstance(state['vision'], str):
        raise ValueError('无效视觉读数')
    if state.get('cameraTilt') is not None and not number(state['cameraTilt']):
        raise ValueError('无效相机俯角')
    if state.get('image') is None:
        return b''
    pixels = base64.b64decode(state['image'], validate=True)
    if len(pixels) != 192 * 112 * 3:
        raise ValueError('需要 192 × 112 RGB8 图像')
    return pixels


def native_frame(s, pixels, new_run):
    def maybe(key, size=1):
        value = s.get(key)
        if value is None:
            return [float('nan')] * size
        return value if isinstance(value, list) else [value]

    # All fields are binary64. roverlab.h enforces the matching layout.
    values = [s['time'], s['seq'], new_run, s['platform'] == 'quad', s['done'],
              *s['position'], *s['orientation'], *s['linear'], *s['angular'],
              *maybe('line', 7), *maybe('range'), *maybe('rangeMax'),
              *maybe('wheels', 2), *maybe('energyWh'), *maybe('target', 3),
              {'red': 1, 'yellow': 2, 'green': 3}.get(s.get('vision'), 0), len(pixels)]
    return struct.pack('<35d', *values) + pixels


def command(state, raw):
    if not isinstance(raw, dict) or type(raw.get('land', False)) is not bool:
        raise ValueError('控制器需返回指令对象')
    out = dict(type='command', run=state['run'], seq=state['seq'], land=raw.get('land', False))
    if 'pwm' in raw:
        pwm = raw['pwm']
        if (state['platform'] != 'car' or not isinstance(pwm, list) or len(pwm) != 2
                or not all(type(v) in (float, int) and -1 <= v <= 1 for v in pwm)):
            raise ValueError('pwm 仅用于小车，左右轮占空比均须在 [-1, 1]')
        out['pwm'] = pwm
    for key in AXES:
        val = raw.get(key, 0)
        if type(val) not in (float, int) or not math.isfinite(val):
            raise ValueError('控制指令无效 ' + key)
        out[key] = val
    return out


def worker_args(args):
    if args.native:
        return [str(args.native.resolve(strict=True))]
    if args.python:
        return [sys.executable, '-u', str(HERE / 'python_node.py'), str(args.python.resolve(strict=True))]
    if os.name == 'nt':
        return ['wsl.exe', '-d', args.distro, '--exec', 'bash', '--noprofile', '--norc',
                '-c', 'source /opt/ros/jazzy/setup.bash && exec python3 -u ros_node.py']
    return [sys.executable, '-u', str(HERE / 'ros_node.py')]


async def run(args, ready=None):
    # Preload the worker before accepting frames, outside the simulator's time budget.
    proc = await asyncio.create_subprocess_exec(
        *worker_args(args), cwd=HERE, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        limit=16384)
    busy = False
    stop = asyncio.Event()

    async def read_reply(frame):
        proc.stdin.write(frame)
        await proc.stdin.drain()
        line = await proc.stdout.readline()
        if not line:
            raise RuntimeError('算法进程已关闭，请检查终端')
        return json.loads(line)

    async def handle(ws):
        nonlocal busy
        if busy or ws.request.path != '/' or stop.is_set():
            await ws.close(1008, 'One simulator on / only')
            return
        busy = True
        print('仿真器已连接。', flush=True)
        run_id, seq = None, -1
        try:
            async for packet in ws:
                try:
                    if not isinstance(packet, str):
                        raise ValueError('请使用 JSON 文本帧')
                    s = json.loads(packet)
                    pixels = validate(s)
                    new_run = s['run'] != run_id
                    if not new_run and s['seq'] <= seq:
                        raise ValueError('本轮消息序号应严格递增')
                except (TypeError, ValueError, OverflowError, RecursionError) as error:
                    await ws.send(json.dumps(dict(type='error', message=str(error)[:160])))
                    await ws.close(1007, 'Invalid state')
                    break
                run_id, seq = s['run'], s['seq']
                if args.native:
                    frame = native_frame(s, pixels, new_run)
                else:
                    s['new_run'] = new_run
                    frame = (json.dumps(s, separators=(',', ':'), allow_nan=False) + '\n').encode()
                try:
                    raw = await asyncio.wait_for(read_reply(frame), timeout=1.5)
                    response = command(s, {} if s['done'] else raw)
                except Exception as error:
                    message = '算法响应超时' if isinstance(error, asyncio.TimeoutError) else str(error)
                    print('算法错误：', message, flush=True)
                    stop.set()
                    await ws.send(json.dumps(dict(type='error', message=message[:160])))
                    break
                if not s['done']:
                    await ws.send(json.dumps(response, allow_nan=False))
        finally:
            busy = False
            print('仿真器已断开。', flush=True)

    try:
        line = await asyncio.wait_for(proc.stdout.readline(), timeout=30)
        if line.strip() != b'READY':
            raise RuntimeError('算法启动失败，请检查上方日志及启动命令')
        async with serve(handle, '127.0.0.1', 8766, origins=['null'], compression=None,
                         max_size=128 * 1024, max_queue=2, close_timeout=1):
            print('就绪  ws://127.0.0.1:8766/  ·  Ctrl+C 退出', flush=True)
            if ready is not None:
                ready.set()
            exited = asyncio.create_task(proc.wait())
            stopped = asyncio.create_task(stop.wait())
            await asyncio.wait([exited, stopped], return_when=asyncio.FIRST_COMPLETED)
            stopped.cancel()
            if exited.done() and not stop.is_set():
                raise RuntimeError('算法进程提前退出')
            if stop.is_set():
                raise RuntimeError('请修正算法后重新启动桥接')
    finally:
        if proc.returncode is None:
            proc.stdin.close()
            try:
                await asyncio.wait_for(proc.wait(), 2)
            except asyncio.TimeoutError:
                proc.kill()
                await proc.wait()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group(required=True)
    modes.add_argument('--ros', action='store_true', help='ROS 2 Jazzy, Linux or WSL')
    modes.add_argument('--python', type=Path, metavar='FILE', help='Python file providing control(state)')
    modes.add_argument('--native', type=Path, metavar='EXE', help='C/C++ executable using roverlab.h')
    parser.add_argument('--distro', default='Ubuntu-24.04', help='WSL distribution for --ros on Windows')
    try:
        asyncio.run(run(parser.parse_args()))
    except KeyboardInterrupt:
        pass
    except (OSError, RuntimeError, asyncio.TimeoutError) as exc:
        raise SystemExit('启动或运行失败：' + str(exc))

