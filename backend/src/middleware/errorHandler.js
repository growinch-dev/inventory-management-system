/**
 * Centralized error handler.
 * Converts technical errors into user-friendly messages.
 */
const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;
  error.statusCode = err.statusCode || err.status;

  // Log error for dev (hide in production for security)
  if (process.env.NODE_ENV !== 'production') {
    console.error('Error:', err);
  } else {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.path}: ${err.message}`);
  }

  // Mongoose bad ObjectId
  if (err.name === 'CastError') {
    error.message = 'Resource not found';
    error.statusCode = 404;
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0];
    const fieldLabels = {
      email: 'email address',
      sku: 'SKU',
      name: 'name',
      slug: 'URL slug',
      barcode: 'barcode',
    };
    const label = fieldLabels[field] || field;
    error.message = `This ${label} is already in use. Please try another.`;
    error.statusCode = 400;
  }

  // Mongoose validation error - convert to user-friendly messages
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map((val) => {
      // Translate common validation messages
      const msg = val.message;

      // Tenant validation - this is a configuration issue, not user error
      if (msg.includes("Path 'tenant' is required") || msg.includes('tenant')) {
        return 'Your account is not associated with an organization. Please contact your administrator.';
      }

      // Field required errors
      if (msg.includes('is required')) {
        const field = msg.match(/`?(\w+)`? is required/)?.[1] || 'Field';
        const fieldLabels = {
          name: 'Name',
          email: 'Email',
          password: 'Password',
          quantity: 'Quantity',
          unitPrice: 'Unit price',
          customer: 'Customer',
          supplier: 'Supplier',
        };
        return `${fieldLabels[field] || field} is required`;
      }

      // Max length errors
      if (msg.includes('cannot exceed') || msg.includes('cannot be more than')) {
        return msg;
      }

      // Generic validation errors - sanitize technical details
      if (msg.includes('Path') && msg.includes('is required')) {
        const field = msg.match(/Path `?(\w+)`?/)?.[1] || 'field';
        return `${field.charAt(0).toUpperCase() + field.slice(1)} is required`;
      }

      return msg;
    });

    // Deduplicate messages about tenant (show only once)
    const uniqueMessages = [...new Set(messages)];
    const tenantMsg = uniqueMessages.find((m) => m.includes('organization'));
    if (tenantMsg) {
      error.message = tenantMsg;
      error.statusCode = 403; // Not authorized, not a validation error
      error.code = 'NO_ORGANIZATION';
    } else {
      error.message = uniqueMessages.join('. ');
      error.statusCode = 400;
    }
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    error.message = 'Your session is invalid. Please sign in again.';
    error.statusCode = 401;
  }

  if (err.name === 'TokenExpiredError') {
    error.message = 'Your session has expired. Please sign in again.';
    error.statusCode = 401;
  }

  // Generic server errors - hide technical details
  if (!error.statusCode || error.statusCode === 500) {
    error.statusCode = 500;
    error.message = process.env.NODE_ENV === 'production'
      ? 'Something went wrong. Please try again later.'
      : error.message || 'Server Error';
  }

  res.status(error.statusCode).json({
    success: false,
    message: error.message,
    ...(error.code && { code: error.code }),
  });
};

module.exports = errorHandler;
