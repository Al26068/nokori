import { normalizeMerchant } from './categorize';
import type { Transaction } from './types';

/** ショートカットが二重に動いたときなど、同じ決済とみなす時間の幅 */
export const DUPLICATE_WINDOW_MS = 3 * 60 * 1000;

/**
 * 同じ決済かどうか。
 * 金額が同じで、時刻が3分以内で、店名が同じ（どちらかがもう片方を含む）なら重複とみなす。
 * 店名が空のときは金額と時刻だけで判定する。
 */
export function isLikelyDuplicate(
  a: Pick<Transaction, 'amount' | 'merchant' | 'occurredAt'>,
  b: Pick<Transaction, 'amount' | 'merchant' | 'occurredAt'>,
): boolean {
  if (a.amount !== b.amount) return false;
  const dt = Math.abs(Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
  if (!(dt <= DUPLICATE_WINDOW_MS)) return false;
  const ma = normalizeMerchant(a.merchant);
  const mb = normalizeMerchant(b.merchant);
  if (!ma || !mb) return true;
  return ma === mb || ma.includes(mb) || mb.includes(ma);
}
