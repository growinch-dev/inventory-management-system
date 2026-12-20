// Starts the backend and frontend dev servers together: `npm run dev` from the project root.
// Ctrl+C stops both. If either one exits, the other is stopped too.
const { spawn } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const apps = [
  { name: 'backend', color: '\x1b[36m' },
  { name: 'frontend', color: '\x1b[35m' },
];

const children = [];
let stopping = false;

const stopAll = (code = 0) => {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (c.exitCode !== null) continue;
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(c.pid), '/t', '/f'], { stdio: 'ignore' });
    else c.kill('SIGTERM');
  }
  setTimeout(() => process.exit(code), 500);
};

for (const { name, color } of apps) {
  const tag = `${color}[${name}]\x1b[0m `;
  const child = spawn('npm run dev', { cwd: path.join(root, name), shell: true, env: process.env });
  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) out.write(tag + line + '\n');
    });
    stream.on('end', () => { if (buf) out.write(tag + buf + '\n'); });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    if (stopping) return;
    console.log(`${tag}exited with code ${code}; stopping the other server.`);
    stopAll(code || 0);
  });
  children.push(child);
}

process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
