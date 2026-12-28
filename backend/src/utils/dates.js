/** End of a date filter: a plain date ("2026-12-22") includes that whole day. */
const endOfRange = (value) => {
  const date = new Date(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) date.setUTCHours(23, 59, 59, 999);
  return date;
};

module.exports = { endOfRange };
