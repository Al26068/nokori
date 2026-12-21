import { useEffect, type ReactNode } from 'react';
import { formatYen, type Transaction } from '@nokori/shared';

export function Yen({ v, className = '' }: { v: number; className?: string }) {
  return <span className={`num ${className}`}>{formatYen(v)}</span>;
}

const WD = ['日', '月', '火', '水', '木', '金', '土'];
export function dayLabel(date: string, withWeekday = true): string {
  const [, m, d] = date.split('-').map(Number);
  const w = new Date(`${date}T00:00:00Z`).getUTCDay();
  return withWeekday ? `${m}月${d}日（${WD[w]}）` : `${m}月${d}日`;
}

export function timeLabel(iso: string): string {
  const t = new Date(Date.parse(iso) + 9 * 3600000);
  return `${String(t.getUTCHours()).padStart(2, '0')}:${String(t.getUTCMinutes()).padStart(2, '0')}`;
}

export function sourceLabel(t: Transaction & { pending?: boolean }): string {
  if (t.pending) return '送信待ち';
  return t.source === 'manual' ? '手入力' : '自動';
}

/** 数字以外を取り除いて整数にする（空なら null） */
export function toInt(s: string): number | null {
  const d = s.normalize('NFKC').replace(/[^\d]/g, '');
  if (!d) return null;
  const n = Number(d);
  return Number.isSafeInteger(n) ? n : null;
}

export function Sheet({ title, onClose, left, right, children }: { title: string; onClose: () => void; left?: ReactNode; right?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <>
      <div className="backdrop" onClick={onClose} aria-hidden="true" />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head">
          {left ?? <button className="link" onClick={onClose}>キャンセル</button>}
          <h2>{title}</h2>
          {right ?? <span style={{ width: 70 }} />}
        </div>
        {children}
      </div>
    </>
  );
}

export const Icon = {
  home: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 10.5 12 3.5l8.5 7V20a.5.5 0 0 1-.5.5h-5v-6h-6v6H4a.5.5 0 0 1-.5-.5z" /></svg>
  ),
  list: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M8 6.5h12M8 12h12M8 17.5h12" /><circle cx="4" cy="6.5" r="1" fill="currentColor" /><circle cx="4" cy="12" r="1" fill="currentColor" /><circle cx="4" cy="17.5" r="1" fill="currentColor" /></svg>
  ),
  gear: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2.2" /><circle cx="10" cy="17" r="2.2" /></svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
  ),
  left: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
  ),
  right: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
  ),
};
