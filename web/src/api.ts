import {
  DEFAULT_SETTINGS, categorize, detectKind, sanitizeSettings, summarize, toLocalDate,
  type CategoryId, type Settings, type Summary, type Transaction, type TxKind,
} from '@nokori/shared';

export interface State {
  settings: Settings;
  summary: Summary;
  transactions: Transaction[];
}

export interface NewManualTx {
  amount: number;
  merchant: string;
  category: CategoryId;
  special: boolean;
  kind: TxKind;
  localDate: string;
  note: string | null;
  clientId: string;
}

export type TxPatch = Partial<Pick<Transaction, 'amount' | 'merchant' | 'category' | 'special' | 'kind' | 'localDate' | 'note'>>;

export interface Api {
  readonly demo: boolean;
  state(date: string): Promise<State>;
  month(month: string): Promise<Transaction[]>;
  add(t: NewManualTx): Promise<Transaction>;
  update(id: string, p: TxPatch): Promise<Transaction>;
  remove(id: string): Promise<void>;
  saveSettings(s: Partial<Settings>): Promise<Settings>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** ネットにつながらなかった（オフライン・サーバーに届かない） */
export class NetworkError extends Error {}

export class HttpApi implements Api {
  readonly demo = false;
  constructor(private base: string, private token: string) {}

  private async req<T>(path: string, init: RequestInit = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.base.replace(/\/+$/, '') + path, {
        ...init,
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      });
    } catch {
      throw new NetworkError('サーバーにつながりません');
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, (body as { message?: string }).message ?? `エラー (${res.status})`);
    return body as T;
  }

  state(date: string) {
    return this.req<State>(`/api/state?date=${date}`);
  }
  async month(month: string) {
    return (await this.req<{ transactions: Transaction[] }>(`/api/transactions?month=${month}`)).transactions;
  }
  async add(t: NewManualTx) {
    return (await this.req<{ transaction: Transaction }>('/api/transactions', { method: 'POST', body: JSON.stringify(t) })).transaction;
  }
  async update(id: string, p: TxPatch) {
    return (await this.req<{ transaction: Transaction }>(`/api/transactions/${id}`, { method: 'PATCH', body: JSON.stringify(p) })).transaction;
  }
  async remove(id: string) {
    await this.req(`/api/transactions/${id}`, { method: 'DELETE' });
  }
  async saveSettings(s: Partial<Settings>) {
    return (await this.req<{ settings: Settings }>('/api/settings', { method: 'PUT', body: JSON.stringify(s) })).settings;
  }
}

// ---------------------------------------------------------------------------
// デモ用。実データとは完全に別で、端末のメモリにだけ置く（再読み込みで元に戻る）。
// ---------------------------------------------------------------------------
function demoData(today: string): Transaction[] {
  const rows: [number, number, string, string | null][] = [
    [0, 230, 'ファミリーマート', 'デビット'],
    [0, 1220, '定食屋', 'デビット'],
    [0, 178, 'JR東日本', 'Suica'],
    [-1, 744, '学食', 'デビット'],
    [-1, 520, 'カフェ', 'PayPay'],
    [-1, 1386, 'カラオケ', 'PayPay'],
    [-2, 12000, 'ヘアサロン', 'デビット'],
    [-2, 990, '牛丼屋', 'デビット'],
    [-3, 3000, 'モバイルSuica', 'デビット'],
    [-3, 458, 'セブン-イレブン', 'デビット'],
  ];
  const base = Date.parse(`${today}T03:00:00Z`);
  return rows.map(([d, amount, merchant, card], i) => {
    const occurredAt = new Date(base + d * 86400000 + i * 37 * 60000).toISOString();
    const kind = detectKind(merchant, card);
    const category = categorize(merchant);
    return {
      id: `demo-${i}`, amount, merchant, card, category, kind,
      special: kind === 'expense' && (category === 'beauty' || amount >= 10000),
      source: i % 4 === 3 ? 'manual' : 'shortcut', occurredAt, localDate: toLocalDate(occurredAt), note: null, createdAt: occurredAt,
    } as Transaction;
  });
}

export class DemoApi implements Api {
  readonly demo = true;
  private settings: Settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  private txs: Transaction[];
  constructor(today: string) {
    this.txs = demoData(today);
  }
  async state(date: string) {
    const txs = this.txs.filter((t) => t.localDate.startsWith(date.slice(0, 7))).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    return { settings: this.settings, summary: summarize(date, this.settings, this.txs), transactions: txs };
  }
  async month(month: string) {
    return this.txs.filter((t) => t.localDate.startsWith(month)).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  }
  async add(t: NewManualTx) {
    const now = new Date().toISOString();
    const tx: Transaction = { id: t.clientId, amount: t.amount, merchant: t.merchant, card: null, category: t.category, kind: t.kind,
      special: t.special, source: 'manual', occurredAt: now, localDate: t.localDate, note: t.note, createdAt: now };
    this.txs.unshift(tx);
    return tx;
  }
  async update(id: string, p: TxPatch) {
    const t = this.txs.find((x) => x.id === id);
    if (!t) throw new ApiError(404, '見つかりません');
    Object.assign(t, p);
    return t;
  }
  async remove(id: string) {
    this.txs = this.txs.filter((x) => x.id !== id);
  }
  async saveSettings(s: Partial<Settings>) {
    this.settings = sanitizeSettings(s, this.settings);
    return this.settings;
  }
}

// ---------------------------------------------------------------------------
// 接続情報（端末の中だけに保存。銀行や決済サービスのパスワードは一切扱わない）
// ---------------------------------------------------------------------------
const CONN_KEY = 'nokori.connection';
export interface Connection { base: string; token: string }

export function loadConnection(): Connection | null {
  try {
    const v = JSON.parse(localStorage.getItem(CONN_KEY) ?? 'null');
    return v && typeof v.base === 'string' && typeof v.token === 'string' ? v : null;
  } catch {
    return null;
  }
}
export function saveConnection(c: Connection | null) {
  if (c) localStorage.setItem(CONN_KEY, JSON.stringify(c));
  else localStorage.removeItem(CONN_KEY);
}

// オフラインで入れた支出の送信待ち
const OUTBOX_KEY = 'nokori.outbox';
export function loadOutbox(): NewManualTx[] {
  try {
    const v = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export function saveOutbox(items: NewManualTx[]) {
  localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
}

// 最後に読めた状態（オフラインでも残額を表示するため）
const CACHE_KEY = 'nokori.cache';
export function loadCache(): (State & { at: string }) | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function saveCache(s: State) {
  localStorage.setItem(CACHE_KEY, JSON.stringify({ ...s, at: new Date().toISOString() }));
}
export function clearLocal() {
  [CONN_KEY, OUTBOX_KEY, CACHE_KEY].forEach((k) => localStorage.removeItem(k));
}

export function newClientId(): string {
  return crypto.randomUUID();
}
