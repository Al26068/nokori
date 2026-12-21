/**
 * 日付は常に日本時間（UTC+9、サマータイムなし）で扱う。
 * 端末やサーバーのタイムゾーンに左右されないよう、Dateのローカル時刻は使わない。
 */
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** UTCのISO文字列（またはDate）→ 日本時間の YYYY-MM-DD */
export function toLocalDate(at: string | Date): string {
  const t = typeof at === 'string' ? Date.parse(at) : at.getTime();
  if (Number.isNaN(t)) throw new Error('invalid date');
  return new Date(t + JST_OFFSET_MS).toISOString().slice(0, 10);
}

export function isLocalDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function parse(d: string): number {
  if (!isLocalDate(d)) throw new Error(`invalid local date: ${d}`);
  return Date.parse(`${d}T00:00:00Z`);
}

export function addDays(d: string, n: number): string {
  return new Date(parse(d) + n * DAY_MS).toISOString().slice(0, 10);
}

/** 月曜=0 … 日曜=6 */
export function weekdayIndex(d: string): number {
  return (new Date(parse(d)).getUTCDay() + 6) % 7;
}

export function monthOf(d: string): string {
  return d.slice(0, 7);
}

export function firstOfMonth(d: string): string {
  return `${d.slice(0, 7)}-01`;
}

export function daysInMonth(d: string): number {
  const [y, m] = d.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function lastOfMonth(d: string): string {
  return `${d.slice(0, 7)}-${String(daysInMonth(d)).padStart(2, '0')}`;
}

/** その日を含む週の月曜日 */
export function startOfWeek(d: string): string {
  return addDays(d, -weekdayIndex(d));
}

/** a から b までの日数（同じ日なら0） */
export function diffDays(a: string, b: string): number {
  return Math.round((parse(b) - parse(a)) / DAY_MS);
}
