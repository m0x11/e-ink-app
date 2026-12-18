"""Run via mpremote. Restore only the startup file. Keep the gift and all gallery files."""
import os, hashlib, binascii, machine
root = '/maxink/'
def get(p):
    with open(p, 'rb') as f:
        return f.read()
def digest(p):
    return binascii.hexlify(hashlib.sha256(get(p)).digest())

if digest(root+'hackaday.py') != get(root+'stock.sha'):
    raise ValueError('Original startup checksum mismatch. Use the private backup.')
names = os.listdir('/')
if 'main.py' in names:
    if digest('/main.py') != get(root+'gift.sha'):
        raise ValueError('Unknown launcher. No files changed.')
    if 'inactive.py' in os.listdir(root):
        raise ValueError('Recovery file already present.')
    os.rename('/main.py', root+'inactive.py')
try:
    os.rename(root+'hackaday.py', '/main.py')
except Exception:
    if 'main.py' in names:
        os.rename(root+'inactive.py','/main.py')
    raise
machine.reset()
