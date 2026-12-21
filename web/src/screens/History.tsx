import { useEffect, useMemo, useState } from 'react';
import { formatYen, type Transaction } from '@nokori/shared';
import type { Nokori, ViewTx } from '../store';
import { dayLabel, Icon } from '../components/ui';
import { TxRow } from './Home';

function shiftMonth(m: string, d: number): string {
  const [y, mo] = m.split('-').map(Number);
  const t = new Date(Date.UTC(y, mo - 1 + d, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function History({ n, onOpen }: { n: Nokori; onOpen: (t: ViewTx) => void }) {
  const current = n.today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const [other, setOther] = useState<Transaction[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (month === current || !n.api) return;
    let alive = true;
    setOther(null);
    setErr(null);
    n.api.month(month).then((t) => alive && setOther(t)).catch((e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, [month, current, n.api]);

  const txs: ViewTx[] = month === current ? n.view?.transactions.filter((t) => t.localDate.startsWith(month)) ?? [] : other ?? [];

  const days = useMemo(() => {
    const map = new Map<string, ViewTx[]>();
    for (const t of txs) map.set(t.localDate, [...(map.get(t.localDate) ?? []), t]);
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [txs]);

  const total = (list: ViewTx[], pred: (t: ViewTx) => boolean) =>
    list.reduce((s, t) => s + (pred(t) ? (t.kind === 'refund' ? -t.amount : t.amount) : 0), 0);
  const regular = total(txs, (t) => !t.special && t.kind !== 'transfer');
  const special = total(txs, (t) => t.special && t.kind !== 'transfer');
  const [y, m] = month.split('-').map(Number);

  return (
    <main>
      <div className="month-nav">
        <button className="icon-btn" aria-label="前の月" onClick={() => setMonth(shiftMonth(month, -1))}>{Icon.left}</button>
        <h1>{y}年{m}月</h1>
        <button className="icon-btn" aria-label="次の月" disabled={month >= current} onClick={() => setMonth(shiftMonth(month, 1))}>{Icon.right}</button>
      </div>

      <div className="group" style={{ marginTop: 16 }}>
        <div className="row"><div className="main title">ふだんの支出</div><div className="value num">{formatYen(regular)}</div></div>
        <div className="row"><div className="main title">特別枠</div><div className="value num">{formatYen(special)}</div></div>
        <div className="row"><div className="main title">件数</div><div className="value num muted">{txs.length}件</div></div>
      </div>

      {err && <p className="error">{err}</p>}
      {month !== current && !other && !err && <div className="empty">読み込み中…</div>}
      {txs.length === 0 && (month === current || other) && <div className="empty">この月の記録はありません</div>}

      {days.map(([d, list]) => (
        <section key={d}>
          <div className="day-head">
            <span>{dayLabel(d)}</span>
            <span className="num">{formatYen(total(list, (t) => !t.special && t.kind !== 'transfer'))}</span>
          </div>
          <div className="group">
            {list.map((t) => <TxRow key={t.id} t={t} onOpen={onOpen} />)}
          </div>
        </section>
      ))}
    </main>
  );
}
