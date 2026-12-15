# OUTLIER NETWATCH

See which devices are on your home network, name them, mark the ones that are yours and hide the rest. Open it on your PC or phone.

## Run

```
pip install fastapi uvicorn
python app.py
```

The terminal prints an access code on first run, and the address to open on your phone. Android app: build or install `NetWatch.apk` and enter that address.

## Notes

- Windows only: it uses `ping` and `arp` to scan your own private network.
- Use it only on networks you own. It sends no data outside your network.
- To reset the access code, delete `netwatch_config.json` and restart.

Created by Nivhan S. Chawla.
