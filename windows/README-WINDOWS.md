# GrowInch — Windows scripts

Full step-by-step instructions: **GrowInch-Hosting-Guide.html** (in the server package, and in `docs/` of the source).

| Script | Use |
|---|---|
| `1-SETUP.bat` | Server setup (first time and after every update) |
| `2-SEED-DATABASE.bat` | Prepare the database: tables, company, admin login, categories, Main Warehouse, optional sample data |
| `3-START-SERVER.bat` | Start the server in the background and open the app |
| `4-ENABLE-AUTOSTART.bat` / `4-DISABLE-AUTOSTART.bat` | Start with Windows + daily backup at 1 PM / undo |
| `5-STOP-SERVER.bat` | Stop the server |
| `ALLOW-NETWORK-ACCESS.bat` | Let other office PCs connect (asks for admin) |
| `BACKUP-DATABASE.bat` / `RESTORE-DATABASE.bat` | Backup / restore (files in `backups\`) |
| `EMPTY-DATABASE.bat` | Delete ALL data (backup first, type DELETE). Keeps the licence and super admin login |
| `CREATE-SUPERADMIN.bat` | Create or reset the GrowInch super admin login |
| `COPY-DATA-FROM-OLD-DATABASE.bat` | Copy data from an old GrowInch MongoDB database into PostgreSQL |
| `OPEN-APP.bat` | Open the app (installed app, or Edge if not installed) |
| `BUILD-RELEASE.bat` | GrowInch office only: build MSIs + server package into `F:\GrowInch\inventory final bulid` |

Server address on this computer: **http://localhost:8080** · logs: `logs\server.log`
