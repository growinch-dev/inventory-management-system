import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, MoveHorizontal } from 'lucide-react';

/** Sideways scroller for wide tables: fades the right edge and shows a hint while columns are hidden. */
const ScrollX = ({ children, className = '' }) => {
  const ref = useRef(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const check = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(check) : null;
    if (ro) { ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild); }
    window.addEventListener('resize', check);
    return () => { el.removeEventListener('scroll', check); if (ro) ro.disconnect(); window.removeEventListener('resize', check); };
  }, []);
  return (
    <div className={`relative ${className}`}>
      <div ref={ref} className="overflow-x-auto">{children}</div>
      {more && (
        <>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent" aria-hidden="true" />
          <p className="flex items-center justify-center gap-1.5 py-1.5 text-xs text-secondary-400 md:hidden" aria-hidden="true">
            <MoveHorizontal size={13} /> Swipe sideways for more columns
          </p>
        </>
      )}
    </div>
  );
};

const getPath = (obj, path) =>
  path ? String(path).split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), obj) : undefined;

// Render one cell for either column style used in the app:
//   { key, label, render: (row) => ... }
//   { header, accessorKey, cell: ({ row }) => ... }   (row.original = data)
const renderCell = (col, row, index) => {
  if (col.render) return col.render(row, index);
  if (col.cell) return col.cell({ row: { original: row, index }, getValue: () => getPath(row, col.accessorKey) });
  const value = getPath(row, col.key ?? col.accessorKey);
  return value === undefined || value === null || value === '' ? '-' : String(value);
};

/**
 * Two ways to use it:
 *  1. Composition: <Table><Table.Head>...</Table.Head><Table.Body>...</Table.Body></Table>
 *  2. Data-driven:  <Table columns={[...]} data={rows} loading emptyMessage onRowClick pagination />
 */
const Table = ({ children, className = '', columns, data, loading = false, emptyMessage = 'No records found', onRowClick, pagination, minWidth = 'min-w-[720px]' }) => {
  if (!columns) {
    return (
      <ScrollX className={className}>
        <table className={`w-full ${minWidth}`}>{children}</table>
      </ScrollX>
    );
  }

  const rows = Array.isArray(data) ? data : [];
  return (
    <div className={className}>
      <ScrollX>
        <table className="w-full min-w-[720px]">
          <thead className="bg-secondary-200/60">
            <tr>
              {columns.map((col, i) => (
                <th
                  key={col.key || col.accessorKey || i}
                  className={`px-4 py-3.5 text-xs font-semibold text-secondary-500 uppercase tracking-wider whitespace-nowrap first:rounded-tl-lg last:rounded-tr-lg ${
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  {col.label ?? col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-secondary-100">
            {loading ? (
              [...Array(5)].map((_, r) => (
                <tr key={r} className="bg-white">
                  {columns.map((_, c) => (
                    <td key={c} className="px-4 py-4">
                      <div className="h-4 rounded bg-secondary-100 animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr className="bg-white">
                <td colSpan={columns.length} className="px-4 py-12 text-center text-sm text-secondary-500">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row, r) => (
                <tr
                  key={row._id || r}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`bg-white hover:bg-secondary-50 transition-colors duration-150 ${onRowClick ? 'cursor-pointer' : ''}`}
                >
                  {columns.map((col, c) => (
                    <td
                      key={col.key || col.accessorKey || c}
                      className={`px-4 py-3.5 text-sm text-secondary-700 ${
                        col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                      onClick={col.key === 'actions' || col.id === 'actions' ? (e) => e.stopPropagation() : undefined}
                    >
                      {renderCell(col, row, r)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </ScrollX>
      {pagination && pagination.totalPages > 1 && (
        <TablePagination
          currentPage={pagination.currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.totalItems}
          itemsPerPage={pagination.itemsPerPage}
          onPageChange={pagination.onPageChange}
        />
      )}
    </div>
  );
};

const TableHead = ({ children, className = '' }) => (
  <thead className={`bg-secondary-200/60 ${className}`}>{children}</thead>
);

const TableBody = ({ children, className = '' }) => (
  <tbody className={`divide-y divide-secondary-100 ${className}`}>{children}</tbody>
);

const TableRow = ({ children, className = '', onClick, hover = true, selected = false }) => (
  <tr
    className={`
      bg-white
      ${hover ? 'hover:bg-secondary-50' : ''}
      ${selected ? 'bg-primary-50/50' : ''}
      ${onClick ? 'cursor-pointer' : ''}
      transition-colors duration-150
      ${className}
    `}
    onClick={onClick}
  >
    {children}
  </tr>
);

const TableHeader = ({ children, className = '', align = 'left', sortable = false, sorted = null }) => {
  const alignClass = {
    left: 'text-left',
    center: 'text-center',
    right: 'text-right',
  };

  return (
    <th
      className={`
        px-4 py-3.5 text-xs font-semibold text-secondary-500 uppercase tracking-wider
        first:rounded-tl-lg last:rounded-tr-lg
        ${sortable ? 'cursor-pointer hover:text-secondary-700 select-none' : ''}
        ${alignClass[align]}
        ${className}
      `}
    >
      <span className="inline-flex items-center gap-1.5">
        {children}
        {sortable && sorted !== null && (
          <span className="text-primary">{sorted === 'asc' ? '↑' : '↓'}</span>
        )}
      </span>
    </th>
  );
};

const TableCell = ({ children, className = '', align = 'left', truncate = false }) => {
  const alignClass = {
    left: 'text-left',
    center: 'text-center',
    right: 'text-right',
  };

  return (
    <td
      className={`
        px-4 py-4 text-sm text-secondary-700
        ${truncate ? 'max-w-[200px] truncate' : ''}
        ${alignClass[align]}
        ${className}
      `}
    >
      {children}
    </td>
  );
};

const TablePagination = ({
  currentPage,
  totalPages,
  totalItems,
  pageSize = 20,
  onPageChange,
  className = '',
  showFirstLast = true,
}) => {
  const startItem = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  const PaginationButton = ({ onClick, disabled, children, label }) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className="p-2 border border-secondary-200 rounded-lg bg-white hover:bg-secondary-50
                 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white
                 transition-all duration-150 text-secondary-600 hover:text-secondary
                 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1"
      aria-label={label}
    >
      {children}
    </button>
  );

  // Generate page numbers to show
  const getPageNumbers = () => {
    const pages = [];
    const showPages = 5;
    let start = Math.max(1, currentPage - Math.floor(showPages / 2));
    let end = Math.min(totalPages, start + showPages - 1);

    if (end - start + 1 < showPages) {
      start = Math.max(1, end - showPages + 1);
    }

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  };

  return (
    <div className={`flex flex-col sm:flex-row items-center justify-between gap-4 px-4 py-4 border-t border-secondary-100 bg-secondary-50/30 ${className}`}>
      <p className="text-sm text-secondary-500">
        {totalItems > 0 ? (
          <>
            {/* "1–20 / 135": reads the same in every language */}
            <span className="font-semibold text-secondary">{startItem}–{endItem}</span>
            {' / '}
            <span className="font-semibold text-secondary">{totalItems.toLocaleString()}</span>
          </>
        ) : (
          'No results'
        )}
      </p>

      {totalPages > 1 && (
        <div className="flex items-center gap-1.5">
          {showFirstLast && (
            <PaginationButton
              onClick={() => onPageChange(1)}
              disabled={currentPage === 1}
              label="First page"
            >
              <ChevronsLeft size={16} />
            </PaginationButton>
          )}

          <PaginationButton
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage === 1}
            label="Previous page"
          >
            <ChevronLeft size={16} />
          </PaginationButton>

          <div className="hidden sm:flex items-center gap-1">
            {getPageNumbers().map((page) => (
              <button
                key={page}
                onClick={() => onPageChange(page)}
                className={`
                  min-w-[36px] h-9 px-2 text-sm font-medium rounded-lg transition-all duration-150
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1
                  ${currentPage === page
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-secondary-600 hover:bg-secondary-100'
                  }
                `}
                aria-current={currentPage === page ? 'page' : undefined}
              >
                {page}
              </button>
            ))}
          </div>

          <span className="sm:hidden px-3 py-1.5 text-sm font-medium text-secondary bg-white border border-secondary-200 rounded-lg">
            {currentPage} / {totalPages}
          </span>

          <PaginationButton
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
            label="Next page"
          >
            <ChevronRight size={16} />
          </PaginationButton>

          {showFirstLast && (
            <PaginationButton
              onClick={() => onPageChange(totalPages)}
              disabled={currentPage === totalPages}
              label="Last page"
            >
              <ChevronsRight size={16} />
            </PaginationButton>
          )}
        </div>
      )}
    </div>
  );
};

Table.Head = TableHead;
Table.Body = TableBody;
Table.Row = TableRow;
Table.Header = TableHeader;
Table.Cell = TableCell;
Table.Pagination = TablePagination;

export { ScrollX };
export default Table;
