"""Create the recipient's offline editor and agent kit from an explicit list."""
from pathlib import Path
import zipfile
root=Path(__file__).resolve().parents[1]
readme=(root/'README.md').read_text().split('## First installation')[0].strip()
out=root/'build/Max Ink for Max.zip'
out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
    z.writestr('Max Ink/START HERE.txt',"""Hi Max,

Open Studio.html in Chrome. Try the example dashboard, change the data, or drag a photo into Gallery.

To connect, load the separate private pairing file with Connect and click Connect again to choose the badge. Keep the key private. Menu − goes to the original print. A and B change photos. Menu + displays the dashboard.

To self-host, publish ONLY the docs directory. README.md has details on agent updates. The tools folder is optional.
""")
    z.writestr('Max Ink/README.md',readme+'\n')
    z.write(root/'docs/index.html','Max Ink/Studio.html')
    for name in ['docs/index.html','docs/.nojekyll','tools/render.py','tools/send.py']:
        z.write(root/name,'Max Ink/'+name)
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None and len(z.namelist())==7
    assert z.read('Max Ink/Studio.html')==z.read('Max Ink/docs/index.html')
print(out)
