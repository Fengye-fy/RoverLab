"""Package the offline workbench, controllers, hardware and examples."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json

base = Path(__file__).resolve().parent.parent
archive = base / 'RoverLab-kit.zip'
skip = {'node_modules', '.pio', '__pycache__', '.venv', '.git', '.pytest_cache'}
required = ['RoverLab.html', 'RoverLab/README.md', 'RoverLab/Competition.png',
            'RoverLab/hardware/LC4-Vision.bin', 'RoverLab/hardware/LC4-Vision.step',
            'RoverLab/examples/Harbor.json', 'LC4/README.md',
            'RoverLab/src/session.js', 'RoverLab/src/physics.js', 'RoverLab/src/airrace.js',
            'RoverLab/bridge/README.md', 'RoverLab/bridge/bridge.py', 'RoverLab/bridge/ros_node.py']
required.extend('RoverLab/bridge/start-' + name + '.cmd' for name in ['python', 'c', 'cpp', 'ros'])
for name, stock in [('Vision', 0), ('Line', 1), ('Gates', 4)]:
    path = 'RoverLab/examples/V2-' + name + '.json'
    project = json.loads((base / path).read_text(encoding='utf-8'))
    assert project['vehicle']['stock'] == stock and project['race']['gated'] == (stock == 4)
    required.append(path)

tmp = archive.with_suffix('.zip.tmp')
with ZipFile(tmp, 'w', ZIP_DEFLATED) as z:
    for folder in ['RoverLab', 'LC4', 'cad/STL_3D打印']:
        for p in (base / folder).rglob('*'):
            if p.name in {'LC4.html', '.env'} or p.suffix in {'.key', '.pem', '.pyc'}:
                continue
            if not skip.intersection(p.parts) and p.is_file():
                z.write(p, p.relative_to(base).as_posix())
    for name in ['文件格式.md','场景仿真手册.md','sprint.json','sprint.rlscene','RoverLab交付.md']:
        z.write(base/'docs'/name,'docs/'+name)
    for name in ['LICENSE', 'THIRD_PARTY.md', 'RoverLab.html']:
        z.write(base / name, name)
with ZipFile(tmp) as z:
    if (bad := z.testzip()) is not None:
        raise ValueError('Invalid content ' + bad)
    for name in required:
        assert z.read(name) == (base / name).read_bytes()
    print(len(z.namelist()), 'files verified,', tmp.stat().st_size, 'bytes')
tmp.replace(archive)
