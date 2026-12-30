// Opening hours, written the way OpenStreetMap writes them: "Mo-Fr 08:00-18:00; Sa off".
// The full syntax can say almost anything ("sunrise-sunset", "easter +1 day"). This reads
// the common part. For the rest it answers null, which people see as "not known", because
// a wrong answer sends someone to a locked door.

/** Minutes from the start of the day it opens. Past 1440 is after midnight. */
export type Range = [start: number, end: number];

export interface Week {
  /** Monday first, each day in order with no overlaps. A day it doesn't open is empty. */
  days: Range[][];
  /** Says "off" for this day, instead of just leaving it out. */
  off: boolean[];
  /** Has its own rule for public holidays, which we can't apply. */
  holidays: boolean;
}

/** What a clock on the wall at the place says. Monday is 0. */
export interface Clock {
  weekday: number;
  minutes: number;
}

export const DAY = 1440;
const WEEK = 7 * DAY;
const CODES = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const everyDay = [0, 1, 2, 3, 4, 5, 6];

// Reading ----------------------------------------------------------------------

const TOKEN = /\s*(24\/7|\d{1,2}:\d{2}(?!\d)|[a-z]+|[-,;:])\s*/iy;

function tokens(text: string): string[] | null {
  const found: string[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const match = TOKEN.exec(text);
    if (!match) return null;
    found.push(match[1].toLowerCase());
  }
  return found;
}

const isTime = (t: string | undefined) => !!t && /^\d+:/.test(t);
const dayIndex = (t: string | undefined) => CODES.findIndex((c) => c.toLowerCase() === t);

function minutesOf(time: string): number | null {
  const [h, m] = time.split(':').map(Number);
  return m < 60 && h * 60 + m <= 2 * DAY ? h * 60 + m : null;
}

function rangeOf(from: string, to: string): Range | null {
  const start = minutesOf(from);
  let end = minutesOf(to);
  // The same time twice could mean all day or never.
  if (start == null || end == null || start >= DAY || end === start) return null;
  if (end === DAY - 1) end = DAY;
  if (end < start) end += DAY;
  return end - start <= DAY ? [start, end] : null;
}

function merge(ranges: Range[]): Range[] {
  const merged: Range[] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** null for anything it doesn't fully understand. */
export function parseHours(text: string | null | undefined): Week | null {
  const t = text ? tokens(text) : null;
  if (!t?.length) return null;
  const week: Week = { days: everyDay.map(() => []), off: everyDay.map(() => false), holidays: false };
  let i = 0;
  let understood = false;
  /** After a comma a rule adds to the ones before it. After a semicolon it replaces them. */
  let adds = false;

  while (i < t.length) {
    if (t[i] === ';') {
      adds = false;
      i += 1;
      continue;
    }
    let days = new Set<number>();
    let forHolidays = false;
    let ranges: Range[] = [];
    let off = false;

    if (t[i] === '24/7') {
      days = new Set(everyDay);
      ranges = [[0, DAY]];
      i += 1;
    } else {
      while (t[i] === 'ph' || dayIndex(t[i]) >= 0) {
        if (t[i] === 'ph') {
          forHolidays = true;
        } else {
          const from = dayIndex(t[i]);
          let to = from;
          if (t[i + 1] === '-') {
            to = dayIndex(t[i + 2]);
            if (to < 0) return null;
            i += 2;
          }
          for (let d = from; ; d = (d + 1) % 7) {
            days.add(d);
            if (d === to) break;
          }
        }
        i += 1;
        if (t[i] !== ',') break;
        i += 1;
        if (t[i] !== 'ph' && dayIndex(t[i]) < 0) return null;
      }
      const named = forHolidays || days.size > 0;
      if (named && t[i] === ':') i += 1;
      if (!named) days = new Set(everyDay);

      if (t[i] === 'off' || t[i] === 'closed') {
        off = true;
        i += 1;
      } else {
        while (isTime(t[i])) {
          const range = t[i + 1] === '-' && isTime(t[i + 2]) ? rangeOf(t[i], t[i + 2]) : null;
          if (!range) return null;
          ranges.push(range);
          i += 3;
          if (t[i] !== ',' || !isTime(t[i + 1])) break;
          i += 1;
        }
        if (!ranges.length) return null;
      }
    }
    if (!off && t[i] === 'open') i += 1;

    if (forHolidays) week.holidays = true;
    for (const d of days) {
      understood = true;
      week.days[d] = off ? [] : adds ? [...week.days[d], ...ranges] : ranges;
      week.off[d] = off;
    }

    if (t[i] === ',') {
      adds = true;
      i += 1;
      if (i === t.length || t[i] === ';') return null;
    } else if (i < t.length && t[i] !== ';') {
      return null;
    }
  }
  return understood ? { ...week, days: week.days.map(merge) } : null;
}

// Answering --------------------------------------------------------------------

export interface OpenStatus {
  open: boolean;
  /** Minutes until that changes, or null if it never does. */
  changesIn: number | null;
}

/** null when it isn't settled. Without a clock, only somewhere that never closes is. */
export function statusAt(week: Week, clock: Clock | null): OpenStatus | null {
  if (!clock) return week.days.every(isAllDay) ? { open: true, changesIn: null } : null;
  const { weekday, minutes } = clock;
  const openings: Range[] = [];
  for (let d = -1; d <= 8; d++) {
    for (const [start, end] of week.days[(weekday + d + 7) % 7]) openings.push([d * DAY + start - minutes, d * DAY + end - minutes]);
  }
  const current = merge(openings).find(([, end]) => end > 0);
  if (!current) return { open: false, changesIn: null };
  const [start, end] = current;
  if (start > 0) return { open: false, changesIn: start };
  // "Sa 20:00-02:00; Su off", at 1 AM on Sunday. Mappers mean open, the rules say closed.
  if (week.off[weekday]) return null;
  return { open: true, changesIn: end >= WEEK ? null : end };
}

/** "9 PM", "9:30 PM", "noon", "midnight". */
export function formatTime(minutes: number): string {
  const m = minutes % DAY;
  if (m === 0) return 'midnight';
  if (m === DAY / 2) return 'noon';
  const hour = Math.floor(m / 60);
  const past = m % 60 ? `:${String(m % 60).padStart(2, '0')}` : '';
  return `${hour % 12 || 12}${past} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** Until this hour of the morning, it still feels like the same night. */
const NIGHT_ENDS = 5 * 60;

function when(changesIn: number, clock: Clock, sameNight: boolean): string {
  const at = clock.minutes + changesIn;
  // Midnight on Friday is the one that ends it.
  const day = Math.ceil(at / DAY) - 1;
  const time = `at ${formatTime(at)}`;
  if (day === 0 || (day === 1 && sameNight && at % DAY <= NIGHT_ENDS)) return time;
  if (day === 1) return `tomorrow ${time}`;
  const name = DAY_NAMES[(clock.weekday + day) % 7];
  return `${day >= 7 ? `next ${name}` : name} ${time}`;
}

/** What happens next: "closes at 9 PM", "opens tomorrow at 8 AM". null if nothing does. */
export function nextChange({ open, changesIn }: OpenStatus, clock: Clock): string | null {
  if (changesIn == null) return null;
  return `${open ? 'closes' : 'opens'} ${when(changesIn, clock, open)}`;
}

/** "Open now, closes at 9 PM", "Closed, opens tomorrow at 8 AM", "Open 24 hours". */
export function describeStatus(status: OpenStatus, clock: Clock): string {
  const next = nextChange(status, clock);
  if (!next) return status.open ? 'Open 24 hours' : 'Closed';
  return `${status.open ? 'Open now' : 'Closed'}, ${next}`;
}

const SOON = 30;
export type ShortStatus = 'Open' | 'Closes soon' | 'Closed';

export function shortStatus({ open, changesIn }: OpenStatus): ShortStatus {
  if (!open) return 'Closed';
  return changesIn != null && changesIn <= SOON ? 'Closes soon' : 'Open';
}

/** Closed, or it will be before anyone could get there. */
export const noUseNow = (status: OpenStatus | null) => !!status && (!status.open || (status.changesIn != null && status.changesIn <= 10));

/**
 * Leaves out what's known to be closed. What's known to be open comes first, then places
 * we can't tell about, each in the order they came.
 */
export function openFirst<T>(items: T[], statusOf: (item: T) => OpenStatus | null): { items: T[]; open: number } {
  const open: T[] = [];
  const unknown: T[] = [];
  for (const item of items) {
    const status = statusOf(item);
    if (!status) unknown.push(item);
    else if (status.open) open.push(item);
  }
  return { items: [...open, ...unknown], open: open.length };
}

// Writing ----------------------------------------------------------------------

const clock24 = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const isAllDay = (ranges: Range[]) => ranges.length === 1 && ranges[0][0] === 0 && ranges[0][1] === DAY;

/** Runs of days next to each other with the same hours. */
function runs(days: Range[][]): { from: number; to: number; ranges: Range[] }[] {
  const found: { from: number; to: number; ranges: Range[] }[] = [];
  days.forEach((ranges, d) => {
    const last = found[found.length - 1];
    if (last && JSON.stringify(last.ranges) === JSON.stringify(ranges)) last.to = d;
    else found.push({ from: d, to: d, ranges });
  });
  return found;
}

/** What gets saved. The database only takes text in exactly this form. */
export function formatHours(days: Range[][]): string {
  if (days.every(isAllDay)) return '24/7';
  return runs(days)
    .map(({ from, to, ranges }) => {
      const when = from === to ? CODES[from] : `${CODES[from]}-${CODES[to]}`;
      const times = ranges.map(([start, end]) => `${clock24(start)}-${clock24(end > DAY ? end - DAY : end)}`);
      return `${when} ${times.join(',') || 'off'}`;
    })
    .join('; ');
}

// Editing ----------------------------------------------------------------------

const STEP = 15;
/** One opening a day, or none. */
export type SimpleDay = Range | null;

/** What the editor can start from: null if a day opens more than once. */
export function simpleDays({ days }: Week): SimpleDay[] | null {
  return days.every((ranges) => ranges.length <= 1) ? days.map((ranges) => ranges[0] ?? null) : null;
}

export const openingTimes = Array.from({ length: DAY / STEP }, (_, i) => i * STEP);

/** Every closing time that makes sense after an opening time, in order. */
export function closingTimes(start: number): number[] {
  const times = Array.from({ length: DAY / STEP - 1 }, (_, i) => start + (i + 1) * STEP);
  return start === 0 ? [...times, DAY] : times;
}

/** A new opening time, still closing when it did if it can. */
export function openAt([, end]: Range, start: number): Range {
  let close = end % DAY;
  if (close <= start) close += DAY;
  return close - start === DAY && start > 0 ? [start, start + 8 * 60] : [start, close];
}

/** What the editor is showing. It remembers the hours behind the choices not picked. */
export interface HoursDraft {
  kind: 'always' | 'same' | 'days';
  same: Range;
  days: SimpleDay[];
  /** The hours it started from fit in this form. */
  fits: boolean;
}

const USUAL: Range = [9 * 60, 17 * 60];

export function draftFrom(week: Week | null): HoursDraft {
  const days = week && simpleDays(week);
  if (!days) return { kind: 'same', same: USUAL, days: everyDay.map(() => USUAL), fits: !week };
  const same = days.find((day) => day) ?? USUAL;
  const kind = week.days.every(isAllDay) ? 'always' : days.every((day) => day?.[0] === same[0] && day[1] === same[1]) ? 'same' : 'days';
  return { kind, same: kind === 'always' ? USUAL : same, days, fits: true };
}

/** What to save, or null if it would never open. */
export function hoursOfDraft({ kind, same, days }: HoursDraft): string | null {
  if (kind === 'always') return '24/7';
  const week = kind === 'same' ? everyDay.map(() => same) : days;
  return week.some((day) => day) ? formatHours(week.map((day) => (day ? [day] : []))) : null;
}

/** "9 AM to 5 PM", "Open 24 hours", "Closed". */
export function formatRanges(ranges: Range[]): string {
  if (!ranges.length) return 'Closed';
  if (isAllDay(ranges)) return 'Open 24 hours';
  return ranges.map(([start, end]) => `${formatTime(start)} to ${formatTime(end)}`).join(', ');
}

/** The week in as few lines as it takes: "Mon to Fri", "9 AM to 5 PM". */
export function weekRows({ days }: Week): { days: string; hours: string }[] {
  const short = (d: number) => DAY_NAMES[d].slice(0, 3);
  return runs(days).map(({ from, to, ranges }) => ({
    days: to - from === 6 ? 'Every day' : from === to ? short(from) : `${short(from)} to ${short(to)}`,
    hours: formatRanges(ranges),
  }));
}
