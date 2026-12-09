// Shows the whole app in the chosen language.
// Every text the screens render (labels, buttons, headings, menus, table headers, statuses, messages,
// placeholders, tooltips) is looked up in the language's dictionary (English text -> translation)
// and replaced on screen. Only exact matches of known app texts are replaced, so what users type
// (product and customer names, numbers, notes) is never changed. Switching back to English restores
// the original texts. Anything inside an element with translate="no" is left alone.

const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'NOSCRIPT']);

let dict = null;
let lower = null; // same dictionary with lower-case keys (statuses like "delivered", roles like "admin")
let observer = null;
let applying = false;

const norm = (s) => s.replace(/\s+/g, ' ').trim();

/** Translation of one text, or null. Keeps a trailing ':' '*' '...' or '…' that the dictionary may not have. */
export function lookup(text) {
  if (!dict || !text) return null;
  const key = norm(text);
  if (!key || !/[A-Za-z]/.test(key)) return null;
  const find = (k) => dict[k] || lower[k.toLowerCase()] || lower[k.toLowerCase().replace(/_/g, ' ')];
  const hit = find(key);
  if (hit) return hit;
  const m = key.match(/^(.*?)(\s*(?:[:*]+|\.\.\.|…))$/);
  if (m && m[1] && find(m[1])) return find(m[1]) + m[2];
  return null;
}

const skipped = (el) => {
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    if (SKIP_TAGS.has(e.tagName) || e.isContentEditable || e.getAttribute('translate') === 'no') return true;
  }
  return false;
};

function textNode(node) {
  const v = node.nodeValue;
  if (!v || v.length > 400) return;
  if (node.__giTr !== undefined && v === node.__giTr) return; // already ours
  const tr = lookup(v);
  if (!tr) return;
  if (skipped(node.parentElement)) return;
  const lead = v.match(/^\s*/)[0];
  const trail = v.match(/\s*$/)[0];
  node.__giOrig = v;
  node.__giTr = lead + tr + trail;
  node.nodeValue = node.__giTr;
}

function attrs(el) {
  // a text box's typed text is never touched, but its placeholder / title are app texts
  if (skipped(el.tagName === 'TEXTAREA' ? el.parentElement : el)) return;
  for (const a of ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const v = el.getAttribute(a);
    el.__giAttr = el.__giAttr || {};
    if (el.__giAttr[a] && el.__giAttr[a].tr === v) continue;
    const tr = lookup(v);
    if (!tr) continue;
    el.__giAttr[a] = { orig: v, tr };
    el.setAttribute(a, tr);
  }
}

function walk(root) {
  if (!root) return;
  if (root.nodeType === 3) { textNode(root); return; }
  if (root.nodeType !== 1 && root.nodeType !== 11) return;
  if (root.nodeType === 1) attrs(root);
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = tw.nextNode();
  while (n) {
    if (n.nodeType === 3) textNode(n); else attrs(n);
    n = tw.nextNode();
  }
}

function onMutations(list) {
  if (applying) return;
  applying = true;
  try {
    for (const m of list) {
      if (m.type === 'characterData') textNode(m.target);
      else if (m.type === 'attributes') attrs(m.target);
      else m.addedNodes.forEach(walk);
    }
  } finally { applying = false; }
}

/** Puts every translated text back to English. */
function restore() {
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n = tw.nextNode();
  while (n) {
    if (n.nodeType === 3 && n.__giOrig !== undefined && n.nodeValue === n.__giTr) n.nodeValue = n.__giOrig;
    if (n.nodeType === 1 && n.__giAttr) {
      for (const [a, { orig, tr }] of Object.entries(n.__giAttr)) if (n.getAttribute(a) === tr) n.setAttribute(a, orig);
      n.__giAttr = undefined;
    }
    if (n.nodeType === 3) { n.__giOrig = undefined; n.__giTr = undefined; }
    n = tw.nextNode();
  }
}

/** Start showing the app with this dictionary (null = English). */
export function setDictionary(next) {
  if (observer) { observer.disconnect(); observer = null; }
  if (dict) restore();
  dict = next && Object.keys(next).length ? next : null;
  lower = dict ? Object.fromEntries(Object.entries(dict).reverse().map(([k, v]) => [k.toLowerCase(), v])) : null;
  if (!dict || typeof document === 'undefined') return;
  applying = true;
  try { walk(document.body); } finally { applying = false; }
  observer = new MutationObserver(onMutations);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/** For code: the translation of an English text (or the text itself). */
export const translateText = (text) => lookup(text) || text;
