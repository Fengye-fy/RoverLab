"""Private JSON-lines worker used by bridge.py --python."""
import base64
import json
from pathlib import Path
import runpy
import sys

if __name__ == '__main__':
    channel = sys.stdout
    sys.stdout = sys.stderr  # algorithm print() goes to the console, not the command stream
    path = Path(sys.argv[1])
    sys.path.insert(0, str(path.parent))
    control = runpy.run_path(str(path))['control']
    print('READY', file=channel, flush=True)
    for packet in sys.stdin.buffer:
        state = json.loads(packet)
        state['image'] = base64.b64decode(state['image']) if state.get('image') else None
        result = control(state)
        print(json.dumps(result or {}, allow_nan=False), file=channel, flush=True)

