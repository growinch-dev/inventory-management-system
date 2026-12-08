import { useRef, useState } from 'react';
import { Download, Upload, FileSpreadsheet, CheckCircle2, AlertTriangle, XCircle, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import { Modal, Button } from './ui';
import { IMPORT_TEMPLATES } from '../utils/importTemplates';

import { loc } from '../utils/country';
// ExcelJS is large; load it only when someone actually imports/downloads.
const loadExcel = () => import('exceljs').then((m) => m.default || m);

const DATA_SHEET = 'Data';
const MAX_ROWS = 2000;

// ---------- template download --------------------------------------------
async function downloadTemplate(moduleKey) {
  const tpl = IMPORT_TEMPLATES[moduleKey];
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GrowInch';

  // Sheet 1: the one users fill in — headers only, with drop-downs & formats.
  const ws = wb.addWorksheet(DATA_SHEET, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = tpl.columns.map((c) => ({
    header: c.required ? `${c.header} *` : c.header,
    key: c.key,
    width: Math.max(14, Math.min(40, c.header.length + 6, String(c.example ?? '').length + 4)),
  }));
  const head = ws.getRow(1);
  head.height = 22;
  tpl.columns.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.required ? 'FF4F46E5' : 'FF64748B' } };
    cell.alignment = { vertical: 'middle' };
    if (c.help) cell.note = c.help;
    const col = ws.getColumn(i + 1);
    if (c.text) col.numFmt = '@';
    if (c.date) col.numFmt = 'dd/mm/yyyy';
    if (c.options) {
      const letter = col.letter;
      ws.dataValidations.add(`${letter}2:${letter}${MAX_ROWS + 1}`, {
        type: 'list',
        allowBlank: !c.required,
        formulae: [`"${c.options.join(',')}"`],
        showErrorMessage: true,
        errorTitle: 'Not in list',
        error: `Choose one of: ${c.options.join(', ')}`,
      });
    }
  });

  // Sheet 2: how to fill it, with an example row.
  const info = wb.addWorksheet('Instructions');
  info.columns = [
    { header: 'Column', key: 'col', width: 26 },
    { header: 'Required?', key: 'req', width: 11 },
    { header: 'Allowed values / format', key: 'fmt', width: 48 },
    { header: 'Example', key: 'ex', width: 34 },
    { header: 'Notes', key: 'help', width: 48 },
  ];
  info.getRow(1).font = { bold: true };
  tpl.columns.forEach((c) => {
    info.addRow({
      col: c.header,
      req: c.required ? 'Yes' : 'No',
      fmt: c.options ? c.options.join(', ') : c.date ? 'Date: DD/MM/YYYY' : c.number ? 'Number' : 'Text',
      ex: c.example ?? '',
      help: c.help || '',
    });
  });
  info.addRow({});
  [
    `How to import ${tpl.title}:`,
    `1. Fill your data in the "${DATA_SHEET}" sheet, one record per row, starting from row 2.`,
    '2. Columns marked * are required. Do not rename or move the header row.',
    '3. Save the file (.xlsx), then click Import → choose this file.',
    '4. You will see a preview and any errors before anything is saved.',
  ].forEach((line, i) => { const r = info.addRow({ col: line }); if (i === 0) r.font = { bold: true }; });

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${tpl.title.replace(/\s+/g, '_')}_Import_Template.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------- file reading ---------------------------------------------------
const normHeader = (h) => String(h ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

// ExcelJS cell values can be rich text, hyperlinks, formulas, dates…
const cellValue = (v) => {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.text !== undefined) return v.text;
    if (v.result !== undefined) return cellValue(v.result);
    if (v.error) return '';
  }
  return v;
};

// Minimal RFC-4180 CSV parser (quoted fields, commas/newlines inside quotes).
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function readFile(file, tpl) {
  let matrix; // array of arrays, first row = headers
  if (/\.csv$/i.test(file.name)) {
    matrix = parseCsv((await file.text()).replace(/^﻿/, ''));
  } else {
    const ExcelJS = await loadExcel();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.getWorksheet(DATA_SHEET) || wb.worksheets.find((s) => s.name !== 'Instructions') || wb.worksheets[0];
    if (!ws) throw new Error('The file has no sheets');
    matrix = [];
    ws.eachRow({ includeEmpty: true }, (r, rowNumber) => {
      const vals = [];
      for (let c = 1; c <= ws.columnCount; c++) vals.push(cellValue(r.getCell(c).value));
      matrix[rowNumber - 1] = vals;
    });
    for (let i = 0; i < matrix.length; i++) if (!matrix[i]) matrix[i] = [];
  }
  if (!matrix.length) throw new Error('The file is empty');

  // Match each header to a template column (by header text or key).
  const headers = matrix[0].map(normHeader);
  const colIndex = {};
  tpl.columns.forEach((c) => {
    const i = headers.findIndex((h) => h === normHeader(c.header) || h === c.key.toLowerCase());
    if (i >= 0) colIndex[c.key] = i;
  });
  const missingCols = tpl.columns.filter((c) => c.required && colIndex[c.key] === undefined).map((c) => c.header);
  if (missingCols.length) {
    throw new Error(`Missing column(s): ${missingCols.join(', ')}. Please use the downloaded template.`);
  }

  const rows = [];
  for (let r = 1; r < matrix.length; r++) {
    const src = matrix[r] || [];
    const row = { __row: r + 1 };
    let any = false;
    tpl.columns.forEach((c) => {
      if (colIndex[c.key] === undefined) return;
      let v = src[colIndex[c.key]];
      if (typeof v === 'string') v = v.trim();
      if (v !== '' && v !== undefined && v !== null) any = true;
      row[c.key] = v instanceof Date ? v.toISOString() : v ?? '';
    });
    if (any) rows.push(row); // skip completely empty rows
  }
  return rows;
}

const display = (v) => {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleDateString(loc());
  return String(v);
};

// ---------- component -----------------------------------------------------
/**
 * <ImportModal module="customers" isOpen onClose onImported />
 * module must be a key of IMPORT_TEMPLATES (and of the backend's MODULES).
 */
const ImportModal = ({ module: moduleKey, isOpen, onClose, onImported }) => {
  const tpl = IMPORT_TEMPLATES[moduleKey];
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [result, setResult] = useState(null);
  const changedRef = useRef(false); // any rows saved since the window opened

  if (!tpl) return null;

  const reset = () => {
    setFile(null);
    setRows([]);
    setResult(null);
    if (inputRef.current) inputRef.current.value = '';
  };
  // Refresh the page's list only when the window closes: some pages show a
  // full-page spinner while reloading, which would hide the results here.
  const close = () => {
    const changed = changedRef.current;
    changedRef.current = false;
    reset();
    onClose();
    if (changed) onImported?.();
  };

  const rowProblems = (row) =>
    tpl.columns.filter((c) => c.required && (row[c.key] === '' || row[c.key] === undefined)).map((c) => `${c.header} is empty`);
  const invalidCount = rows.filter((r) => rowProblems(r).length).length;

  const handleFile = async (f) => {
    if (!f) return;
    if (!/\.(xlsx|csv)$/i.test(f.name)) { toast.error('Please choose an .xlsx or .csv file'); return; }
    setResult(null);
    setFile(f);
    setReading(true);
    try {
      const parsed = await readFile(f, tpl);
      if (!parsed.length) toast.error('No data rows found under the header row');
      if (parsed.length > MAX_ROWS) toast.error(`Too many rows (${parsed.length}). Please import at most ${MAX_ROWS} at a time.`);
      setRows(parsed);
    } catch (e) {
      toast.error(e.message || 'Could not read the file');
      setRows([]);
      setFile(null);
    } finally {
      setReading(false);
    }
  };

  const handleDownload = async () => {
    try {
      setDownloading(true);
      await downloadTemplate(moduleKey);
    } catch (e) {
      toast.error('Could not create the template');
    } finally {
      setDownloading(false);
    }
  };

  const handleImport = async () => {
    try {
      setImporting(true);
      const res = await api.post(`/import/${moduleKey}`, { rows });
      const r = res.data.data;
      setResult(r);
      if (r.created + r.updated > 0) {
        changedRef.current = true;
        toast.success(`${r.created + r.updated} ${tpl.title.toLowerCase()} saved`);
      }
      if (r.failed.length) toast.error(`${r.failed.length} row(s) could not be imported`);
    } catch (e) {
      toast.error(e.response?.data?.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const previewCols = tpl.columns.slice(0, 6);

  return (
    <Modal isOpen={isOpen} onClose={close} title={`Import ${tpl.title}`} description="Add many records at once from Excel" size="xl">
      <div className="space-y-5">
        {/* Step 1 */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-lg border border-secondary-200 p-4">
          <div className="flex-1">
            <p className="text-sm font-semibold text-secondary">1. Download the template</p>
            <p className="text-xs text-secondary-500 mt-0.5">
              Excel file with the right columns (<span className="font-medium">*</span> = required), drop-down lists and an Instructions sheet.
            </p>
          </div>
          <Button variant="secondary" icon={Download} onClick={handleDownload} disabled={downloading}>
            {downloading ? 'Preparing…' : 'Download template'}
          </Button>
        </div>

        {/* Step 2 */}
        <div className="rounded-lg border border-secondary-200 p-4">
          <p className="text-sm font-semibold text-secondary">2. Fill it in and upload</p>
          <label
            className="mt-3 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-secondary-200 bg-secondary-50 px-4 py-6 text-center cursor-pointer hover:border-primary hover:bg-primary-50/40 transition-colors"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
          >
            <FileSpreadsheet className="text-primary" size={28} />
            {file ? (
              <span className="text-sm text-secondary">
                <span className="font-medium">{file.name}</span>
                {reading ? ' — reading…' : ` — ${rows.length} row${rows.length === 1 ? '' : 's'} found`}
              </span>
            ) : (
              <span className="text-sm text-secondary-600">Click to choose a file, or drag it here (.xlsx or .csv)</span>
            )}
            <input ref={inputRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => handleFile(e.target.files?.[0])} />
          </label>
        </div>

        {/* Step 3: preview */}
        {rows.length > 0 && !result && (
          <div className="rounded-lg border border-secondary-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-secondary">3. Check and import</p>
              <p className="text-xs text-secondary-500">
                Showing {Math.min(rows.length, 20)} of {rows.length}
                {invalidCount > 0 && <span className="text-danger font-medium"> • {invalidCount} with missing required values</span>}
              </p>
            </div>
            <div className="mt-3 overflow-x-auto max-h-72 border border-secondary-100 rounded-md">
              <table className="w-full min-w-[640px] text-xs">
                <thead className="bg-secondary-50 sticky top-0">
                  <tr>
                    <th className="px-2 py-2 text-left font-semibold text-secondary-500">Row</th>
                    {previewCols.map((c) => (
                      <th key={c.key} className="px-2 py-2 text-left font-semibold text-secondary-500 whitespace-nowrap">
                        {c.header}{c.required ? ' *' : ''}
                      </th>
                    ))}
                    <th className="px-2 py-2 text-left font-semibold text-secondary-500">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-secondary-100">
                  {rows.slice(0, 20).map((r) => {
                    const problems = rowProblems(r);
                    return (
                      <tr key={r.__row} className={problems.length ? 'bg-danger-light/40' : ''}>
                        <td className="px-2 py-1.5 text-secondary-400">{r.__row}</td>
                        {previewCols.map((c) => (
                          <td key={c.key} className="px-2 py-1.5 text-secondary-700 max-w-[180px] truncate" title={display(r[c.key])}>
                            {display(r[c.key])}
                          </td>
                        ))}
                        <td className="px-2 py-1.5">
                          {problems.length ? (
                            <span className="text-danger" title={problems.join(', ')}>{problems[0]}</span>
                          ) : (
                            <span className="text-success">OK</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-secondary-500">
              Rows with an existing {moduleKey === 'products' || moduleKey === 'raw-materials' ? 'SKU' : moduleKey === 'warehouses' ? 'code' : 'name'} update that record; other rows are added as new.
              {['expenses', 'investments', 'salaries'].includes(moduleKey) && ' Every row is added as a new entry.'}
            </p>
          </div>
        )}

        {/* Result */}
        {result && (
          <div className="rounded-lg border border-secondary-200 p-4 space-y-3">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-md bg-success-light p-3">
                <CheckCircle2 className="mx-auto text-success" size={20} />
                <p className="text-lg font-bold text-secondary mt-1">{result.created}</p>
                <p className="text-xs text-secondary-600">Added</p>
              </div>
              <div className="rounded-md bg-info-light p-3">
                <RotateCcw className="mx-auto text-info" size={20} />
                <p className="text-lg font-bold text-secondary mt-1">{result.updated}</p>
                <p className="text-xs text-secondary-600">Updated</p>
              </div>
              <div className={`rounded-md p-3 ${result.failed.length ? 'bg-danger-light' : 'bg-secondary-50'}`}>
                <XCircle className={`mx-auto ${result.failed.length ? 'text-danger' : 'text-secondary-400'}`} size={20} />
                <p className="text-lg font-bold text-secondary mt-1">{result.failed.length}</p>
                <p className="text-xs text-secondary-600">Failed</p>
              </div>
            </div>
            {result.categoriesCreated > 0 && (
              <p className="text-xs text-secondary-600">{result.categoriesCreated} new categor{result.categoriesCreated === 1 ? 'y was' : 'ies were'} created.</p>
            )}
            {result.failed.length > 0 && (
              <div>
                <p className="flex items-center gap-1.5 text-sm font-medium text-danger">
                  <AlertTriangle size={15} /> Fix these rows in your file and import it again:
                </p>
                <ul className="mt-2 max-h-48 overflow-y-auto divide-y divide-secondary-100 rounded-md border border-secondary-100 text-xs">
                  {result.failed.map((f) => (
                    <li key={f.row} className="px-3 py-2"><span className="font-semibold text-secondary">Row {f.row}:</span> <span className="text-secondary-600">{f.message}</span></li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-1">
          {result ? (
            <>
              <Button variant="secondary" onClick={reset}>Import another file</Button>
              <Button onClick={close}>Done</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button icon={Upload} onClick={handleImport} disabled={!rows.length || rows.length > MAX_ROWS || importing || reading}>
                {importing ? 'Importing…' : rows.length ? `Import ${rows.length} row${rows.length === 1 ? '' : 's'}` : 'Import'}
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};

/** Header button + modal in one: <ImportButton module="customers" onImported={refresh} /> */
export const ImportButton = ({ module: moduleKey, onImported, label = 'Import' }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" icon={Upload} onClick={() => setOpen(true)}>{label}</Button>
      <ImportModal module={moduleKey} isOpen={open} onClose={() => setOpen(false)} onImported={onImported} />
    </>
  );
};

export default ImportModal;
