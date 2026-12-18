# Max Ink launcher v1. The original startup file is kept in /maxink/hackaday.py.
import machine, time, lvgl, sys
if lvgl.display_get_default() is not None:
    machine.reset()
time.sleep(.5)
sys.path.insert(0, '/maxink')
try:
    import gift
    gift.start()
finally:
    d = lvgl.display_get_default()
    if d:
        d.delete()
    lvgl.deinit()
