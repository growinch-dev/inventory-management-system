// Organization logo helpers (stored as a small image data URL in tenant.settings.logo).

const MAX_SIDE = 400; // px - plenty for invoices and the sidebar
const MAX_FILE = 5 * 1024 * 1024; // what we accept from the user before shrinking

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('That file could not be read as an image.'));
  img.src = src;
});

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(new Error('Could not read the file.'));
  r.readAsDataURL(file);
});

/** Draws the image on a canvas (max MAX_SIDE px), returns a PNG data URL + size. */
const toPng = async (src, maxSide = MAX_SIDE) => {
  const img = await loadImage(src);
  const w0 = img.naturalWidth || img.width || maxSide;
  const h0 = img.naturalHeight || img.height || maxSide;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(img, 0, 0, w, h);
  return { dataUrl: canvas.toDataURL('image/png'), width: w, height: h };
};

/**
 * Validates and shrinks a logo the user picked (PNG, JPG, WEBP, SVG...).
 * Resolves with a PNG data URL small enough to store; rejects with a readable message.
 */
export async function readLogoFile(file) {
  if (!file) throw new Error('No file chosen.');
  if (!/^image\//.test(file.type)) throw new Error('Choose an image file (PNG, JPG, WEBP or SVG).');
  if (file.size > MAX_FILE) throw new Error('The image is larger than 5 MB. Choose a smaller one.');
  const { dataUrl } = await toPng(await readAsDataUrl(file));
  if (dataUrl.length > 650 * 1024) {
    // very detailed image: shrink further
    return (await toPng(dataUrl, 240)).dataUrl;
  }
  return dataUrl;
}

/** Logo ready for jsPDF.addImage: { dataUrl, width, height } or null when there is no (usable) logo. */
export async function logoForPdf(logo) {
  if (!logo || typeof logo !== 'string') return null;
  try {
    return await toPng(logo, 300);
  } catch {
    return null;
  }
}
