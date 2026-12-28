/** Today where the user is, for date boxes: "2026-12-28" (toISOString() would give the day in UTC) */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
