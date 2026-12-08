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

**On the web / cloud (all organizations on one server)**
1. Create a PostgreSQL database (Render, Neon, Supabase, AWS RDS...) or use `docker compose up -d` (app + PostgreSQL).
2. Render: New → Blueprint → this repository (`render.yaml` creates the app and the database).
   Other hosts: `web hosting bulid/GrowInch-Web` (or its zip) or the `Dockerfile`; set `DATABASE_URL`, `JWT_SECRET`, `PUBLIC_APP_URL`.
3. Create the super admin (`node src/seeds/seedSuperAdmin.js` with SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD), sign in → Platform → Organizations.
4. Old MongoDB data: `node src/seeds/copyFromMongo.js "mongodb+srv://..."` (after `npm install mongodb --no-save`).

**At the client — server computer**
1. Install PostgreSQL for Windows (note the postgres password; setup asks for it once).
2. Extract the server zip to `C:\GrowInch`.
3. `windows\1-SETUP.bat` → `2-SEED-DATABASE.bat` → `3-START-SERVER.bat` → `4-ENABLE-AUTOSTART.bat`
4. Install the MSI, open **GrowInch Inventory**, connect to `http://localhost:8080`.
5. Sign in as the company admin: the **Licence** page shows the **Organization ID**. Send it to GrowInch and activate the key you receive (or GrowInch activates it in Platform → Organizations).

**GrowInch office — issue a licence** (one per organization; sub-organizations are covered): GrowInch License Generator → customer, Organization ID, validity,
users → **Generate licence** → Copy key / Save .lic file.

**Other office PCs**: `ALLOW-NETWORK-ACCESS.bat` on the server, then install the MSI and enter the
server address (e.g. `192.168.0.102:8080`).
