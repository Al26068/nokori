import { addDays, daysInMonth, diffDays, firstOfMonth, lastOfMonth, monthOf, startOfWeek, weekdayIndex } from './dates';
import type { AlertKind, Period, Settings, Summary, Transaction, Yen } from './types';

export const DEFAULT_SETTINGS: Settings = {
  dailyMode: 'fixed',
  dailyBudget: 3500,
  weekdayBudgets: [null, null, null, null, null, null, null],
  dateBudgets: {},
  weeklyBudget: null,
  monthlyBudget: 105000,
  specialMonthly: 35000,
  specialAutoThreshold: 10000,
  notify: { half: true, eighty: true, over: true, monthEighty: true, newTx: true },
};

/** 日々の予算に効く金額（支出は＋、返金は−、移動は0） */
function regularAmount(t: Transaction): Yen {
  if (t.special) return 0;
  if (t.kind === 'expense') return t.amount;
  if (t.kind === 'refund') return -t.amount;
  return 0;
}

function specialAmount(t: Transaction): Yen {
  if (!t.special) return 0;
  if (t.kind === 'expense') return t.amount;
  if (t.kind === 'refund') return -t.amount;
  return 0;
}

function period(budget: Yen, spent: Yen): Period {
  const b = Math.max(0, Math.trunc(budget));
  const s = Math.trunc(spent);
  return { budget: b, spent: s, remaining: b - s, ratio: b > 0 ? s / b : 0 };
}

function sumRegular(txs: Transaction[], from: string, to: string): Yen {
  let s = 0;
  for (const t of txs) if (t.localDate >= from && t.localDate <= to) s += regularAmount(t);
  return s;
}

/** 固定モードでの、その日の予算 */
function fixedBudgetFor(date: string, st: Settings): Yen {
  if (st.dateBudgets[date] != null) return st.dateBudgets[date];
  const w = st.weekdayBudgets[weekdayIndex(date)];
  return w != null ? w : st.dailyBudget;
}

/**
 * その日の予算。
 * - fixed: 特定日 → 曜日別 → 1日の予算 の順で決まる
 * - split: 月の予算から前日までに使った分を引き、今日を含む残り日数で割る（特定日の指定は優先）
 */
export function dailyBudgetFor(date: string, st: Settings, txs: Transaction[]): Yen {
  if (st.dailyMode === 'fixed') return fixedBudgetFor(date, st);
  if (st.dateBudgets[date] != null) return st.dateBudgets[date];
  const first = firstOfMonth(date);
  const spentBefore = date > first ? sumRegular(txs, first, addDays(date, -1)) : 0;
  const daysLeft = diffDays(date, lastOfMonth(date)) + 1;
  return Math.max(0, Math.floor((st.monthlyBudget - spentBefore) / daysLeft));
}

export function summarize(date: string, st: Settings, txs: Transaction[]): Summary {
  const month = monthOf(date);
  const first = firstOfMonth(date);
  const last = lastOfMonth(date);
  const inMonth = txs.filter((t) => monthOf(t.localDate) === month);

  const todayBudget = dailyBudgetFor(date, st, inMonth);
  const todaySpent = sumRegular(inMonth, date, date);

  let week: Period | null = null;
  if (st.weeklyBudget != null) {
    const ws = startOfWeek(date);
    week = period(st.weeklyBudget, sumRegular(txs, ws, addDays(ws, 6)));
  }

  const monthSpent = sumRegular(inMonth, first, last);
  let specialSpent = 0;
  for (const t of inMonth) specialSpent += specialAmount(t);

  return {
    date,
    today: period(todayBudget, todaySpent),
    week,
    month: { ...period(st.monthlyBudget, monthSpent), daysLeft: diffDays(date, last) + 1, month },
    special: period(st.specialMonthly, specialSpent),
  };
}

/** 支出を1件足す前後で、新しく越えたしきい値だけを返す（同じ通知を何度も出さない） */
export function crossedAlerts(before: Summary, after: Summary, st: Settings): AlertKind[] {
  const out: AlertKind[] = [];
  const crossed = (b: Period, a: Period, r: number) => b.budget > 0 && b.spent < b.budget * r && a.spent >= a.budget * r;
  if (st.notify.half && crossed(before.today, after.today, 0.5)) out.push('half');
  if (st.notify.eighty && crossed(before.today, after.today, 0.8)) out.push('eighty');
  if (st.notify.over && before.today.spent <= before.today.budget && after.today.spent > after.today.budget) out.push('over');
  if (st.notify.monthEighty && crossed(before.month, after.month, 0.8)) out.push('monthEighty');
  // 予算超過を出すときは50%/80%は重ねない
  if (out.includes('over')) return out.filter((k) => k !== 'half' && k !== 'eighty');
  if (out.includes('eighty')) return out.filter((k) => k !== 'half');
  return out;
}

export function formatYen(n: Yen): string {
  const sign = n < 0 ? '−' : '';
  return `${sign}¥${Math.abs(Math.trunc(n)).toLocaleString('ja-JP')}`;
}

export function alertMessage(k: AlertKind, s: Summary): string {
  switch (k) {
    case 'half':
      return `今日の予算の半分を使いました（あと${formatYen(s.today.remaining)}）`;
    case 'eighty':
      return `今日の予算の80%を使いました（あと${formatYen(s.today.remaining)}）`;
    case 'over':
      return `今日の予算を${formatYen(-s.today.remaining)}超えました`;
    case 'monthEighty':
      return `今月の予算の80%を使いました（あと${formatYen(s.month.remaining)}）`;
  }
}

export { daysInMonth };
