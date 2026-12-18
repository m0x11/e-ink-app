from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
def read(name):
    return (root / name).read_text()
def page(name):
    return read('web/'+name+'.html').replace('/* CSS */', read('web/style.css')).replace('/* ENGINE */',read('web/engine.js'))
site=page('index').replace('/* RADIO */',read('web/radio.js')).replace('/* APP */',read('web/app.js'))
(root/'docs').mkdir(exist_ok=True)
(root/'docs/index.html').write_text(site)
out=root/'build'
out.mkdir(exist_ok=True)
fw={'gift':read('firmware/gift.py'),'launch':read('firmware/main.py')}
(out/'Install.html').write_text(page('install').replace('/* INSTALL */',read('web/install.js').replace('/* FIRMWARE */{}',json.dumps(fw))))
