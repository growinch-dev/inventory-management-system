// Writes tests/TEST-CASES.md (every test case with an ID) from the last run's output/results.json.
//   node lib/make-test-cases.js
const fs = require('fs');
const path = require('path');
const file = path.join(__dirname, '..', 'output', 'results.json');
if (!fs.existsSync(file)) { console.log('Run the tests first (node run-tests.js).'); process.exit(1); }
const { results, finished } = JSON.parse(fs.readFileSync(file, 'utf8'));
const total = results.reduce((n, r) => n + r.checks.length, 0);
const passed = results.reduce((n, r) => n + r.checks.filter((c) => c.ok).length, 0);
const md = [
  '# GrowInch Inventory – test cases',
  '',
  `Every test case the automatic tests check: ${total} cases in ${results.length} suites.`,
  `Last run: ${finished} - ${passed}/${total} passed.`,
  'This file is made from the test results with `node lib/make-test-cases.js`; see README.md for how to run the tests.',
  '',
  '| Suite | Area | Cases | Last result |',
  '|---|---|---|---|',
  ...results.map((r) => `| [${r.name}](#${r.name}) | ${r.title} | ${r.checks.length} | ${r.status === 'passed' ? 'Passed' : 'FAILED'} |`),
  '',
];
for (const r of results) {
  const code = r.name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
  md.push(`## ${r.name}`, '', `**${r.title}** - suite file \`suites/${r.file}\``, '', '| ID | Test case (expected result) | Result |', '|---|---|---|');
  let section = null;
  r.checks.forEach((c, i) => {
    if (c.section && c.section !== section) { section = c.section; md.push(`| | **${section.replace(/\|/g, '/')}** | |`); }
    md.push(`| ${code}-${String(i + 1).padStart(3, '0')} | ${c.text.replace(/\|/g, '/')} | ${c.ok ? 'Pass' : '**Fail**'} |`);
  });
  md.push('');
}
fs.writeFileSync(path.join(__dirname, '..', 'TEST-CASES.md'), md.join('\n'));
console.log(`TEST-CASES.md written: ${total} test cases`);
