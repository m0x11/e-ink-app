# Private badge recovery

These encrypted copies contain the original filesystem backup and the Max Ink pairing profile. Keep the recovery password file in a separate safe location. The files use AES-256-GCM with an independent random salt and IV per file. The Node.js recovery tool authenticates both files before writing anything.

Run from the project root with Node.js 18 or newer. Choose a new output directory outside the repository.

```sh
node tools/unlock.cjs "../Max Ink recovery password.txt" "../Recovered Max Ink"
```

Keep both restored JSON files private. See the project README for filesystem extraction and launcher recovery.
