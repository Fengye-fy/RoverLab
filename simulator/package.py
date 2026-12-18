"""Make one portable HTML file with no external dependencies."""
from pathlib import Path
import re,base64
folder=Path(__file__).resolve().parent
def read(name):return (folder/name).read_text(encoding='utf8')
html=read('index.html').replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css')+'</style>')
def inline(m):
    js=read(m[1]).replace('</script>',r'<\/script>')
    return '<script>'+js+'</script>'
html=re.sub(r'<script src="([^"]+)"></script>',inline,html)
html=html.replace("'car.jpg'","'data:image/jpeg;base64,"+base64.b64encode((folder/'car.jpg').read_bytes()).decode()+"'")
html=html.replace('</body>','<!-- Three.js\n'+read('three-LICENSE.txt')+'-->\n</body>')
(folder.parent/'LineCar.html').write_text(html,encoding='utf8')
