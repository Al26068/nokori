import { useState } from 'react';
import { CATEGORIES, categorize, type CategoryId, type Settings, type TxKind } from '@nokori/shared';
import { newClientId, type NewManualTx, type TxPatch } from '../api';
import type { ViewTx } from '../store';
import { Sheet, sourceLabel, timeLabel, toInt } from './ui';

interface Props {
  settings: Settings;
  today: string;
  /** 編集するときは取引を渡す。新規なら undefined */
  tx?: ViewTx;
  onClose: () => void;
  onAdd: (t: NewManualTx) => Promise<void>;
  onUpdate: (id: string, p: TxPatch) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}

const KINDS: { id: TxKind; label: string }[] = [
  { id: 'expense', label: '支出' },
  { id: 'refund', label: '返金' },
  { id: 'transfer', label: '移動' },
];

export function TxSheet({ settings, today, tx, onClose, onAdd, onUpdate, onRemove }: Props) {
  const editing = !!tx;
  const [amount, setAmount] = useState(tx ? String(tx.amount) : '');
  const [merchant, setMerchant] = useState(tx?.merchant ?? '');
  const [category, setCategory] = useState<CategoryId | null>(tx?.category ?? null);
  const [kind, setKind] = useState<TxKind>(tx?.kind ?? 'expense');
  const [special, setSpecial] = useState<boolean | null>(tx ? tx.special : null);
  const [date, setDate] = useState(tx?.localDate ?? today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const n = toInt(amount);
  const autoCat = category ?? (merchant ? categorize(merchant) : 'food');
  const autoSpecial = special ?? (kind === 'expense' && n !== null && (autoCat === 'beauty' || n >= settings.specialAutoThreshold));
  const valid = n !== null && n > 0 && n <= 10_000_000 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (tx) {
        await onUpdate(tx.id, { amount: n!, merchant: merchant.trim(), category: autoCat, kind, special: autoSpecial, localDate: date });
      } else {
        await onAdd({ amount: n!, merchant: merchant.trim(), category: autoCat, kind, special: autoSpecial, localDate: date, note: null, clientId: newClientId() });
      }
      onClose();
    } catch (e) {
      setError((e as Error).message || '保存できませんでした');
      setBusy(false);
    }
  }

  async function remove() {
    if (!tx || busy) return;
    if (!window.confirm('この支出を削除しますか？')) return;
    setBusy(true);
    try {
      await onRemove(tx.id);
      onClose();
    } catch (e) {
      setError((e as Error).message || '削除できませんでした');
      setBusy(false);
    }
  }

  return (
    <Sheet
      title={editing ? '支出を編集' : '支出を入力'}
      onClose={onClose}
      right={<button className="link strong" onClick={save} disabled={!valid || busy}>保存</button>}
    >
      <label htmlFor="amount" className="footnote" style={{ display: 'block', textAlign: 'center', padding: 0, marginTop: 8 }}>金額</label>
      <input
        id="amount"
        className="amount-input num"
        inputMode="numeric"
        autoComplete="off"
        placeholder="¥0"
        autoFocus={!editing}
        value={n === null ? '' : `¥${n.toLocaleString('ja-JP')}`}
        onChange={(e) => setAmount(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
      />

      <div className="group" style={{ marginTop: 12 }}>
        <div className="field">
          <label htmlFor="merchant">お店・メモ</label>
          <input id="merchant" type="text" placeholder="例：コンビニ" value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={80} />
        </div>
        <div className="field">
          <label htmlFor="date">日付</label>
          <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>

      <div className="group-title">カテゴリ{category === null && merchant ? '（お店から自動）' : ''}</div>
      <div className="group">
        <div className="chips" role="group" aria-label="カテゴリ">
          {CATEGORIES.map((c) => (
            <button key={c.id} aria-pressed={autoCat === c.id} onClick={() => setCategory(c.id)}>{c.label}</button>
          ))}
        </div>
      </div>

      <div className="group" style={{ marginTop: 20 }}>
        <div className="field" style={{ padding: '8px 16px' }}>
          <div className="seg" role="group" aria-label="種類" style={{ flex: 1 }}>
            {KINDS.map((k) => (
              <button key={k.id} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="special">特別枠で払う</label>
          <input id="special" className="switch" type="checkbox" role="switch" checked={autoSpecial} disabled={kind === 'transfer'}
            onChange={(e) => setSpecial(e.target.checked)} />
        </div>
      </div>
      <p className="footnote">
        特別枠の支出は「今日あと使える」から引かず、月の特別枠から引きます。
        「移動」はSuicaやPayPayへのチャージなど、支出に数えないお金です。
      </p>

      {tx && (
        <p className="footnote">
          {sourceLabel(tx)}で記録 · {timeLabel(tx.occurredAt)}{tx.card ? ` · ${tx.card}` : ''}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" onClick={save} disabled={!valid || busy}>{editing ? '変更を保存' : '記録する'}</button>
      {editing && <button className="btn danger" onClick={remove} disabled={busy}>削除</button>}
    </Sheet>
  );
}
