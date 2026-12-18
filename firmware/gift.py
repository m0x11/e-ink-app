"""Two-mode launcher for the 2026 Billboard badge, running on its stock firmware."""
import asyncio as aio
import os, hashlib, bluetooth, gc
from lib.button import MenuMinus, MenuPlus, UserA, UserB, scan
from lib.epd import display
from lib.led_bar import leds

ROOT = '/maxink/'
DASH = ROOT + 'dashboard.ink'
PLANE = 80640
TOTAL = 2 * PLANE
SERVICE = bluetooth.UUID('771ec801-88af-4903-9747-07bc2dd9c61c')
RX = bluetooth.UUID('771ec802-88af-4903-9747-07bc2dd9c61c')
STATUS = bluetooth.UUID('771ec803-88af-4903-9747-07bc2dd9c61c')


def read(path):
    with open(path, 'rb') as f:
        return f.read()


def hmac256(key, nonce, packet):
    pad = key + bytes(64 - len(key))
    inner = hashlib.sha256(bytes(x ^ 54 for x in pad))
    inner.update(nonce)
    inner.update(packet)
    outer = hashlib.sha256(bytes(x ^ 92 for x in pad))
    outer.update(inner.digest())
    return outer.digest()


def save(target, data):
    tmp = ROOT + 'incoming.tmp'
    with open(tmp, 'wb') as f:
        if f.write(data) != len(data):
            raise OSError('storage full')
    # LittleFS replaces existing files atomically. Do not unlink on failure.
    os.rename(tmp, target)


def photos():
    return sorted(ROOT + n for n in os.listdir(ROOT)
                  if n.startswith('photo-') and n.endswith('.ink'))


class Radio:
    # The receive characteristic appends data. The sender polls the status
    # every <= 1440 bytes, well below the allocated GATT buffer.
    def __init__(self, select):
        self.select = select
        self.key = read(ROOT + 'key')
        self.conn = None
        self.restart = True
        self.packet = bytearray(TOTAL + 33)
        b = self.b = bluetooth.BLE()
        b.active(True)
        try:
            b.config(mtu=247)
        except (ValueError, OSError):
            pass
        ((self.rx, self.status),) = b.gatts_register_services((
            (SERVICE, ((RX, bluetooth.FLAG_WRITE), (STATUS, bluetooth.FLAG_READ))),))
        b.gatts_set_buffer(self.rx, 4096, True)
        b.irq(self.event)
        self.ready(b'R')

    def event(self, event, data):
        if event == 1:
            self.conn = data[0]
        if event == 2:
            self.conn = None
            self.restart = True

    def ready(self, state):
        self.n = 0
        self.nonce = os.urandom(12)
        self.b.gatts_write(self.status, state + self.nonce)

    def accept(self, data):
        end = self.n + len(data)
        if end > len(self.packet):
            raise ValueError('length')
        self.packet[self.n:end] = data
        self.n = end
        mode = self.packet[:1]
        if mode not in (b'G', b'D', b'O'):
            raise ValueError('mode')
        size = 33 if mode == b'O' else len(self.packet)
        if end < size:
            self.b.gatts_write(self.status, b'P' + str(end).encode())
            return
        view = memoryview(self.packet)
        if end != size or hmac256(self.key, self.nonce, view[:size-32]) != self.packet[size-32:size]:
            raise ValueError('signature')
        if mode == b'O':
            self.select(None)
        elif mode == b'D':
            save(DASH, view[1:size-32])
            self.select(DASH)
        else:
            old = photos()
            number = 1 + (int(old[-1].split('-')[-1][:-4]) if old else 0)
            name = ROOT + 'photo-%08d.ink' % number
            save(name, view[1:size-32])
            if len(old) >= 6:
                os.remove(old[0])
            self.select(name)
        self.ready(b'K')

    async def run(self):
        while True:
            if self.restart:
                self.restart = False
                self.b.gatts_read(self.rx)
                self.ready(b'R')
                adv = b'\x02\x01\x06\x11\x07' + bytes(SERVICE) + b'\x08\x09Max Ink'
                self.b.gap_advertise(400000, adv_data=adv)
            if self.conn is not None:
                chunk = self.b.gatts_read(self.rx)
                if chunk:
                    try:
                        self.accept(chunk)
                    except OSError:
                        self.ready(b'F')
                    except Exception:
                        self.ready(b'E')
            await aio.sleep_ms(16 if self.conn is not None else 180)


def render(path):
    display.clear()
    if path is None:
        # Render the original gallery file in place, using the stock PNG driver.
        display.draw_png(read(ROOT + 'original').decode())
    else:
        with open(path, 'rb') as f:
            for buf in (display._framebuffer_black, display._framebuffer_red):
                if len(buf) != PLANE or f.readinto(buf) != PLANE:
                    raise ValueError('invalid frame')
    display.update()


async def run():
    selected = [None, True]
    def choose(path):
        selected[:] = [path, True]
    buttons = aio.create_task(scan())
    epaper = aio.create_task(display.run())
    lights = aio.create_task(leds.update())
    try:
        radio = Radio(choose)
        receiver = aio.create_task(radio.run())
    except Exception as e:
        print('Max Ink radio unavailable', e)
    while True:
        minus, plus, a, b = (k.pressed() for k in (MenuMinus, MenuPlus, UserA, UserB))
        if minus:
            choose(None)
        elif plus:
            choose(DASH)
        elif (a or b) and selected[0] != DASH:
            options = [None] + photos()
            if len(options) > 1:
                i = options.index(selected[0]) if selected[0] in options else 0
                choose(options[(i + (1 if b else -1)) % len(options)])
        if selected[1] and display.is_done_updating():
            selected[1] = False
            gc.collect()
            try:
                render(selected[0])
            except Exception as exc:
                print('Max Ink frame error', exc)
        await aio.sleep_ms(35)


def start():
    aio.run(run())
