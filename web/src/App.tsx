import { useState } from 'react';
import { loadConnection } from './api';
import { useNokori, type ViewTx } from './store';
import { Icon } from './components/ui';
import { TxSheet } from './components/TxSheet';
import { Home } from './screens/Home';
import { History } from './screens/History';
import { Settings } from './screens/Settings';
import { Setup } from './screens/Setup';

type Tab = 'home' | 'history' | 'settings';

function Main({ demo, onLeave }: { demo: boolean; onLeave: () => void }) {
  const n = useNokori(demo);
  const [tab, setTab] = useState<Tab>('home');
  const [sheet, setSheet] = useState<{ tx?: ViewTx } | null>(null);

  if (!n.view) {
    return (
      <div className="app">
        {n.status === 'error' || n.status === 'offline' ? (
          <div style={{ paddingTop: 80 }}>
            <p className="empty">{n.error ?? 'サーバーにつながりません'}</p>
            <button className="btn" onClick={() => n.refresh()}>もう一度読み込む</button>
            <button className="btn plain" onClick={onLeave}>接続をやり直す</button>
          </div>
        ) : (
          <p className="empty" style={{ paddingTop: 120 }}>読み込み中…</p>
        )}
      </div>
    );
  }

  const open = (tx: ViewTx) => setSheet({ tx });
  return (
    <>
      <div className="app">
        {n.api?.demo && <div className="banner" style={{ marginTop: 0, marginBottom: 8 }}>デモデータを表示しています。実際の記録ではありません（再読み込みで元に戻ります）。</div>}
        {n.status === 'error' && n.error && <div className="banner" role="alert">{n.error}</div>}
        {tab === 'home' && <Home n={n} onOpen={open} />}
        {tab === 'history' && <History n={n} onOpen={open} />}
        {tab === 'settings' && <Settings n={n} onLeave={onLeave} />}
      </div>

      <nav className="tabbar" aria-label="画面">
        <div className="tabbar-inner">
          <button className="tab" aria-current={tab === 'home' ? 'page' : undefined} onClick={() => setTab('home')}>{Icon.home}ホーム</button>
          <button className="tab" aria-current={tab === 'history' ? 'page' : undefined} onClick={() => setTab('history')}>{Icon.list}履歴</button>
          <button className="tab add" aria-label="支出を入力" onClick={() => setSheet({})}><span className="add-circle">{Icon.plus}</span>入力</button>
          <button className="tab" aria-current={tab === 'settings' ? 'page' : undefined} onClick={() => setTab('settings')}>{Icon.gear}設定</button>
        </div>
      </nav>

      {sheet && (
        <TxSheet
          settings={n.view.settings}
          today={n.today}
          tx={sheet.tx}
          onClose={() => setSheet(null)}
          onAdd={n.add}
          onUpdate={n.update}
          onRemove={n.remove}
        />
      )}
    </>
  );
}

export function App() {
  const params = new URLSearchParams(location.search);
  const [mode, setMode] = useState<'setup' | 'live' | 'demo'>(params.has('demo') ? 'demo' : loadConnection() ? 'live' : 'setup');
  if (mode === 'setup') {
    return <div className="app"><Setup onDone={() => setMode('live')} onDemo={() => setMode('demo')} /></div>;
  }
  return <Main key={mode} demo={mode === 'demo'} onLeave={() => setMode('setup')} />;
}
