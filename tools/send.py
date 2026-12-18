"""Send a saved frame or original command to the paired Max Ink via BLE."""
import argparse, asyncio, base64, hashlib, hmac, json
from pathlib import Path

def uuid(i):
    return f'771ec80{i}-88af-4903-9747-07bc2dd9c61c'

def sign(key, nonce, mode, data):
    body = mode.encode() + data
    return body + hmac.digest(key, nonce + body, hashlib.sha256)

async def push(key, mode, data):
    from bleak import BleakClient, BleakScanner
    device = await BleakScanner.find_device_by_filter(
        lambda dev, ad: uuid(1) in ad.service_uuids, timeout=15)
    if device is None:
        raise RuntimeError('No Max Ink nearby. Disconnect the browser and check badge power.')
    async with BleakClient(device) as client:
        status = bytes(await client.read_gatt_char(uuid(3)))
        if len(status)!=13 or status[:1] not in (b'R', b'E', b'F', b'K'):
            raise RuntimeError('Reconnect and try again.')
        message = sign(key,status[1:],mode,data)
        step = min(180,client.services.get_characteristic(uuid(2)).max_write_without_response_size)
        pos = 0
        while pos < len(message):
            for _ in range(8):
                chunk = message[pos:pos+step]
                if not chunk: break
                await client.write_gatt_char(uuid(2),chunk,response=True)
                pos += len(chunk)
            for _ in range(120):
                ack=bytes(await client.read_gatt_char(uuid(3)))
                if ack == b'P'+str(pos).encode() and pos<len(message):
                    break
                if ack[:1]!=b'P' and ack!=status:
                    if ack[:1]==b'K' and pos==len(message):
                        print('Accepted. Wait for the panel refresh.')
                        return
                    raise RuntimeError('Storage error' if ack[:1]==b'F' else 'Rejected. Check the key.')
                await asyncio.sleep(.07)
            else: raise TimeoutError('No acknowledgement. Retry the transfer.')
        raise RuntimeError('No final acknowledgement.')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--key',type=Path,required=True)
    p.add_argument('mode',choices=['dashboard','gallery','original'])
    p.add_argument('frame',type=Path,nargs='?')
    args=p.parse_args()
    key=base64.b64decode(json.loads(args.key.read_text())['key'],validate=True)
    data=args.frame.read_bytes() if args.frame else b''
    if len(key)!=32 or len(data)!=(0 if args.mode=='original' else 161280):
        p.error('Choose a pairing file and an exported .ink file. Omit the frame for original.')
    asyncio.run(push(key,args.mode[0].upper(),data))
