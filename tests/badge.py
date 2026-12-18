"""Run real firmware functions on a fake radio and temporary directory."""
import hashlib, importlib.util, os, sys, tempfile, types, unittest
from pathlib import Path
from unittest.mock import patch

root=Path(__file__).resolve().parents[1]
def module(name, **items):
    value=types.ModuleType(name)
    value.__dict__.update(items)
    return value

class Display:
    _framebuffer_black=bytearray(80640)
    _framebuffer_red=bytearray(80640)
    def clear(self): self.last=None
    def draw_png(self,p): self.last=p
    def update(self): self.updated=True
screen=Display()
def load(path):
    spec=importlib.util.spec_from_file_location(path.stem,path)
    mod=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

with patch.dict(sys.modules,{
    'lib':module('lib'),
    'lib.epd':module('lib.epd',display=screen),
    'lib.led_bar':module('lib.led_bar',leds=None),
    'lib.button':module('lib.button',MenuMinus=None,MenuPlus=None,UserA=None,UserB=None,scan=None),
    'bluetooth':module('bluetooth',UUID=str)
}):
    gift=load(root/'firmware/gift.py')
send=load(root/'tools/send.py')

class TestBadge(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.fs=Path(self.tmp.name)
        gift.ROOT=self.tmp.name+'/'
        gift.DASH=gift.ROOT+'dashboard.ink'
        self.selected=[]
        self.radio=r=gift.Radio.__new__(gift.Radio)
        r.b=types.SimpleNamespace(gatts_write=lambda h,v:setattr(self,'status',v))
        r.select=self.selected.append
        r.key=bytes(range(32))
        r.packet=bytearray(161313)
        r.status=0
        r.ready(b'R')
        self.data=b'\x80'*80640+b'\x40'*80640

    def transfer(self,mode,data):
        packet=send.sign(self.radio.key,self.radio.nonce,mode,data)
        for start in range(0,len(packet),1440):
            self.radio.accept(packet[start:start+1440])
        self.assertEqual(self.status[:1],b'K')
        return packet

    def test_original_and_custom(self):
        (self.fs/'original').write_text('/data/gallery/009.png')
        self.transfer('D',self.data)
        gift.render(self.selected[-1])
        self.assertEqual(screen._framebuffer_black+screen._framebuffer_red,self.data)
        self.transfer('O',b'')
        gift.render(self.selected[-1])
        self.assertEqual(screen.last,'/data/gallery/009.png')
        for i in range(8): self.transfer('G',self.data)
        self.assertEqual(len(gift.photos()),6)
        self.assertTrue(gift.photos()[0].endswith('00000003.ink'))
        self.assertTrue((self.fs/'original').exists())

    def test_corruption_replay_and_disconnect(self):
        packet=self.transfer('D',self.data)
        with self.assertRaises(ValueError): self.radio.accept(packet)
        self.radio.ready(b'R')
        corrupt=bytearray(send.sign(self.radio.key,self.radio.nonce,'D',self.data))
        corrupt[8]^=3
        with self.assertRaises(ValueError): self.radio.accept(corrupt)
        self.radio.ready(b'R')
        self.radio.accept(corrupt[:19])
        self.radio.ready(b'R')
        self.assertEqual(Path(gift.DASH).read_bytes(),self.data)
        self.assertEqual(len(self.selected),1)

    def test_recovery(self):
        folder=self.fs/'maxink';folder.mkdir()
        launcher=self.fs/'main.py'
        stock=folder/'hackaday.py'
        launcher.write_bytes(b'custom')
        stock.write_bytes(b'original')
        (folder/'gift.sha').write_text(hashlib.sha256(launcher.read_bytes()).hexdigest())
        (folder/'stock.sha').write_text(hashlib.sha256(stock.read_bytes()).hexdigest())
        restore=(root/'firmware/restore.py').read_text()
        restore=restore.replace("'/maxink/'",repr(str(folder)+'/')).replace("'/main.py'",repr(str(launcher))).replace("os.listdir('/')","os.listdir("+repr(str(self.fs))+")")
        with patch.dict(sys.modules,{'machine':module('machine',reset=lambda:None)}):
            stock.write_bytes(b'changed')
            with self.assertRaises(ValueError):exec(restore,{})
            self.assertEqual(launcher.read_bytes(),b'custom')
            stock.write_bytes(b'original')
            exec(restore,{})
            self.assertEqual(launcher.read_bytes(),b'original')
            self.assertEqual((folder/'inactive.py').read_bytes(),b'custom')

if __name__=='__main__':unittest.main()
