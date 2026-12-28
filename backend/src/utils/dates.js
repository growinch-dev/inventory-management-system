/** End of a date filter: a plain date ("2026-12-22") includes that whole day. */
const endOfRange = (value) => {
  const date = new Date(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) date.setUTCHours(23, 59, 59, 999);
  return date;
};

/** The calendar day of a stored date, e.g. "2026-12-22" ('' when it is not a date) */
const dayOf = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : '';
};

/** Is the first day before the second one? The time of day does not count. */
const isDayBefore = (value, other) => Boolean(dayOf(value) && dayOf(other) && dayOf(value) < dayOf(other));

/** A day that has not started anywhere in the world (the first time zone is 14 hours ahead of UTC) */
const isFutureDay = (value) => dayOf(value) > dayOf(Date.now() + 14 * 60 * 60 * 1000);

/** Return dates before this are overdue: something due today still has the whole day */
const startOfToday = () => new Date(dayOf(Date.now()));

module.exports = { endOfRange, dayOf, isDayBefore, isFutureDay, startOfToday };
