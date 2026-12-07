# GrowInch Inventory — Deployment

The complete, step-by-step hosting guide is **[docs/GrowInch-Hosting-Guide.html](docs/GrowInch-Hosting-Guide.html)**
(open it in a browser; it is also included in every server package).

## In short

**GrowInch office — build a release**
1. `windows\BUILD-RELEASE.bat` → builds into `F:\GrowInch\inventory final bulid`:
   - `1-Server\GrowInch-Server-<v>.zip` — server with bundled Node.js, libraries and app screens
   - `2-App-Installer\GrowInch-Inventory-Setup-<v>.msi` — desktop app for every user
   - `3-GrowInch-Office-Only\GrowInch-License-Generator-Setup-<v>.msi` — licence tool (never to clients)
2. The licence signing key lives in `GrowInch-License-Keys (KEEP SECRET)` — never share it, keep backups.

**At the client — server computer**
1. Install MongoDB Community Server (as a Windows service) and MongoDB Database Tools.
2. Extract the server zip to `C:\GrowInch`.
3. `windows\1-SETUP.bat` → `2-SEED-DATABASE.bat` → `3-START-SERVER.bat` → `4-ENABLE-AUTOSTART.bat`
4. Install the MSI, open **GrowInch Inventory**, connect to `http://localhost:8080`.
5. Send the **Machine ID** shown on the activation screen to GrowInch; activate the licence key you receive.

**GrowInch office — issue a licence**: GrowInch License Generator → customer, Machine ID, validity,
users → **Generate licence** → Copy key / Save .lic file.

**Other office PCs**: `ALLOW-NETWORK-ACCESS.bat` on the server, then install the MSI and enter the
server address (e.g. `192.168.0.102:8080`).
