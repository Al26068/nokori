import { useEffect, useState } from 'react';
import { formatYen, type NotifySettings, type Settings as S } from '@nokori/shared';
import { clearLocal, loadConnection } from '../api';
import type { Nokori } from '../store';
import { dayLabel, toInt } from '../components/ui';

const WEEK = ['月', '火', '水', '木', '金', '土', '日'];
const NOTIFY: { key: keyof NotifySettings; label: string }[] = [
  { key: 'newTx', label: '支出が記録されたとき' },
  { key: 'half', label: '1日の予算の50%を使ったとき' },
  { key: 'eighty', label: '1日の予算の80%を使ったとき' },
  { key: 'over', label: '1日の予算を超えたとき' },
  { key: 'monthEighty', label: '月の予算の80%を使ったとき' },
];

function YenField({ id, label, value, onChange, placeholder }: { id: string; label: string; value: number | null; onChange: (v: number | null) => void; placeholder?: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} inputMode="numeric" className="num" placeholder={placeholder ?? '¥0'}
        value={value === null ? '' : `¥${value.toLocaleString('ja-JP')}`} onChange={(e) => onChange(toInt(e.target.value))} />
    </div>
  );
}

export function Settings({ n, onLeave }: { n: Nokori; onLeave: () => void }) {
  const saved = n.view!.settings;
  const [d, setD] = useState<S>(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [newDate, setNewDate] = useState('');
  const [newDateYen, setNewDateYen] = useState<number | null>(null);
  const [showHow, setShowHow] = useState(false);
  useEffect(() => setD(saved), [saved]);

  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const set = <K extends keyof S>(k: K, v: S[K]) => setD({ ...d, [k]: v });
  const conn = loadConnection();
  const days = new Date(Date.UTC(Number(n.today.slice(0, 4)), Number(n.today.slice(5, 7)), 0)).getUTCDate();

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await n.saveSettings(d);
      setMsg('保存しました');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1 className="page">設定</h1>

      <div className="group-title">1日の予算の決め方</div>
      <div className="group">
        <div className="field" style={{ padding: '8px 16px' }}>
          <div className="seg" role="group" aria-label="1日の予算の決め方" style={{ flex: 1 }}>
            <button aria-pressed={d.dailyMode === 'fixed'} onClick={() => set('dailyMode', 'fixed')}>毎日おなじ</button>
            <button aria-pressed={d.dailyMode === 'split'} onClick={() => set('dailyMode', 'split')}>月の予算から日割り</button>
          </div>
        </div>
        {d.dailyMode === 'fixed' && <YenField id="daily" label="1日の予算" value={d.dailyBudget} onChange={(v) => set('dailyBudget', v ?? 0)} />}
        <YenField id="monthly" label="月の予算" value={d.monthlyBudget} onChange={(v) => set('monthlyBudget', v ?? 0)} />
        <YenField id="weekly" label="1週間の予算" value={d.weeklyBudget} onChange={(v) => set('weeklyBudget', v)} placeholder="なし" />
      </div>
      <p className="footnote">
        {d.dailyMode === 'fixed'
          ? `毎日同じ金額を使えます。月の予算は今月の目安（1日の予算×${days}日なら ${formatYen(d.dailyBudget * days)}）。`
          : '月の予算の残りを、今日を含めた残りの日数で割ります。使いすぎた翌日は少なく、節約した翌日は多くなります。'}
      </p>

      <div className="group-title">特別枠</div>
      <div className="group">
        <YenField id="special" label="月の特別枠" value={d.specialMonthly} onChange={(v) => set('specialMonthly', v ?? 0)} />
        <YenField id="threshold" label="特別枠にする金額" value={d.specialAutoThreshold} onChange={(v) => set('specialAutoThreshold', v ?? 0)} />
      </div>
      <p className="footnote">この金額以上の支出と「美容・服」は特別枠に入ります。1回の大きな出費で今日の残りが大きくマイナスにならないようにするためです。</p>

      {d.dailyMode === 'fixed' && (
        <>
          <div className="group-title">曜日ごとの予算（空欄は1日の予算）</div>
          <div className="group">
            {WEEK.map((w, i) => (
              <YenField key={w} id={`wd${i}`} label={`${w}曜日`} value={d.weekdayBudgets[i]} placeholder={formatYen(d.dailyBudget)}
                onChange={(v) => set('weekdayBudgets', d.weekdayBudgets.map((x, k) => (k === i ? v : x)))} />
            ))}
          </div>
        </>
      )}

      <div className="group-title">特定の日の予算</div>
      <div className="group">
        {Object.entries(d.dateBudgets).sort().map(([k, v]) => (
          <div className="row" key={k}>
            <div className="main title">{dayLabel(k)}</div>
            <div className="value num">{formatYen(v)}</div>
            <button className="link" aria-label={`${dayLabel(k)}の予算を消す`} onClick={() => {
              const next = { ...d.dateBudgets };
              delete next[k];
              set('dateBudgets', next);
            }}>消す</button>
          </div>
        ))}
        <div className="field">
          <input type="date" aria-label="日付" value={newDate} onChange={(e) => setNewDate(e.target.value)} style={{ textAlign: 'left', width: '45%' }} />
          <input inputMode="numeric" aria-label="その日の予算" className="num" placeholder="¥0" value={newDateYen === null ? '' : `¥${newDateYen.toLocaleString('ja-JP')}`}
            onChange={(e) => setNewDateYen(toInt(e.target.value))} style={{ width: '35%' }} />
          <button className="link strong" disabled={!newDate || newDateYen === null} onClick={() => {
            set('dateBudgets', { ...d.dateBudgets, [newDate]: newDateYen! });
            setNewDate('');
            setNewDateYen(null);
          }}>追加</button>
        </div>
      </div>

      <div className="group-title">通知（ショートカットの通知に出す内容）</div>
      <div className="group">
        {NOTIFY.map((x) => (
          <div className="field" key={x.key}>
            <label htmlFor={`n-${x.key}`}>{x.label}</label>
            <input id={`n-${x.key}`} className="switch" type="checkbox" role="switch" checked={d.notify[x.key]}
              onChange={(e) => set('notify', { ...d.notify, [x.key]: e.target.checked })} />
          </div>
        ))}
      </div>

      {msg && <p className="error" role="status" style={{ color: msg === '保存しました' ? 'var(--sub)' : undefined }}>{msg}</p>}
      <button className="btn" onClick={save} disabled={!dirty || busy}>{dirty ? '設定を保存' : '保存済み'}</button>

      <div className="group-title">Apple Payの自動記録</div>
      <div className="group">
        <button className="row" onClick={() => setShowHow(!showHow)}>
          <div className="main title">ショートカットの設定方法</div>
          <div className="value muted">{showHow ? '閉じる' : '見る'}</div>
        </button>
        {showHow && (
          <ol className="steps">
            <li>ショートカットアプリ → 「オートメーション」→「＋」→「ウォレット」（取引）</li>
            <li>記録したいカードとSuicaを選び、「すぐに実行」をオン</li>
            <li>アクション「URLの内容を取得」：URL に <span className="code">{(conn?.base ?? 'https://…').replace(/\/+$/, '')}/api/ingest</span>、方法 POST、ヘッダ <span className="code">Authorization</span> ＝ <span className="code">Bearer ＋ショートカット用トークン</span></li>
            <li>本文 JSON：<span className="code">amount</span>＝金額、<span className="code">merchant</span>＝加盟店、<span className="code">card</span>＝カードまたはパス</li>
            <li>「辞書の値を取得」で <span className="code">message</span> を取り出し、「通知を表示」</li>
          </ol>
        )}
      </div>
      <p className="footnote">ショートカット用トークンは記録しかできない専用のキーです。銀行や決済サービスのパスワードは、このアプリでは一切使いません。</p>

      <div className="group-title">接続</div>
      <div className="group">
        <div className="row"><div className="main title">API</div><div className="value muted" style={{ fontSize: 13, maxWidth: '60%', overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.api?.demo ? 'デモ' : conn?.base}</div></div>
        <div className="row"><div className="main title">送信待ち</div><div className="value num muted">{n.outbox.length}件</div></div>
        <button className="row" onClick={() => {
          if (!window.confirm('この端末の接続情報を消しますか？（サーバーの記録は消えません）')) return;
          clearLocal();
          onLeave();
        }}><div className="main title" style={{ color: 'var(--accent)' }}>{n.api?.demo ? 'デモを終わる' : '接続を解除'}</div></button>
      </div>
    </main>
  );
}
