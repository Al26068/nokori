import { categoryLabel, formatYen, type Period } from '@nokori/shared';
import type { Nokori, ViewTx } from '../store';
import { dayLabel, sourceLabel, timeLabel, Yen } from '../components/ui';

export function TxRow({ t, onOpen }: { t: ViewTx; onOpen: (t: ViewTx) => void }) {
  const muted = t.kind === 'transfer';
  return (
    <button className="row" onClick={() => onOpen(t)}>
      <div className="main">
        <div className="title">{t.merchant || categoryLabel(t.category)}</div>
        <div className="subtitle">
          {timeLabel(t.occurredAt)} · {t.kind === 'transfer' ? '移動' : t.kind === 'refund' ? '返金' : categoryLabel(t.category)} · {sourceLabel(t)}
          {t.special && <span className="tag">特別枠</span>}
        </div>
      </div>
      <div className={`value num ${muted ? 'muted' : ''}`}>{t.kind === 'refund' ? '+' : ''}{formatYen(t.amount)}</div>
    </button>
  );
}

function Stat({ label, p, note }: { label: string; p: Period; note: string }) {
  const r = Math.min(1, Math.max(0, p.ratio));
  return (
    <div className="row" style={{ display: 'block' }}>
      <div className="stat">
        <span style={{ fontSize: 15 }}>{label}</span>
        <Yen v={p.remaining} className={`big ${p.remaining < 0 ? 'over' : ''}`} />
      </div>
      <div className="mini-track"><div className={p.ratio >= 0.8 ? 'warn' : ''} style={{ width: `${r * 100}%` }} /></div>
      <div className="subtitle" style={{ marginTop: 6 }}>{note}</div>
    </div>
  );
}

export function Home({ n, onOpen }: { n: Nokori; onOpen: (t: ViewTx) => void }) {
  const v = n.view!;
  const s = v.summary;
  const over = s.today.remaining < 0;
  const ratio = Math.min(1, Math.max(0, s.today.ratio));
  const todays = v.transactions.filter((t) => t.localDate === n.today);
  const perDay = s.month.daysLeft > 0 ? Math.floor(Math.max(0, s.month.remaining) / s.month.daysLeft) : 0;

  return (
    <main>
      <div className="topline">
        <span>{dayLabel(n.today)}</span>
        <StatusChip n={n} />
      </div>

      <section className="hero" aria-live="polite">
        <div className="hero-label">{over ? '今日は予算オーバー' : '今日あと使える'}</div>
        <div className={`hero-num num ${over ? 'over' : ''}`}>{formatYen(s.today.remaining)}</div>
        <div className="track" aria-hidden="true"><div className={s.today.ratio >= 0.8 ? 'warn' : ''} style={{ width: `${ratio * 100}%` }} /></div>
        <div className="hero-meta">
          <span>予算 <b className="num">{formatYen(s.today.budget)}</b></span>
          <span>使った <b className="num">{formatYen(s.today.spent)}</b></span>
        </div>
      </section>

      <div className="group">
        <Stat label="今月あと" p={s.month} note={`予算 ${formatYen(s.month.budget)} · 残り${s.month.daysLeft}日 · 1日あたり ${formatYen(perDay)}`} />
        {s.week && <Stat label="今週あと" p={s.week} note={`予算 ${formatYen(s.week.budget)}`} />}
        <Stat label="特別枠あと" p={s.special} note={`予算 ${formatYen(s.special.budget)} · 美容院・ライブ・服など`} />
      </div>

      <div className="group-title">今日の支出</div>
      <div className="group">
        {todays.length === 0 && <div className="empty">今日はまだ支出がありません</div>}
        {todays.map((t) => <TxRow key={t.id} t={t} onOpen={onOpen} />)}
      </div>
    </main>
  );
}

export function StatusChip({ n }: { n: Nokori }) {
  if (n.api?.demo) return <span className="chip warn">デモデータ</span>;
  if (n.status === 'offline') return <span className="chip warn">オフライン{n.outbox.length ? ` · 送信待ち${n.outbox.length}件` : ''}</span>;
  if (n.status === 'error') return <span className="chip warn">同期エラー</span>;
  if (n.status === 'loading') return <span className="chip">読み込み中</span>;
  return <span className="chip">最新</span>;
}
