// Collects every English UI text in the frontend: JSX text, UI attributes (placeholder, title,
// aria-label, label, description...), toast messages, option labels, and t('key') English values.
//
//   node tools/i18n/extract.cjs frontend
//
// Texts already in strings.json keep their number (the translation files refer to it); new texts
// are added at the end and listed in new-strings.txt as "number<TAB>English" to translate.
// Then add lines "number<TAB>translation" to translations/<lang>.<n>.txt and run compile.cjs.
// GrowInch platform screens (Organizations, activity log, licences) and unused old pages are skipped.
const fs = require('fs');
const path = require('path');
const FE = path.resolve(process.argv[2] || path.join(__dirname, '../../frontend'));
const parser = require(path.join(FE, 'node_modules/@babel/parser'));
const SRC = path.join(FE, 'src');
const files = [];
const walk = (d) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) { if (!/locales|i18n/.test(f)) walk(p); } else if (/\.(jsx|js)$/.test(f) && !/countryData|importTemplates|LimitDemo|Pricing|Register|Billing|Tender|DemoIssue|Suppliers|UpgradeModal|PlanLimit|Organizations|ActivityLog|OrgCreateForm|OrgUsersModal|LicencePeriodForm|LicensePanel|CountryTaxFields/.test(f)) files.push(p); } };
walk(SRC);
const out = new Map(); // text -> count
const ATTRS = new Set(['placeholder', 'title', 'aria-label', 'label', 'description', 'subtitle', 'actionText', 'emptyMessage', 'hint', 'header', 'text', 'name', 'alt', 'tooltip', 'caption']);
const KEYS = new Set(['label', 'title', 'description', 'header', 'placeholder', 'name', 'text', 'hint', 'message', 'emptyMessage', 'subtitle', 'help']);
const good = (s) => {
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length < 2 || s.length > 160) return null;
  if (!/[A-Za-z]{2}/.test(s)) return null;
  if (/^[a-z][a-zA-Z0-9]*$/.test(s) && !/^(admin|manager|staff)$/.test(s)) return null; // identifiers
  if (/^[a-z0-9_.\-/]+$/.test(s) && /[._/]/.test(s)) return null; // keys, paths
  if (/^(https?:|\/|#|data:|bg-|text-|flex|grid|px-|py-|w-|h-)/.test(s)) return null;
  if (/[{}<>=;]|=>|\$\{/.test(s)) return null;
  if (/^[A-Z0-9_]+$/.test(s) && s.length > 3) return null; // CONSTANTS
  return s;
};
const add = (s) => { const g = good(s); if (g) out.set(g, (out.get(g) || 0) + 1); };
const visit = (node, parent, key) => {
  if (!node || typeof node.type !== 'string') return;
  switch (node.type) {
    case 'JSXText': add(node.value); break;
    case 'JSXAttribute': {
      const n = node.name && node.name.name;
      if (ATTRS.has(n) && node.value) {
        if (node.value.type === 'StringLiteral') add(node.value.value);
        else if (node.value.type === 'JSXExpressionContainer' && node.value.expression.type === 'StringLiteral') add(node.value.expression.value);
        else if (node.value.type === 'JSXExpressionContainer' && node.value.expression.type === 'TemplateLiteral' && node.value.expression.expressions.length === 0) add(node.value.expression.quasis[0].value.cooked);
      }
      break;
    }
    case 'ObjectProperty': {
      const k = node.key && (node.key.name || node.key.value);
      if (KEYS.has(k) && node.value.type === 'StringLiteral') add(node.value.value);
      break;
    }
    case 'CallExpression': {
      const c = node.callee;
      const name = c.type === 'MemberExpression' ? `${c.object.name}.${c.property.name}` : c.name;
      if (/^toast(\.(success|error|info|loading))?$/.test(name) || name === 'confirm' || name === 'window.confirm' || name === 'alert') {
        const a = node.arguments[0];
        if (a && a.type === 'StringLiteral') add(a.value);

      }
      break;
    }
    case 'ConditionalExpression':
    case 'LogicalExpression':
      // {x ? 'Edit Customer' : 'Add Customer'} inside JSX
      for (const side of [node.consequent, node.alternate, node.right]) if (side && side.type === 'StringLiteral' && parent && /JSX/.test(parent.type)) add(side.value);
      break;
    default:
  }
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((x) => visit(x, node, k));
    else if (v && typeof v.type === 'string') visit(v, node, k);
  }
};
for (const f of files) {
  const code = fs.readFileSync(f, 'utf8');
  let ast;
  try { ast = parser.parse(code, { sourceType: 'module', plugins: ['jsx'] }); } catch (e) { console.error('skip', f, e.message); continue; }
  visit(ast.program, null, null);
}
// English values of the existing t() dictionary
const en = fs.readFileSync(path.join(SRC, 'locales/en.js'), 'utf8');
for (const m of en.matchAll(/:\s*'((?:[^'\\]|\\.)*)'/g)) add(m[1].replace(/\\'/g, "'"));
const file = path.join(__dirname, 'strings.json');
const known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const fresh = [...out.keys()].filter((s) => !known.includes(s) && !/^[a-z]+(-[a-z0-9]+)+$/.test(s) && !/^[a-z_]+$/.test(s)).sort((a, b) => a.localeCompare(b));
const list = [...known, ...fresh];
fs.writeFileSync(file, JSON.stringify(list, null, 0));
fs.writeFileSync(path.join(__dirname, 'new-strings.txt'), fresh.map((s) => `${list.indexOf(s)}\t${s}`).join('\n'));
console.log(`${list.length} texts, ${fresh.length} new (see new-strings.txt)`);
