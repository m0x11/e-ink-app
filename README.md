# Max Ink

A local-first photo and dashboard studio for the Hackaday Supercon 2026 Billboard badge. The editor is a single HTML file. It works offline, has no third-party scripts, and needs no account.

## Open the studio

Open **docs/index.html** in desktop Chrome or copy the contents of **docs** to a static HTTPS host. For local development, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` and open [localhost](http://localhost:8000). GitHub Pages can serve the main branch’s /docs directory. The site needs no server-side credentials.

| Badge control | Result |
| --- | --- |
| Power on or Menu − | Gallery opens the chosen original Supercon PNG |
| A / B in Gallery | Previous / next photo |
| Menu + | Last saved Dashboard |

The badge runs on its existing firmware. It advertises as **Max Ink** over Bluetooth LE while powered on. It keeps working without a cable. Wait for the refresh to finish before switching off. A switched-off panel retains the last picture and cannot receive updates. Startup always returns to the original artwork.

### Pair and send

1. Use Chrome on a Bluetooth-capable computer. On iPhone, open the hosted page in [Bluefy](https://apps.apple.com/us/app/bluefy-web-ble-browser/id1492822055) and choose the pairing JSON from Files. Disconnect any other computer first. Give the browser Bluetooth access if the OS asks.
2. Click **Connect**, choose the private pairing JSON from setup, then click **Connect** again and choose **Max Ink**. Only open this key in a trusted copy of the studio. It stays in memory for the session.
3. Choose **Gallery** or **Dashboard**, then **Send to badge**. A successful transfer confirms that the badge accepted the data. The panel refresh follows and can take tens of seconds. Wait for the flashing to finish. If a transfer fails, disconnect, reconnect and retry.

Gallery starts with just the original artwork. The browser displays a placeholder until you load the private profile, which includes a local preview. The badge uses the original file in place. Add an image by choosing a file or dropping it on the canvas. Drag, zoom, rotate, choose Fill or Fit, and tune exposure, red and contrast. Use a browser-decodable image such as JPG, PNG or WebP. For unsupported HEICs, use Preview → File → Export → JPEG first. Sending a new print keeps the six latest additions alongside the original, subject to free space. **Show original** never deletes a print.

### Design a dashboard

The daily forecast shows downtown Los Angeles and Chicago for the same Pacific calendar date. The large red number is the high, with the low and daily conditions underneath. [Open-Meteo](https://open-meteo.com/) supplies the weather online. Date and location are fixed to the template, regardless of the device’s time zone.

Select **Weather layout** to reset the design. Connect and send once, then enable **Send once a day**. The next automatic transfer happens when the Pacific date changes and both forecasts are available. Keep Dashboard open, the computer awake, and the badge powered and connected nearby. Mobile browsers can suspend a background tab. Reconnect and send manually after sleeping or closing the browser. You can still send an edit on demand.

Use the weather layout or start with a blank canvas. Add text, rectangles, ellipses, pictures or meters. Drag to position and pull the corner handle to resize. Use the layer menu to reach a hidden object. Edit exact bounds in pixels. Use arrow keys to nudge or hold Shift for steps of ten. Text fits the width and supports manual line breaks. Use a thin rectangle for a rule. Put a halftoned photo behind type with **Back**.

Save the entire layout as JSON, including embedded images and data. The editor also attempts to save the latest layout in this browser. Gallery edits are session-only. Use **Export** for a PNG preview or a two-plane .ink file.

### Give an agent the data

Choose **Edit & sync → Export data** and let an agent edit that file. Keep the pairing key and backup outside any shared project. For a custom layout you can add fields like the following. The weather template reserves la_ and chi_ fields for the live provider.

```json
{
  "name": "Max",
  "headline": "On the way.",
  "next": "Train to Union Station",
  "time": "4 PM",
  "note": "Platform 3 · Arrive ten minutes early.",
  "progress": 65
}
```

Use a flat JSON object. Text can contain any number of fields such as `{{next}}`. Names accept letters, digits, dots, dashes and underscores. Missing fields show a dash. Meters take a percentage from 0 through 100. The computer supplies `{{clock}}` and `{{date}}` at render time.

Click **Choose JSON file**, select the agent’s file, and optionally check **Send changed dashboards automatically**. Keep Chrome open, the computer awake, and the badge connected and nearby. The page polls about once per minute. Browser throttling may delay it. Automatic sends switch the badge to Dashboard. Prefer event updates over per-minute clocks to limit battery usage, flash writes and visible refreshes. The badge cannot fetch events on its own.

### Headless agent workflow

For a scheduled job on a nearby computer, install Python 3, then run these commands from this folder. The browser editor needs none of these packages.

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install bleak playwright
python3 -m playwright install chromium
python3 tools/render.py layout.json events.json dashboard.ink
python3 tools/send.py --key ~/Downloads/PRIVATE-Max-Ink-key.json dashboard dashboard.ink
```

Disconnect the web editor before using the CLI. The CLI picks the first nearby Max Ink, so power on only the intended badge. Use `gallery picture.ink` to add a photo or `original` with no frame to select the built-in artwork. A frame is exactly 161,280 bytes, consisting of a 960 × 672 bit black plane then a red plane, rows from the top, most significant bit first. White has both bits clear. An agent can generate this directly for full pixel control. Never set both bits on one pixel.

The badge signs no personal information into its advertisement. Each transfer needs an HMAC-SHA256 over a fresh challenge, mode and frame. This protects write authorization, but does not encrypt images. Use non-sensitive display content. Anyone with the pairing file can submit pictures while nearby. Keep it private.

## First installation on the 2026 badge

**Skip this section if Max Ink is already running.** See [Hackaday’s project](https://github.com/Hack-a-Day/2026-Billboard_Badge) for the underlying driver and hardware. This project contains no Hackaday artwork, private keys or firmware dumps.

1. Run `python3 tools/build.py` with Python 3.10 or newer to rebuild docs/index.html and make **build/Install.html**. Use the supplied Install.html directly if you already have it.
2. Open Install.html in desktop Chrome. Connect the badge with a USB data cable, switch on, let the refresh finish and close serial monitors. Choose the Espressif port. Reading temporarily stops the badge menu. Keep it powered.
3. The installer reads the accessible filesystem, checks each file against SHA-256 on the device, and asks you to save a **private backup**. It includes personal settings. This is a filesystem backup, not a full flash image.
4. Select the red two-hands artwork by thumbnail. Save the separate **private pairing file** for the recipient. Installation remains disabled until the backup and key have been read back successfully.
5. Confirm the switch. Wait through file transfer and reset. A normal first boot draws the chosen artwork. Check Menu + and Menu −, then send a test. If the browser stops during the read-only phase, close the tab and tap hardware reset.

The installer is intended for the stock MicroPython layout with /main.py and /data/gallery/NNN.png. It checks for a matching startup, BLE features, free space and an unused /maxink directory. It stages and checks the new files and compiles the new Python source before switching. No flash erase is involved. The original startup is moved intact to /maxink/hackaday.py. Original apps, configuration, fonts and gallery files remain in place. There is no menu or button path to the old launcher.

## Recovery by code

Power the device over USB. Close Chrome’s serial connection. Install mpremote in a local Python environment with `python3 -m pip install mpremote`. With only the badge attached, run the following command from this project.

```sh
mpremote connect auto run firmware/restore.py
```

The recovery script checks both launcher digests, moves the gift startup aside and restores the original filename. It also handles an interruption between the two activation renames. It leaves the Max Ink folder intact, so the installer will refuse to overwrite it. If staging stopped before the switch and /main.py is still the original, reset normally. To retry after an interrupted staging or restoration, inspect `mpremote fs ls :/maxink` and verify stock startup is running. Preserve the unused folder by renaming it to an unused path before reinstalling. Never rename it while the gift launcher is active.

If the original checksum fails, stop and compare with the private backup. To extract a verified copy of the original startup to a **new local directory**, run `python3 tools/extract.py ~/Downloads/PRIVATE-supercon-backup.json Supercon-files`. The extractor never writes to the badge.

## Development

After editing source, rebuild and test with Python 3 and Node.js 22 or newer.

```sh
python3 tools/build.py
node tests/web.cjs
python3 -B tests/badge.py
```

The tests simulate the DOM, serial session, BLE endpoint, display buffers and filesystem. Physical fit, actual browser permissions, the MicroPython build, LED behaviour and radio throughput require an in-person check.
