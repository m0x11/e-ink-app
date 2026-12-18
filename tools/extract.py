"""Extract a verified filesystem backup to a new directory without contacting hardware."""
import argparse, base64, hashlib, json, os
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('backup',type=Path)
p.add_argument('destination',type=Path)
args=p.parse_args()
os.umask(0o077)
backup=json.loads(args.backup.read_text())
if backup.get('type')!='billboard-v1' or '/main.py' not in backup['files']:
    p.error('Expected the private Supercon backup.')
def path(name):
    parts=name.removesuffix('/').split('/')
    if parts[0] or len(parts)<2 or '\\' in name or any(s in ('','.','..') for s in parts[1:]):
        raise ValueError('Invalid path')
    return args.destination.joinpath(*parts[1:])
files={}
for name,item in backup['files'].items():
    data=base64.b64decode(item['data'],validate=True)
    if hashlib.sha256(data).hexdigest()!=item['sha']:
        raise ValueError('Digest mismatch on '+name)
    files[path(name)]=data
dirs=[path(name) for name in backup['dirs']]
args.destination.mkdir(mode=0o700)
for d in dirs:
    d.mkdir(parents=True,exist_ok=True)
for dest,data in files.items():
    dest.parent.mkdir(parents=True,exist_ok=True)
    with dest.open('xb') as output:
        output.write(data)
print('Verified and extracted',len(files),'files.')
