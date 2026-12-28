// One label layout in millimetres, shared by the preview, the print page and the PDF.
const PT = 0.3528; // 1 pt in mm
const GAP = 0.8;

/** A4 sheet: 3 x 10 labels of 70 x 29.7 mm, without space between them */
export const A4_COLUMNS = 3;
export const A4_ROWS = 10;

const fontsFor = (height) => {
  if (height <= 25) return { name: 6, sku: 5, price: 6 };
  if (height <= 30) return { name: 8, sku: 6, price: 8 };
  return { name: 12, sku: 9, price: 12 };
};

/** Places the parts that are switched on; returns [{ kind, x, y, w, h, pt? }] in mm from the label's top left. */
export const layoutLabel = ({ width, height, padX = 1.5, padY = 1.5 }, { name, sku, price, qr, barcode }) => {
  const pt = fontsFor(height);
  const line = (size) => size * PT * 1.2;
  const inner = width - 2 * padX;
  const texts = [name && pt.name, sku && pt.sku, price && pt.price].filter(Boolean);
  const room = height - 2 * padY - texts.reduce((sum, size) => sum + line(size) + GAP, 0);

  const codes = [];
  if (qr && barcode) {
    const q = Math.min(room, inner * 0.36);
    const b = Math.min(inner - q - 2, 60);
    const bh = Math.min(q, 18);
    const left = (width - q - 2 - b) / 2;
    codes.push({ kind: 'qr', x: left, w: q, h: q }, { kind: 'barcode', x: left + q + 2, w: b, h: bh });
  } else if (qr) {
    const q = Math.min(room, inner, 30);
    codes.push({ kind: 'qr', x: (width - q) / 2, w: q, h: q });
  } else if (barcode) {
    const b = Math.min(inner, 80);
    codes.push({ kind: 'barcode', x: (width - b) / 2, w: b, h: Math.min(room, 18) });
  }
  const codeHeight = Math.max(0, ...codes.map((c) => c.h));

  const used = texts.reduce((sum, size) => sum + line(size), 0) + codeHeight
    + GAP * Math.max(0, texts.length + (codes.length ? 1 : 0) - 1);
  let y = (height - used) / 2;
  const parts = [];
  const text = (kind, size) => {
    parts.push({ kind, x: padX, y, w: inner, h: line(size), pt: size });
    y += line(size) + GAP;
  };
  if (name) text('name', pt.name);
  if (codes.length) {
    codes.forEach((c) => parts.push({ ...c, y: y + (codeHeight - c.h) / 2 }));
    y += codeHeight + GAP;
  }
  if (sku) text('sku', pt.sku);
  if (price) text('price', pt.price);
  return parts;
};

export const ptToMm = (size) => size * PT;
