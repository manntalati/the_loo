// Days are dates where the person is, written 2026-12-31.

/** The date on this phone. */
export function localDay(at = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** Whole days since the start of 2026, whatever the clocks did in between. */
export function dayNumber(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Math.round((Date.UTC(year, month - 1, date) - Date.UTC(2026, 0, 1)) / 86_400_000);
}

/** "Today", "Dec 12", or "Dec 12, 2024" in another year. */
export function dayLabel(day: string, today = localDay()): string {
  if (day === today) return 'Today';
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric',
  });
}
