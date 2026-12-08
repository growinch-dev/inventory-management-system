import { Children } from 'react';

/**
 * A titled part of a form. Several fields as children are laid out in a grid (columns);
 * one child (a block with its own layout) gets the full width.
 * icon / action: shown beside the title (action = e.g. an "Add" button).
 */
const FormSection = ({
  title,
  description,
  children,
  columns = 2,
  className = '',
  icon: Icon,
  action,
}) => {
  const gridCols = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 md:grid-cols-2',
    3: 'grid-cols-1 md:grid-cols-3',
    4: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-4',
  };
  const single = Children.toArray(children).filter(Boolean).length <= 1;

  return (
    <div className={`mb-8 ${className}`}>
      {(title || description || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon && (
              <span className="w-8 h-8 bg-primary-50 rounded-lg flex items-center justify-center flex-shrink-0">
                <Icon size={17} className="text-primary" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h3 className="text-lg font-semibold text-secondary">{title}</h3>}
              {description && <p className="text-sm text-gray-500 mt-1">{description}</p>}
            </div>
          </div>
          {action && <div className="flex-shrink-0">{action}</div>}
        </div>
      )}
      {single ? <div>{children}</div> : <div className={`grid ${gridCols[columns] || gridCols[2]} gap-4`}>{children}</div>}
    </div>
  );
};

// Form actions footer
const FormActions = ({
  children,
  align = 'right',
  className = '',
}) => {
  const alignClass = {
    left: 'justify-start',
    center: 'justify-center',
    right: 'justify-end',
    between: 'justify-between',
  };

  return (
    <div
      className={`
        flex items-center gap-3 pt-6 border-t border-gray-200 mt-8
        ${alignClass[align]}
        ${className}
      `}
    >
      {children}
    </div>
  );
};

FormSection.Actions = FormActions;

export default FormSection;
