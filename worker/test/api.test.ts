import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unstable_dev, type Unstable_DevWorker } from 'wrangler';

// ローカルのD1（Miniflare）に本物のスキーマを当てて、Workerを丸ごと動かすテスト
const APP = 'test-app-token-000000000000000000000000';
const SC = 'test-shortcut-token-0000000000000000000';
let worker: Unstable_DevWorker;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nokori-'));
  execSync(`npx wrangler d1 migrations apply nokori --local --persist-to ${dir}`, { cwd: join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  worker = await unstable_dev(join(__dirname, '../src/index.ts'), {
    config: join(__dirname, '../wrangler.toml'),
    persistTo: dir,
    vars: { APP_TOKEN: APP, SHORTCUT_TOKEN: SC, ALLOWED_ORIGINS: 'https://example.github.io' },
    experimental: { disableExperimentalWarning: true },
    logLevel: 'none',
  });
}, 60000);
afterAll(async () => {
  await worker?.stop();
  rmSync(dir, { recursive: true, force: true });
});

const call = (path: string, token: string | null, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) =>
  worker.fetch(path, {
    method: init.method ?? 'GET',
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });

describe('API', () => {
  it('トークンが無い・違うと401、ショートカット用トークンでは読めない', async () => {
    expect((await call('/api/state', null)).status).toBe(401);
    expect((await call('/api/state', 'wrong-token-wrong-token-wrong-token-xx')).status).toBe(401);
    expect((await call('/api/state', SC)).status).toBe(403);
  });

  it('ショートカットからの記録 → 残額が減り、通知文が返る', async () => {
    const at = '2026-12-21T03:00:00.000Z';
    const r = await call('/api/ingest', SC, { method: 'POST', body: { amount: '¥1,220', merchant: '定食屋', card: 'デビット', occurredAt: at } });
    expect(r.status).toBe(201);
    const d = (await r.json()) as { message: string; summary: { today: { remaining: number } } };
    expect(d.summary.today.remaining).toBe(3500 - 1220);
    expect(d.message).toContain('今日あと ¥2,280');
  });

  it('同じ決済が2回届いても1件だけ', async () => {
    const r = await call('/api/ingest', SC, { method: 'POST', body: { amount: 1220, merchant: '定食屋', card: 'デビット', occurredAt: '2026-12-21T03:01:30.000Z' } });
    expect(((await r.json()) as { duplicate: boolean }).duplicate).toBe(true);
  });

  it('日本時間の0時をまたいだ決済は翌日に入る', async () => {
    // UTC 11/20 15:05 ＝ 日本時間 11/21 0:05
    await call('/api/ingest', SC, { method: 'POST', body: { amount: 500, merchant: 'ローソン', occurredAt: '2026-11-20T15:05:00.000Z' } });
    const d20 = (await (await call('/api/state?date=2026-11-20', APP)).json()) as { summary: { today: { spent: number } } };
    const d21 = (await (await call('/api/state?date=2026-11-21', APP)).json()) as { summary: { today: { spent: number } } };
    expect(d20.summary.today.spent).toBe(0);
    expect(d21.summary.today.spent).toBe(500);
  });

  it('Suicaへのチャージは支出に入らない', async () => {
    await call('/api/ingest', SC, { method: 'POST', body: { amount: 3000, merchant: 'モバイルSuica', card: 'デビット', occurredAt: '2026-12-21T04:00:00.000Z' } });
    const d = (await (await call('/api/state?date=2026-12-21', APP)).json()) as { summary: { today: { spent: number } } };
    expect(d.summary.today.spent).toBe(1220);
  });

  it('金額や日時が不正なら400で、記録されない', async () => {
    expect((await call('/api/ingest', SC, { method: 'POST', body: { amount: '12.5', merchant: 'x' } })).status).toBe(400);
    expect((await call('/api/ingest', SC, { method: 'POST', body: { amount: 100, occurredAt: '2099-01-01T00:00:00Z' } })).status).toBe(400);
    const r = await call('/api/ingest', SC, { method: 'POST', body: 'not json' as unknown });
    expect(r.status).toBe(400);
  });

  it('0円（定期券区間など）はエラーにせず記録もしない', async () => {
    const r = await call('/api/ingest', SC, { method: 'POST', body: { amount: '¥0', merchant: 'JR東日本', card: 'Suica' } });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { skipped: boolean }).skipped).toBe(true);
  });

  it('手入力・編集・削除', async () => {
    const add = await call('/api/transactions', APP, { method: 'POST', body: { amount: 880, merchant: 'ラーメン屋', localDate: '2026-12-21', clientId: 'client-abcdef12' } });
    const { transaction } = (await add.json()) as { transaction: { id: string; source: string } };
    expect(transaction.source).toBe('manual');
    // 同じ clientId の再送は二重登録しない（オフラインからの再送）
    const again = await call('/api/transactions', APP, { method: 'POST', body: { amount: 880, merchant: 'ラーメン屋', localDate: '2026-12-21', clientId: 'client-abcdef12' } });
    expect(((await again.json()) as { duplicate: boolean }).duplicate).toBe(true);
    const p = await call(`/api/transactions/${transaction.id}`, APP, { method: 'PATCH', body: { category: 'social', special: true } });
    expect(((await p.json()) as { transaction: { category: string; special: boolean } }).transaction).toMatchObject({ category: 'social', special: true });
    expect((await call(`/api/transactions/${transaction.id}`, APP, { method: 'DELETE' })).status).toBe(200);
    expect((await call(`/api/transactions/${transaction.id}`, APP, { method: 'DELETE' })).status).toBe(404);
  });

  it('月初は前月の支出が残らない', async () => {
    await call('/api/ingest', SC, { method: 'POST', body: { amount: 2000, merchant: '牛丼屋', occurredAt: '2026-10-31T10:00:00.000Z' } });
    const nov = (await (await call('/api/state?date=2026-11-01', APP)).json()) as { summary: { today: { spent: number }; month: { spent: number } } };
    expect(nov.summary.today.spent).toBe(0);
    expect(nov.summary.month.spent).toBe(500); // 11/21 の分だけ。10/31 の2,000円は入らない
    const oct = (await (await call('/api/state?date=2026-10-31', APP)).json()) as { summary: { today: { spent: number } } };
    expect(oct.summary.today.spent).toBe(2000);
  });

  it('設定は検証してから保存', async () => {
    expect((await call('/api/settings', APP, { method: 'PUT', body: { dailyBudget: 3500.5 } })).status).toBe(400);
    const ok = await call('/api/settings', APP, { method: 'PUT', body: { dailyBudget: 4000 } });
    expect(((await ok.json()) as { settings: { dailyBudget: number } }).settings.dailyBudget).toBe(4000);
  });

  it('許可したサイトにだけCORSを返す', async () => {
    const good = await call('/api/health', null, { headers: { Origin: 'https://example.github.io' } });
    expect(good.headers.get('Access-Control-Allow-Origin')).toBe('https://example.github.io');
    const bad = await call('/api/health', null, { headers: { Origin: 'https://evil.example' } });
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
