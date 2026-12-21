import { DEFAULT_SETTINGS } from './budget';
import { isLocalDate } from './dates';
import type { Settings } from './types';

export const MAX_AMOUNT = 10_000_000;

/**
 * 金額を「円の整数」に直す。ショートカットからは "1,234" "¥1,234" "1234.0" "1234円" などが来るので吸収する。
 * 整数でない・0以下・大きすぎる値は null。
 */
export function parseYen(v: unknown): number | null {
  let n: number;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string') {
    const s = v.normalize('NFKC').replace(/[¥￥,円\s]/g, '');
    if (!/^\d+(\.0+)?$/.test(s)) return null;
    n = Number(s);
  } else return null;
  if (!Number.isFinite(n) || !Number.isInteger(n) || n <= 0 || n > MAX_AMOUNT) return null;
  return n;
}

export function cleanText(v: unknown, max = 80): string {
  if (typeof v !== 'string') return '';
  return v.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function intIn(v: unknown, min: number, max: number): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

/** 受け取った設定を検証して、足りない項目は既定値で埋める。不正なら例外 */
export function sanitizeSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  if (typeof input !== 'object' || input === null) throw new Error('設定の形式が違います');
  const i = input as Record<string, unknown>;
  const out: Settings = JSON.parse(JSON.stringify(base)) as Settings;
  const yen = (k: string, v: unknown) => {
    const n = intIn(v, 0, MAX_AMOUNT);
    if (n === null) throw new Error(`${k} は0以上の整数（円）で入力してください`);
    return n;
  };
  if (i.dailyMode !== undefined) {
    if (i.dailyMode !== 'fixed' && i.dailyMode !== 'split') throw new Error('1日の予算の決め方は「固定」か「日割り」です');
    out.dailyMode = i.dailyMode;
  }
  if (i.dailyBudget !== undefined) out.dailyBudget = yen('dailyBudget', i.dailyBudget);
  if (i.monthlyBudget !== undefined) out.monthlyBudget = yen('monthlyBudget', i.monthlyBudget);
  if (i.specialMonthly !== undefined) out.specialMonthly = yen('specialMonthly', i.specialMonthly);
  if (i.specialAutoThreshold !== undefined) out.specialAutoThreshold = yen('specialAutoThreshold', i.specialAutoThreshold);
  if (i.weeklyBudget !== undefined) out.weeklyBudget = i.weeklyBudget === null ? null : yen('weeklyBudget', i.weeklyBudget);
  if (i.weekdayBudgets !== undefined) {
    if (!Array.isArray(i.weekdayBudgets) || i.weekdayBudgets.length !== 7) throw new Error('曜日別の予算は7つ必要です');
    out.weekdayBudgets = i.weekdayBudgets.map((v, k) => (v === null ? null : yen(`weekdayBudgets[${k}]`, v)));
  }
  if (i.dateBudgets !== undefined) {
    if (typeof i.dateBudgets !== 'object' || i.dateBudgets === null) throw new Error('特定日の予算の形式が違います');
    const entries = Object.entries(i.dateBudgets as Record<string, unknown>);
    if (entries.length > 366) throw new Error('特定日の予算が多すぎます');
    out.dateBudgets = {};
    for (const [d, v] of entries) {
      if (!isLocalDate(d)) throw new Error(`日付の形式が違います: ${d}`);
      out.dateBudgets[d] = yen(`dateBudgets[${d}]`, v);
    }
  }
  if (i.notify !== undefined) {
    if (typeof i.notify !== 'object' || i.notify === null) throw new Error('通知設定の形式が違います');
    for (const k of Object.keys(out.notify) as (keyof Settings['notify'])[]) {
      const v = (i.notify as Record<string, unknown>)[k];
      if (v !== undefined) {
        if (typeof v !== 'boolean') throw new Error(`通知設定 ${k} はオン/オフで指定してください`);
        out.notify[k] = v;
      }
    }
  }
  return out;
}
