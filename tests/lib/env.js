// Shared settings for every test suite. The runner (tests/run-tests.js) sets these.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/** Address of the test server started by the runner. */
const B = (process.env.TEST_BASE_URL || 'http://localhost:8090').replace(/\/$/, '');

/** Output folder: screenshots, downloaded PDFs, logs, report. */
const OUT = process.env.TEST_OUTPUT_DIR || path.join(__dirname, '..', 'output');
fs.mkdirSync(OUT, { recursive: true });

/** Chrome or Edge installed on this computer (or TEST_BROWSER=path). */
const CHROME = (() => {
  const list = [
    process.env.TEST_BROWSER,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return list.find((p) => fs.existsSync(p)) || list[0];
})();

/** Throwaway licence signing key made by the runner for this test run (never the real one). */
const testLicencePrivateKey = () => {
  const file = process.env.TEST_LICENSE_PRIVATE_KEY_FILE;
  if (!file || !fs.existsSync(file)) throw new Error('TEST_LICENSE_PRIVATE_KEY_FILE not set - run this suite through tests/run-tests.js');
  return crypto.createPrivateKey(fs.readFileSync(file));
};

module.exports = { B, OUT, CHROME, testLicencePrivateKey };
