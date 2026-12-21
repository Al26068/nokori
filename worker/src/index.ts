import {
  DEFAULT_SETTINGS, alertMessage, categorize, cleanText, crossedAlerts, detectKind, formatYen, isCategoryId,
  isLikelyDuplicate, isLocalDate, parseYen, sanitizeSettings, summarize, toLocalDate,
  type CategoryId, type Settings, type Transaction, type TxKind, type TxSource,
} from '@nokori/shared';

export interface Env {
  DB: D1Database;
  APP_TOKEN?: string;
  SHORTCUT_TOKEN?: string;
  ALLOWED_ORIGINS?: string;
}

const USER = 'me';

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

// ---------- 認証 ----------
async function sha256(s: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
}

async function tokenMatches(given: string, expected: string | undefined): Promise<boolean> {
  if (!expected || expected.length < 32) return false;
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

type Role = 'app' | 'shortcut';

async function authenticate(req: Request, env: Env): Promise<Role> {
  if (!env.APP_TOKEN || env.APP_TOKEN.length < 32) throw new HttpError(503, 'not_configured', 'APP_TOKEN が設定されていません');
  const h = req.headers.get('Authorization') ?? '';
  const m = /^Bearer\s+(\S+)$/.exec(h);
  if (!m) throw new HttpError(401, 'unauthorized', 'トークンがありません');
  if (await tokenMatches(m[1], env.APP_TOKEN)) return 'app';
  if (await tokenMatches(m[1], env.SHORTCUT_TOKEN)) return 'shortcut';
  throw new HttpError(401, 'unauthorized', 'トークンが違います');
}

// ---------- HTTP ----------
function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const len = Number(req.headers.get('Content-Length') ?? '0');
  if (len > 32_000) throw new HttpError(413, 'too_large', 'リクエストが大きすぎます');
  try {
    const body = await req.json();
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Error();
    return body as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'bad_json', 'JSONを読めませんでした');
  }
}

// ---------- DB ----------
interface Row {
  id: string; amount: number; merchant: string; card: string | null; category: string; kind: string; special: number;
  source: string; occurred_at: string; local_date: string; note: string | null; created_at: string;
}

const SELECT_TX = `SELECT t.id, t.amount, t.merchant, p.name AS card, t.category, t.kind, t.special, t.source,
  t.occurred_at, t.local_date, t.note, t.created_at
  FROM transactions t LEFT JOIN payment_methods p ON p.id = t.payment_method_id
  WHERE t.user_id = ? AND t.deleted_at IS NULL`;

function toTx(r: Row): Transaction {
  return {
    id: r.id, amount: r.amount, merchant: r.merchant, card: r.card, category: r.category as CategoryId,
    kind: r.kind as TxKind, special: r.special === 1, source: r.source as TxSource, occurredAt: r.occurred_at,
    localDate: r.local_date, note: r.note, createdAt: r.created_at,
  };
}

async function loadSettings(env: Env): Promise<Settings> {
  const r = await env.DB.prepare('SELECT json FROM settings WHERE user_id = ?').bind(USER).first<{ json: string }>();
  if (!r) return structuredClone(DEFAULT_SETTINGS);
  try {
    return sanitizeSettings(JSON.parse(r.json));
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

async function monthTxs(env: Env, month: string): Promise<Transaction[]> {
  const { results } = await env.DB.prepare(`${SELECT_TX} AND t.local_date >= ? AND t.local_date <= ? ORDER BY t.occurred_at DESC`)
    .bind(USER, `${month}-01`, `${month}-31`).all<Row>();
  return results.map(toTx);
}

/** 週の予算は前月にまたがることがあるので、前月の最後の6日も読む */
async function txsForSummary(env: Env, date: string): Promise<Transaction[]> {
  const from = new Date(Date.parse(`${date.slice(0, 7)}-01T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10);
  const { results } = await env.DB.prepare(`${SELECT_TX} AND t.local_date >= ? AND t.local_date <= ? ORDER BY t.occurred_at DESC`)
    .bind(USER, from, `${date.slice(0, 7)}-31`).all<Row>();
  return results.map(toTx);
}

async function paymentMethodId(env: Env, name: string | null): Promise<string | null> {
  if (!name) return null;
  const found = await env.DB.prepare('SELECT id FROM payment_methods WHERE user_id = ? AND name = ?').bind(USER, name).first<{ id: string }>();
  if (found) return found.id;
  const n = name.normalize('NFKC').toLowerCase();
  const type = /suica|pasmo/.test(n) ? 'suica' : /paypay/.test(n) ? 'paypay' : 'unknown';
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT OR IGNORE INTO payment_methods (id, user_id, name, type, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, USER, name, type, new Date().toISOString()).run();
  const again = await env.DB.prepare('SELECT id FROM payment_methods WHERE user_id = ? AND name = ?').bind(USER, name).first<{ id: string }>();
  return again?.id ?? null;
}

interface NewTx {
  amount: number; merchant: string; card: string | null; category: CategoryId; kind: TxKind; special: boolean;
  source: TxSource; occurredAt: string; localDate: string; note: string | null; clientId: string | null;
}

/** 同じ clientId で送られた取引（削除済みも含む。消した取引を同じ送信で復活させない） */
async function findByClientId(env: Env, clientId: string | null): Promise<Transaction | null> {
  if (!clientId) return null;
  const r = await env.DB.prepare(SELECT_TX.replace(' AND t.deleted_at IS NULL', '') + ' AND t.client_id = ?').bind(USER, clientId).first<Row>();
  return r ? toTx(r) : null;
}

async function findDuplicate(env: Env, t: NewTx): Promise<Transaction | null> {
  const byId = await findByClientId(env, t.clientId);
  if (byId) return byId;
  const at = Date.parse(t.occurredAt);
  const { results } = await env.DB.prepare(`${SELECT_TX} AND t.amount = ? AND t.occurred_at >= ? AND t.occurred_at <= ?`)
    .bind(USER, t.amount, new Date(at - 3 * 60000).toISOString(), new Date(at + 3 * 60000).toISOString()).all<Row>();
  return results.map(toTx).find((x) => isLikelyDuplicate(x, t)) ?? null;
}

async function insertTx(env: Env, t: NewTx): Promise<Transaction> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const pm = await paymentMethodId(env, t.card);
  await env.DB.prepare(`INSERT INTO transactions (id, user_id, amount, merchant, payment_method_id, category, kind, special, source,
      occurred_at, local_date, note, client_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, USER, t.amount, t.merchant, pm, t.category, t.kind, t.special ? 1 : 0, t.source, t.occurredAt, t.localDate,
      t.note, t.clientId, now, now).run();
  return { id, amount: t.amount, merchant: t.merchant, card: t.card, category: t.category, kind: t.kind, special: t.special,
    source: t.source, occurredAt: t.occurredAt, localDate: t.localDate, note: t.note, createdAt: now };
}

// ---------- 入力の組み立て ----------
function parseOccurredAt(v: unknown): string {
  if (v === undefined || v === null || v === '') return new Date().toISOString();
  if (typeof v !== 'string') throw new HttpError(400, 'bad_date', '日時の形式が違います');
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new HttpError(400, 'bad_date', '日時の形式が違います');
  const now = Date.now();
  if (t > now + 10 * 60000 || t < now - 5 * 366 * 86400000) throw new HttpError(400, 'bad_date', '日時が範囲外です');
  return new Date(t).toISOString();
}

function buildTx(body: Record<string, unknown>, source: TxSource, st: Settings): NewTx {
  const amount = parseYen(body.amount);
  if (amount === null) throw new HttpError(400, 'bad_amount', '金額は1円以上の整数で送ってください');
  const merchant = cleanText(body.merchant);
  const card = cleanText(body.card, 60) || null;
  const occurredAt = parseOccurredAt(body.occurredAt);
  let localDate = toLocalDate(occurredAt);
  if (source === 'manual' && typeof body.localDate === 'string') {
    if (!isLocalDate(body.localDate)) throw new HttpError(400, 'bad_date', '日付の形式が違います');
    localDate = body.localDate;
  }
  const category = isCategoryId(body.category) ? body.category : categorize(merchant);
  const kind: TxKind = body.kind === 'expense' || body.kind === 'transfer' || body.kind === 'refund' ? body.kind : detectKind(merchant, card);
  const special = typeof body.special === 'boolean' ? body.special : kind === 'expense' && (category === 'beauty' || amount >= st.specialAutoThreshold);
  const clientId = typeof body.clientId === 'string' && /^[\w-]{8,64}$/.test(body.clientId) ? body.clientId : null;
  const note = cleanText(body.note, 200) || null;
  return { amount, merchant, card, category, kind, special, source, occurredAt, localDate, note, clientId };
}

/** ショートカットの通知に出す1行 */
function shortcutMessage(t: Transaction, after: ReturnType<typeof summarize>, alerts: string[], st: Settings): string {
  const where = t.merchant || t.card || '支払い';
  if (t.kind === 'transfer') return `${where} ${formatYen(t.amount)} はチャージ・移動として記録（支出には入れません）`;
  const lines: string[] = [];
  if (st.notify.newTx) {
    lines.push(t.special
      ? `${where} ${formatYen(t.amount)}（特別枠）／特別枠あと ${formatYen(after.special.remaining)}`
      : `${where} ${formatYen(t.amount)}／今日あと ${formatYen(after.today.remaining)}`);
  }
  lines.push(...alerts);
  return lines.join('\n');
}

// ---------- ルート ----------
async function route(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '');

  if (path === '/api/health' && req.method === 'GET') return json({ ok: true });

  const role = await authenticate(req, env);

  if (path === '/api/ingest' && req.method === 'POST') {
    const body = await readJson(req);
    // 定期券区間などで0円の取引が来たら、エラーにせず何もしない（ショートカットにエラーを出させない）
    if (typeof body.amount === 'number' ? body.amount === 0 : /^[¥￥\s]*0+(\.0+)?\s*円?$/.test(String(body.amount ?? ''))) {
      return json({ ok: true, skipped: true, message: '' });
    }
    const st = await loadSettings(env);
    const t = buildTx(body, 'shortcut', st);
    const dup = await findDuplicate(env, t);
    const txs = await txsForSummary(env, t.localDate);
    if (dup) {
      const s = summarize(t.localDate, st, txs);
      return json({ ok: true, duplicate: true, transaction: dup, summary: s, message: '' });
    }
    const before = summarize(t.localDate, st, txs);
    const saved = await insertTx(env, t);
    const after = summarize(t.localDate, st, [saved, ...txs]);
    const alerts = t.special || t.kind !== 'expense' ? [] : crossedAlerts(before, after, st).map((k) => alertMessage(k, after));
    return json({ ok: true, duplicate: false, transaction: saved, summary: after, alerts, message: shortcutMessage(saved, after, alerts, st) }, 201);
  }

  if (role !== 'app') throw new HttpError(403, 'forbidden', 'このトークンでは使えません');

  if (path === '/api/state' && req.method === 'GET') {
    const date = url.searchParams.get('date') ?? toLocalDate(new Date());
    if (!isLocalDate(date)) throw new HttpError(400, 'bad_date', '日付の形式が違います');
    const st = await loadSettings(env);
    const txs = await txsForSummary(env, date);
    return json({ settings: st, summary: summarize(date, st, txs), transactions: txs.filter((t) => t.localDate.startsWith(date.slice(0, 7))) });
  }

  if (path === '/api/transactions' && req.method === 'GET') {
    const month = url.searchParams.get('month') ?? toLocalDate(new Date()).slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, 'bad_month', '月の形式が違います');
    return json({ transactions: await monthTxs(env, month) });
  }

  if (path === '/api/transactions' && req.method === 'POST') {
    const body = await readJson(req);
    const st = await loadSettings(env);
    const t = buildTx(body, 'manual', st);
    // 手入力は同じ金額を続けて入れることもあるので、clientId（オフライン時の再送）だけで重複を判定する
    const dup = await findByClientId(env, t.clientId);
    if (dup) return json({ transaction: dup, duplicate: true });
    return json({ transaction: await insertTx(env, t), duplicate: false }, 201);
  }

  const m = /^\/api\/transactions\/([\w-]{8,64})$/.exec(path);
  if (m && req.method === 'PATCH') {
    const body = await readJson(req);
    const cur = await env.DB.prepare(`${SELECT_TX} AND t.id = ?`).bind(USER, m[1]).first<Row>();
    if (!cur) throw new HttpError(404, 'not_found', '見つかりません');
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (body.amount !== undefined) {
      const a = parseYen(body.amount);
      if (a === null) throw new HttpError(400, 'bad_amount', '金額は1円以上の整数で送ってください');
      sets.push('amount = ?'); vals.push(a);
    }
    if (body.merchant !== undefined) { sets.push('merchant = ?'); vals.push(cleanText(body.merchant)); }
    if (body.category !== undefined) {
      if (!isCategoryId(body.category)) throw new HttpError(400, 'bad_category', 'カテゴリが違います');
      sets.push('category = ?'); vals.push(body.category);
    }
    if (body.kind !== undefined) {
      if (!['expense', 'transfer', 'refund'].includes(body.kind as string)) throw new HttpError(400, 'bad_kind', '種類が違います');
      sets.push('kind = ?'); vals.push(body.kind);
    }
    if (body.special !== undefined) {
      if (typeof body.special !== 'boolean') throw new HttpError(400, 'bad_special', 'specialはtrue/false');
      sets.push('special = ?'); vals.push(body.special ? 1 : 0);
    }
    if (body.localDate !== undefined) {
      if (typeof body.localDate !== 'string' || !isLocalDate(body.localDate)) throw new HttpError(400, 'bad_date', '日付の形式が違います');
      sets.push('local_date = ?'); vals.push(body.localDate);
    }
    if (body.note !== undefined) { sets.push('note = ?'); vals.push(cleanText(body.note, 200) || null); }
    if (!sets.length) throw new HttpError(400, 'nothing', '変更がありません');
    sets.push('updated_at = ?'); vals.push(new Date().toISOString());
    await env.DB.prepare(`UPDATE transactions SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`).bind(...vals, m[1], USER).run();
    const row = await env.DB.prepare(`${SELECT_TX} AND t.id = ?`).bind(USER, m[1]).first<Row>();
    return json({ transaction: toTx(row!) });
  }

  if (m && req.method === 'DELETE') {
    const r = await env.DB.prepare('UPDATE transactions SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
      .bind(new Date().toISOString(), new Date().toISOString(), m[1], USER).run();
    if (!r.meta.changes) throw new HttpError(404, 'not_found', '見つかりません');
    return json({ ok: true });
  }

  if (path === '/api/settings' && req.method === 'PUT') {
    const body = await readJson(req);
    let st: Settings;
    try {
      st = sanitizeSettings(body, await loadSettings(env));
    } catch (e) {
      throw new HttpError(400, 'bad_settings', (e as Error).message);
    }
    await env.DB.prepare(`INSERT INTO settings (user_id, json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET json = excluded.json, updated_at = excluded.updated_at`)
      .bind(USER, JSON.stringify(st), new Date().toISOString()).run();
    return json({ settings: st });
  }

  throw new HttpError(404, 'not_found', 'そのAPIはありません');
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const res = await route(req, env);
      for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
      return res;
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status, cors);
      // 金額や店名をログに出さないよう、エラーの種類だけ記録する
      console.error('unhandled', (e as Error)?.name ?? 'Error');
      return json({ error: 'internal', message: 'サーバーでエラーが起きました' }, 500, cors);
    }
  },
};
