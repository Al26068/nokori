import { useState, type CSSProperties } from 'react';
import { toLocalDate } from '@nokori/shared';
import { HttpApi, saveConnection } from '../api';

export function Setup({ onDone, onDemo }: { onDone: () => void; onDemo: () => void }) {
  const [base, setBase] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function connect() {
    setBusy(true);
    setErr(null);
    const url = base.trim().replace(/\/+$/, '');
    try {
      if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) throw new Error('URLは https:// で始めてください');
      await new HttpApi(url, token.trim()).state(toLocalDate(new Date()));
      saveConnection({ base: url, token: token.trim() });
      onDone();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main style={{ paddingTop: 48 }}>
      <h1 className="page">NOKORI</h1>
      <p style={{ fontSize: 17, color: 'var(--sub)', lineHeight: 1.6, margin: '8px 4px 24px' }}>使った金額ではなく、今日あといくら使えるかを見るアプリです。</p>

      <div className="group">
        <div className="field">
          <label htmlFor="base">API の URL</label>
          <input id="base" type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            placeholder="https://nokori-api.….workers.dev" value={base} onChange={(e) => setBase(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="token">アプリ用トークン</label>
          <input id="token" type="text" autoCapitalize="off" autoCorrect="off" spellCheck={false} autoComplete="off"
            placeholder="READMEの手順で作ったもの" value={token} onChange={(e) => setToken(e.target.value)} style={{ WebkitTextSecurity: 'disc' } as CSSProperties} />
        </div>
      </div>
      <p className="footnote">トークンはこの端末の中にだけ保存されます。</p>
      {err && <p className="error" role="alert">{err}</p>}
      <button className="btn" disabled={!base || token.length < 32 || busy} onClick={connect}>{busy ? '確認中…' : '接続する'}</button>
      <button className="btn plain" onClick={onDemo}>デモデータで見てみる</button>
    </main>
  );
}
