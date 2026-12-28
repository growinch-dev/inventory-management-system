import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  QrCode,
  Barcode,
  Printer,
  Package,
  Search,
  X,
  Plus,
  Minus,
  Download,
  Settings,
  Grid3X3,
  LayoutGrid,
} from 'lucide-react';
import { productsAPI } from '../services/api';
import toast from 'react-hot-toast';
import {
  PageHeader,
  Card,
  Button,
  Badge,
  Input,
  Select,
  LoadingSpinner,
  EmptyState,
} from '../components/ui';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';
import jsPDF from 'jspdf';
import { useLanguage } from '../context/LanguageContext';

import { curPdf, country, loc, price } from '../utils/country';
import { escapeHtml } from '../utils/html';
import { A4_COLUMNS, A4_ROWS, layoutLabel, ptToMm } from '../utils/labelLayout';

const LabelGenerator = () => {
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [searching, setSearching] = useState(false);
  const [initialProductLoaded, setInitialProductLoaded] = useState(false);

  // Label size presets
  const LABEL_SIZES = [
    { value: 'small', label: t('labels.small') + ' (38x25mm)', width: 38, height: 25 },
    { value: 'medium', label: t('labels.medium') + ' (50x30mm)', width: 50, height: 30 },
    { value: 'large', label: t('labels.large') + ' (100x50mm)', width: 100, height: 50 },
    { value: 'a4_sheet', label: t('labels.a4Sheet') + ' (30 labels)', width: 70, height: 29.7, padX: 5, padY: 3 }, // most printers cannot print at the paper's edge
  ];

  // Code types
  const CODE_TYPES = [
    { value: 'qrcode', label: t('labels.qrCode'), icon: QrCode },
    { value: 'barcode', label: t('labels.barcode'), icon: Barcode },
    { value: 'both', label: t('labels.both'), icon: Grid3X3 },
  ];
  const [generating, setGenerating] = useState(false);

  // Label settings
  const [codeType, setCodeType] = useState('qrcode');
  const [labelSize, setLabelSize] = useState('medium');
  const [showPrice, setShowPrice] = useState(true);
  const [showSku, setShowSku] = useState(true);
  const [showName, setShowName] = useState(true);

  // Preview
  const [previewLabels, setPreviewLabels] = useState([]);

  // Load product from URL query parameter
  useEffect(() => {
    const productId = searchParams.get('product');
    if (productId && !initialProductLoaded) {
      loadProductById(productId);
    }
  }, [searchParams, initialProductLoaded]);

  const loadProductById = async (productId) => {
    try {
      const response = await productsAPI.getOne(productId);
      if (response.data?.data) {
        const product = response.data.data;
        // Check if product is not already added
        if (!selectedProducts.find(p => p._id === product._id)) {
          setSelectedProducts([{ ...product, labelQty: 4 }]);
        }
        setInitialProductLoaded(true);
      }
    } catch (error) {
      console.error('Failed to load product:', error);
      toast.error('Failed to load product');
    }
  };

  useEffect(() => {
    if (searchTerm.length >= 2) {
      searchProducts();
    } else {
      setSearchResults([]);
    }
  }, [searchTerm]);

  useEffect(() => {
    let stale = false; // a newer choice replaces this one
    (async () => {
      setGenerating(true);
      const labels = await generateLabels();
      if (stale) return;
      setPreviewLabels(labels);
      setGenerating(false);
    })();
    return () => { stale = true; };
  }, [selectedProducts, codeType]);

  const searchProducts = async () => {
    try {
      setSearching(true);
      const response = await productsAPI.getAll({ search: searchTerm, limit: 20 });
      setSearchResults(response.data.data || []);
    } catch (error) {
      console.error('Search failed:', error);
    } finally {
      setSearching(false);
    }
  };

  const addProduct = (product) => {
    if (selectedProducts.find(p => p._id === product._id)) {
      toast.error('Product already added');
      return;
    }
    setSelectedProducts([...selectedProducts, { ...product, labelQty: 4 }]);
    setSearchTerm('');
    setSearchResults([]);
  };

  const removeProduct = (productId) => {
    setSelectedProducts(selectedProducts.filter(p => p._id !== productId));
  };

  const updateLabelQty = (productId, qty) => {
    setSelectedProducts(selectedProducts.map(p =>
      p._id === productId ? { ...p, labelQty: Math.max(1, qty) } : p
    ));
  };

  const generateLabels = async () => {
    const labels = [];
    for (const product of selectedProducts) {
      const label = { product, qrCode: null, barcode: null };
      try {
        if (codeType === 'qrcode' || codeType === 'both') {
          const qrData = JSON.stringify({ type: 'PRODUCT', id: product._id, sku: product.sku });
          label.qrCode = await QRCode.toDataURL(qrData, {
            width: 300,
            margin: 1,
            color: { dark: '#000000', light: '#ffffff' },
          });
        }
        if (codeType === 'barcode' || codeType === 'both') {
          const canvas = document.createElement('canvas');
          JsBarcode(canvas, product.sku, { format: 'CODE128', width: 2, height: 40, displayValue: false, margin: 0, marginLeft: 20, marginRight: 20 });
          label.barcode = canvas.toDataURL();
        }
      } catch (error) {
        console.error('Code generation failed:', error);
        toast.error(`Cannot make a code for ${product.sku}`, { id: `label-code-${product._id}` });
        continue; // never print a label without its code
      }
      for (let i = 0; i < product.labelQty; i++) labels.push(label);
    }
    return labels;
  };

  const sizeConfig = LABEL_SIZES.find((s) => s.value === labelSize);
  const isSheet = labelSize === 'a4_sheet';
  const partsOf = (label) => layoutLabel(sizeConfig, {
    name: showName, sku: showSku, price: showPrice, qr: Boolean(label.qrCode), barcode: Boolean(label.barcode),
  });
  const textOf = (label, kind) => ({
    name: label.product.name,
    sku: label.product.sku,
    price: price(label.product.unitPrice),
  }[kind]);

  const handlePrint = () => {
    if (previewLabels.length === 0) {
      toast.error('No labels to print');
      return;
    }

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error('Allow pop-ups for this site to print labels');
      return;
    }

    // Product names and SKUs are typed by users: always escaped, never HTML
    const labelHtml = (label) => `<div class="label">${partsOf(label).map((part) => {
      const box = `left:${part.x}mm;top:${part.y}mm;width:${part.w}mm;height:${part.h}mm;`;
      if (part.kind === 'qr') return `<img src="${label.qrCode}" style="${box}">`;
      if (part.kind === 'barcode') return `<img src="${label.barcode}" style="${box}">`;
      return `<div class="${part.kind}" dir="auto" style="${box}font-size:${part.pt}pt;line-height:${part.h}mm;">${escapeHtml(textOf(label, part.kind))}</div>`;
    }).join('')}</div>`;

    const perPage = isSheet ? A4_COLUMNS * A4_ROWS : previewLabels.length;
    const pages = [];
    for (let i = 0; i < previewLabels.length; i += perPage) {
      pages.push(`<div class="page">${previewLabels.slice(i, i + perPage).map(labelHtml).join('')}</div>`);
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Print Labels</title>
        <style>
          @page { size: ${isSheet ? 'A4 portrait' : 'auto'}; margin: ${isSheet ? '0' : '5mm'}; }
          body { margin: 0; font-family: Arial, sans-serif; }
          .page { display: flex; flex-wrap: wrap; align-content: flex-start; gap: ${isSheet ? '0' : '2mm'}; }
          ${isSheet ? '.page { width: 210mm; height: 296.5mm; overflow: hidden; } .page + .page { break-before: page; }' : ''}
          .label { position: relative; flex: none; box-sizing: border-box; width: ${sizeConfig.width}mm; height: ${sizeConfig.height}mm; outline: 1px dashed #ccc; outline-offset: -1px; overflow: hidden; break-inside: avoid; }
          .label > * { position: absolute; }
          .label > div { text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
          .name, .price { font-weight: bold; }
          .sku { font-family: monospace; }
          @media print { .label { outline: none; } }
        </style>
      </head>
      <body>${pages.join('')}</body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 500);
  };

  const handleDownloadPDF = async () => {
    if (previewLabels.length === 0) {
      toast.error('No labels to download');
      return;
    }

    try {
      const { width, height } = sizeConfig;
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      const margin = isSheet ? 0 : 10;
      const gap = isSheet ? 0 : 5;
      const columns = isSheet ? A4_COLUMNS : Math.floor((pageWidth - 2 * margin + gap) / (width + gap));
      const rows = isSheet ? A4_ROWS : Math.floor((pageHeight - 2 * margin + gap) / (height + gap));
      const startX = (pageWidth - (columns * width + (columns - 1) * gap)) / 2;
      const decimals = country().decimals ?? 2;

      // The end of a long name is left out, so it stays inside the label
      const fit = (text, maxWidth) => {
        if (pdf.getTextWidth(text) <= maxWidth) return text;
        let short = text;
        while (short && pdf.getTextWidth(`${short}...`) > maxWidth) short = short.slice(0, -1);
        return `${short}...`;
      };

      previewLabels.forEach((label, index) => {
        const position = index % (columns * rows);
        if (index > 0 && position === 0) pdf.addPage();
        const x = startX + (position % columns) * (width + gap);
        const y = margin + Math.floor(position / columns) * (height + gap);

        pdf.setDrawColor(200);
        pdf.setLineWidth(0.1);
        pdf.rect(x, y, width, height);

        for (const part of partsOf(label)) {
          if (part.kind === 'qr' || part.kind === 'barcode') {
            pdf.addImage(part.kind === 'qr' ? label.qrCode : label.barcode, 'PNG', x + part.x, y + part.y, part.w, part.h);
            continue;
          }
          pdf.setFont(part.kind === 'sku' ? 'courier' : 'helvetica', part.kind === 'sku' ? 'normal' : 'bold');
          pdf.setFontSize(part.pt);
          const text = part.kind === 'price'
            ? curPdf() + Number(label.product.unitPrice || 0).toLocaleString(loc(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
            : String(textOf(label, part.kind) || '');
          pdf.text(fit(text, part.w), x + width / 2, y + part.y + part.h / 2, { align: 'center', baseline: 'middle' });
        }
      });

      const productNames = selectedProducts.map(p => p.sku).join('_').slice(0, 80);
      pdf.save(`labels_${productNames}_${new Date().toISOString().split('T')[0]}.pdf`);
      toast.success('PDF downloaded successfully');
    } catch (error) {
      console.error('PDF generation failed:', error);
      toast.error('Failed to generate PDF');
    }
  };

  const getTotalLabels = () => {
    return selectedProducts.reduce((sum, p) => sum + p.labelQty, 0);
  };

  const currentCodeType = CODE_TYPES.find(c => c.value === codeType);
  const CodeIcon = currentCodeType?.icon || QrCode;

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-fade-in">
      {/* Header */}
      <PageHeader
        title={t('labels.title')}
        subtitle={t('labels.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 px-4 py-2.5 bg-blue-50 text-blue-700 rounded-lg font-medium text-sm">
              <CodeIcon size={16} />
              {getTotalLabels()} {t('labels.labelQty').toLowerCase()}
            </div>
            <Button
              onClick={handlePrint}
              icon={Printer}
              disabled={previewLabels.length === 0}
            >
              {t('labels.printLabels')}
            </Button>
          </div>
        }
      />

      {/* Top Row - Settings and Search */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Code Type */}
        <Card padding="md">
          <Select
            label={t('labels.codeType')}
            value={codeType}
            onChange={(e) => setCodeType(e.target.value)}
            placeholder=""
            options={CODE_TYPES.map(c => ({ value: c.value, label: c.label }))}
          />
        </Card>

        {/* Label Size */}
        <Card padding="md">
          <Select
            label="Label Size"
            value={labelSize}
            onChange={(e) => setLabelSize(e.target.value)}
            placeholder=""
            options={LABEL_SIZES.map(s => ({ value: s.value, label: s.label }))}
          />
        </Card>

        {/* Include Options */}
        <Card padding="md" className="md:col-span-2">
          <p className="text-sm font-medium text-secondary mb-3">Include on Label:</p>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showName}
                onChange={(e) => setShowName(e.target.checked)}
                className="w-4 h-4 rounded border-secondary-300 text-primary focus:ring-primary"
              />
              <span className="text-sm text-secondary">Product Name</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showSku}
                onChange={(e) => setShowSku(e.target.checked)}
                className="w-4 h-4 rounded border-secondary-300 text-primary focus:ring-primary"
              />
              <span className="text-sm text-secondary">SKU Code</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showPrice}
                onChange={(e) => setShowPrice(e.target.checked)}
                className="w-4 h-4 rounded border-secondary-300 text-primary focus:ring-primary"
              />
              <span className="text-sm text-secondary">Price</span>
            </label>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left Column - Product Selection */}
        <div className="space-y-6">
          {/* Search Products */}
          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Search size={18} className="text-primary" />
                Add Products
              </Card.Title>
            </Card.Header>
            <Card.Content>
              <div className="relative">
                <Input
                  placeholder="Search by name or SKU..."
                  aria-label="Search products to add"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pr-10"
                />
                {searching && (
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    <LoadingSpinner size="sm" />
                  </div>
                )}
              </div>

              {/* Search Results */}
              {searchResults.length > 0 && (
                <div className="mt-3 max-h-64 overflow-y-auto border border-secondary-200 rounded-lg divide-y divide-secondary-100">
                  {searchResults.map((product) => (
                    <button
                      key={product._id}
                      onClick={() => addProduct(product)}
                      aria-label={`Add ${product.name}`}
                      className="w-full flex items-center gap-3 p-3 hover:bg-secondary-50 transition-colors text-left"
                    >
                      <div className="w-10 h-10 bg-secondary-100 rounded-lg flex items-center justify-center flex-shrink-0">
                        {product.qrCode ? (
                          <img src={product.qrCode} alt="" className="w-8 h-8 rounded" />
                        ) : (
                          <Package size={20} className="text-secondary-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-secondary truncate">{product.name}</p>
                        <p className="text-xs text-secondary-500 font-mono">{product.sku}</p>
                      </div>
                      <Plus size={18} className="text-primary flex-shrink-0" />
                    </button>
                  ))}
                </div>
              )}

              {searchTerm.length >= 2 && searchResults.length === 0 && !searching && (
                <p className="text-sm text-secondary-500 text-center py-4">No products found</p>
              )}
            </Card.Content>
          </Card>

          {/* Selected Products */}
          <Card>
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <Package size={18} className="text-primary" />
                Selected Products
              </Card.Title>
              <Badge variant="default" size="sm">{selectedProducts.length}</Badge>
            </Card.Header>
            <Card.Content className="p-0">
              {selectedProducts.length > 0 ? (
                <ul className="divide-y divide-secondary-100 max-h-96 overflow-y-auto">
                  {selectedProducts.map((product) => (
                    <li key={product._id} className="p-4">
                      {/* Product Info Row */}
                      <div className="flex items-start gap-3 mb-3">
                        <div className="w-10 h-10 bg-secondary-100 rounded-lg flex items-center justify-center flex-shrink-0">
                          {product.qrCode ? (
                            <img src={product.qrCode} alt="" className="w-8 h-8 rounded" />
                          ) : (
                            <Package size={20} className="text-secondary-400" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-secondary truncate">{product.name}</p>
                          <p className="text-xs text-secondary-500 font-mono">{product.sku}</p>
                          <p className="text-xs text-primary font-medium mt-0.5">{price(product.unitPrice)}</p>
                        </div>
                        <button
                          onClick={() => removeProduct(product._id)}
                          aria-label={`Remove ${product.name}`}
                          className="w-7 h-7 rounded-lg bg-danger-light hover:bg-danger/20 text-danger flex items-center justify-center transition-colors"
                        >
                          <X size={14} />
                        </button>
                      </div>
                      {/* Quantity Controls */}
                      <div className="flex items-center justify-between bg-secondary-50 rounded-lg p-2">
                        <span className="text-xs text-secondary-500 ml-1">Label Qty:</span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => updateLabelQty(product._id, product.labelQty - 1)}
                            aria-label="One label less"
                            className="w-7 h-7 rounded-lg bg-white border border-secondary-200 hover:bg-secondary-100 flex items-center justify-center transition-colors"
                          >
                            <Minus size={14} />
                          </button>
                          <input
                            type="number"
                            value={product.labelQty}
                            aria-label={`Number of labels for ${product.name}`}
                            onChange={(e) => updateLabelQty(product._id, parseInt(e.target.value) || 1)}
                            className="w-12 text-center text-sm py-1 px-2 border border-secondary-200 rounded-lg bg-white"
                            min="1"
                          />
                          <button
                            onClick={() => updateLabelQty(product._id, product.labelQty + 1)}
                            aria-label="One label more"
                            className="w-7 h-7 rounded-lg bg-white border border-secondary-200 hover:bg-secondary-100 flex items-center justify-center transition-colors"
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-8 text-center">
                  <div className="w-16 h-16 bg-secondary-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                    <Package size={32} className="text-secondary-400" />
                  </div>
                  <p className="text-secondary-500 text-sm">Search and add products to generate labels</p>
                </div>
              )}
            </Card.Content>
          </Card>
        </div>

        {/* Right Column - Preview (larger) */}
        <div className="min-w-0 xl:col-span-2">
          <Card className="h-full">
            <Card.Header>
              <Card.Title className="flex items-center gap-2">
                <LayoutGrid size={18} className="text-primary" />
                Label Preview
              </Card.Title>
              {previewLabels.length > 0 && (
                <Badge variant="success" size="sm">{previewLabels.length} labels ready</Badge>
              )}
            </Card.Header>
            <Card.Content>
              {generating ? (
                <LoadingSpinner.Container className="h-96" text="Generating labels..." />
              ) : previewLabels.length > 0 ? (
                <div
                  className="flex flex-wrap content-start justify-center sm:justify-start gap-4 p-4 bg-secondary-50 rounded-xl min-h-96 max-h-[500px] overflow-y-auto"
                >
                  {previewLabels.map((label, index) => {
                    // Same layout as on paper; cqw = 1% of the label's width
                    const u = (mm) => `${(mm / sizeConfig.width) * 100}cqw`;
                    return (
                      <div
                        key={index}
                        data-label={labelSize}
                        className="relative flex-none max-w-full overflow-hidden bg-white shadow-sm outline outline-1 outline-secondary-200"
                        style={{ width: `${sizeConfig.width * 4}px`, aspectRatio: `${sizeConfig.width} / ${sizeConfig.height}`, containerType: 'inline-size' }}
                      >
                        {partsOf(label).map((part) => {
                          const box = { position: 'absolute', left: u(part.x), top: u(part.y), width: u(part.w), height: u(part.h) };
                          if (part.kind === 'qr') return <img key="qr" src={label.qrCode} alt="QR Code" style={box} />;
                          if (part.kind === 'barcode') return <img key="barcode" src={label.barcode} alt="Barcode" style={box} />;
                          return (
                            <div
                              key={part.kind}
                              dir="auto"
                              className={`truncate text-center text-black ${part.kind === 'sku' ? 'font-mono' : 'font-bold'}`}
                              style={{ ...box, fontSize: u(ptToMm(part.pt)), lineHeight: u(part.h) }}
                            >
                              {textOf(label, part.kind)}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  icon={QrCode}
                  title="No labels to preview"
                  description="Add products and configure settings to generate label previews"
                  className="h-96"
                />
              )}
            </Card.Content>

            {previewLabels.length > 0 && (
              <div className="p-4 border-t border-secondary-100 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-secondary-500">
                  {getTotalLabels()} labels • {sizeConfig.label}
                </div>
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="secondary"
                    icon={Download}
                    onClick={handleDownloadPDF}
                  >
                    Download PDF
                  </Button>
                  <Button
                    icon={Printer}
                    onClick={handlePrint}
                  >
                    Print All Labels
                  </Button>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default LabelGenerator;
