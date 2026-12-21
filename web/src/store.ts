import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { summarize, toLocalDate, type Settings, type Transaction } from '@nokori/shared';
import {
  ApiError, DemoApi, HttpApi, NetworkError, loadCache, loadConnection, loadOutbox, saveCache, saveOutbox,
  type Api, type NewManualTx, type State, type TxPatch,
} from './api';

export type Status = 'loading' | 'ok' | 'offline' | 'error';

export interface ViewTx extends Transaction {
  pending?: boolean;
}

const JST = 9 * 3600 * 1000;
function msUntilNextLocalMidnight(): number {
  const now = Date.now();
  const next = Math.floor((now + JST) / 86400000 + 1) * 86400000 - JST;
  return next - now + 500;
}

function pendingToTx(p: NewManualTx): ViewTx {
  const now = new Date().toISOString();
  return { id: p.clientId, amount: p.amount, merchant: p.merchant, card: null, category: p.category, kind: p.kind, special: p.special,
    source: 'manual', occurredAt: now, localDate: p.localDate, note: p.note, createdAt: now, pending: true };
}

export function useNokori(demo: boolean) {
  const api: Api | null = useMemo(() => {
    if (demo) return new DemoApi(toLocalDate(new Date()));
    const c = loadConnection();
    return c ? new HttpApi(c.base, c.token) : null;
  }, [demo]);

  const [today, setToday] = useState(() => toLocalDate(new Date()));
  const [base, setBase] = useState<(State & { at?: string }) | null>(() => (demo ? null : loadCache()));
  const [outbox, setOutbox] = useState<NewManualTx[]>(() => (demo ? [] : loadOutbox()));
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const flush = useCallback(async () => {
    if (!api || api.demo) return;
    let items = loadOutbox();
    while (items.length) {
      await api.add(items[0]); // clientId があるのでサーバー側で二重登録されない
      items = items.slice(1);
      saveOutbox(items);
      setOutbox(items);
    }
  }, [api]);

  const refresh = useCallback(async () => {
    if (!api || busy.current) return;
    busy.current = true;
    const date = toLocalDate(new Date());
    setToday(date);
    try {
      await flush();
      const s = await api.state(date);
      setBase(s);
      if (!api.demo) saveCache(s);
      setStatus('ok');
      setError(null);
    } catch (e) {
      if (e instanceof NetworkError) setStatus('offline');
      else {
        setStatus('error');
        setError(e instanceof ApiError ? e.message : '読み込めませんでした');
      }
    } finally {
      busy.current = false;
    }
  }, [api, flush]);

  // 起動時・アプリに戻ったとき・1分ごと・日付が変わった瞬間に読み直す
  useEffect(() => {
    refresh();
    const onVis = () => document.visibilityState === 'visible' && refresh();
    const onOnline = () => refresh();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('online', onOnline);
    const iv = window.setInterval(() => document.visibilityState === 'visible' && refresh(), 60000);
    let mid: number;
    const arm = () => {
      mid = window.setTimeout(() => {
        setToday(toLocalDate(new Date()));
        refresh();
        arm();
      }, msUntilNextLocalMidnight());
    };
    arm();
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('online', onOnline);
      clearInterval(iv);
      clearTimeout(mid);
    };
  }, [refresh]);

  const view = useMemo(() => {
    if (!base) return null;
    const pend = outbox.map(pendingToTx);
    const txs: ViewTx[] = [...pend, ...base.transactions];
    // 送信待ちがある・日付が変わったあとにオフライン、のときは端末で計算し直す
    const summary = pend.length || base.summary.date !== today ? summarize(today, base.settings, txs) : base.summary;
    return { settings: base.settings, summary, transactions: txs, at: base.at };
  }, [base, outbox, today]);

  const add = useCallback(async (t: NewManualTx) => {
    if (!api) return;
    try {
      await api.add(t);
      await refresh();
    } catch (e) {
      if (e instanceof NetworkError) {
        const items = [...loadOutbox(), t];
        saveOutbox(items);
        setOutbox(items);
        setStatus('offline');
        return;
      }
      throw e;
    }
  }, [api, refresh]);

  const update = useCallback(async (id: string, p: TxPatch) => {
    if (!api) return;
    await api.update(id, p);
    await refresh();
  }, [api, refresh]);

  const remove = useCallback(async (id: string) => {
    if (!api) return;
    const pend = loadOutbox();
    if (pend.some((x) => x.clientId === id)) {
      const items = pend.filter((x) => x.clientId !== id);
      saveOutbox(items);
      setOutbox(items);
      return;
    }
    await api.remove(id);
    await refresh();
  }, [api, refresh]);

  const saveSettings = useCallback(async (s: Partial<Settings>) => {
    if (!api) return;
    await api.saveSettings(s);
    await refresh();
  }, [api, refresh]);

  return { api, today, view, status, error, outbox, refresh, add, update, remove, saveSettings };
}

export type Nokori = ReturnType<typeof useNokori>;
