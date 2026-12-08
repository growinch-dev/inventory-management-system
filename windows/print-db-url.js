// Prints DATABASE_URL from backend/.env.laptop (used by the backup / restore scripts).
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'backend', '.env.laptop');
if (!fs.existsSync(file)) process.exit(1);
const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => /^\s*DATABASE_URL\s*=/.test(l));
if (!line) process.exit(1);
process.stdout.write(line.replace(/^\s*DATABASE_URL\s*=\s*/, '').trim());
