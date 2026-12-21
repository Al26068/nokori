import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS, addDays, categorize, crossedAlerts, dailyBudgetFor, detectKind, isLikelyDuplicate,
  parseYen, sanitizeSettings, summarize, toLocalDate, type Settings, type Transaction,
} from './index';

let n = 0;
function tx(p: Partial<Transaction> & { amount: number; localDate: string }): Transaction {
  n += 1;
  return {
    id: `t${n}`, merchant: 'テスト', card: null, category: 'food', kind: 'expense', special: false,
    source: 'manual', occurredAt: `${p.localDate}T03:00:00.000Z`, note: null, createdAt: '2026-01-01T00:00:00Z', ...p,
  };
}
const st = (p: Partial<Settings> = {}): Settings => ({ ...(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as Settings), ...p });

describe('日付（日本時間）', () => {
  it('UTCの15:00以降は日本時間では翌日', () => {
    expect(toLocalDate('2026-12-18T14:59:59Z')).toBe('2026-12-18');
    expect(toLocalDate('2026-12-18T15:00:00Z')).toBe('2026-12-19');
  });
  it('月末・年末をまたぐ', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('その日の予算', () => {
  it('固定：特定日 → 曜日別 → 1日の予算の順', () => {
    const s = st({ dailyBudget: 3500, weekdayBudgets: [5000, null, null, null, null, null, null], dateBudgets: { '2026-12-24': 8000 } });
    expect(dailyBudgetFor('2026-12-21', s, [])).toBe(5000); // 月曜
    expect(dailyBudgetFor('2026-12-22', s, [])).toBe(3500);
    expect(dailyBudgetFor('2026-12-24', s, [])).toBe(8000);
  });
  it('日割り：月の残りを残り日数で割る（前日までの使いすぎは今日以降に反映）', () => {
    const s = st({ dailyMode: 'split', monthlyBudget: 93000 });
    const txs = [tx({ amount: 10000, localDate: '2026-12-01' })];
    expect(dailyBudgetFor('2026-12-01', s, txs)).toBe(3000);
    expect(dailyBudgetFor('2026-12-02', s, txs)).toBe(Math.floor(83000 / 30));
  });
  it('日割り：予算を使い切ったら0（マイナスにはしない）', () => {
    const s = st({ dailyMode: 'split', monthlyBudget: 10000 });
    expect(dailyBudgetFor('2026-12-10', s, [tx({ amount: 20000, localDate: '2026-12-05' })])).toBe(0);
  });
});

describe('残り予算の計算', () => {
  const s = st({ dailyBudget: 5000, monthlyBudget: 100000, specialMonthly: 30000 });
  const txs = [
    tx({ amount: 1700, localDate: '2026-12-21' }),
    tx({ amount: 26200, localDate: '2026-12-21', special: true, category: 'beauty' }),
    tx({ amount: 3000, localDate: '2026-12-21', kind: 'transfer' }),
    tx({ amount: 200, localDate: '2026-12-21', kind: 'refund' }),
    tx({ amount: 999, localDate: '2026-11-30' }),
    tx({ amount: 400, localDate: '2026-12-20' }),
  ];
  const sum = summarize('2026-12-21', s, txs);
  it('今日：特別枠・移動は引かず、返金は戻す', () => {
    expect(sum.today).toMatchObject({ budget: 5000, spent: 1500, remaining: 3500 });
  });
  it('今月：先月分は入らない', () => {
    expect(sum.month.spent).toBe(1900);
    expect(sum.month.daysLeft).toBe(11);
  });
  it('特別枠は別に集計', () => {
    expect(sum.special).toMatchObject({ budget: 30000, spent: 26200, remaining: 3800 });
  });
  it('予算超過はマイナスで出る', () => {
    const over = summarize('2026-12-21', s, [tx({ amount: 6200, localDate: '2026-12-21' })]);
    expect(over.today.remaining).toBe(-1200);
  });
  it('月初は前月の支出をリセット', () => {
    const jan = summarize('2027-01-01', s, [tx({ amount: 5000, localDate: '2026-12-31' })]);
    expect(jan.today.spent).toBe(0);
    expect(jan.month.spent).toBe(0);
  });
});

describe('通知のしきい値', () => {
  const s = st({ dailyBudget: 3500 });
  const at = (spent: number) => summarize('2026-12-21', s, spent ? [tx({ amount: spent, localDate: '2026-12-21' })] : []);
  it('50%をまたいだときだけ', () => {
    expect(crossedAlerts(at(1700), at(1800), s)).toEqual(['half']);
    expect(crossedAlerts(at(1800), at(1900), s)).toEqual([]);
  });
  it('一気に超えたら「超過」だけ', () => {
    expect(crossedAlerts(at(1000), at(4000), s)).toEqual(['over']);
  });
  it('OFFにした通知は出さない', () => {
    const off = st({ dailyBudget: 3500, notify: { ...DEFAULT_SETTINGS.notify, half: false } });
    expect(crossedAlerts(at(1700), at(1800), off)).toEqual([]);
  });
});

describe('分類', () => {
  it('店名からカテゴリ', () => {
    expect(categorize('ファミリーマート 駅前店')).toBe('food');
    expect(categorize('ﾌｱﾐﾘｰﾏｰﾄ ｴｷﾏｴ')).toBe('food');
    expect(categorize('Luup')).toBe('transport');
    expect(categorize('ヘアサロン ABC')).toBe('beauty');
    expect(categorize('カラオケまねきねこ')).toBe('fun');
    expect(categorize('なにかのお店')).toBe('other');
  });
  it('Suicaへのチャージは移動、Suicaで払った分は支出', () => {
    expect(detectKind('モバイルSuica', 'デビット')).toBe('transfer');
    expect(detectKind('JR東日本', 'Suica')).toBe('expense');
    expect(categorize('JR東日本')).toBe('transport');
    expect(detectKind('ﾐﾂｲｽﾐﾄﾓｶ-ﾄﾞ (ｶ', null)).toBe('transfer');
    expect(detectKind('セブン-イレブン', 'デビット')).toBe('expense');
  });
});

describe('重複検知', () => {
  const a = { amount: 230, merchant: 'ファミリーマート', occurredAt: '2026-12-21T03:00:00Z' };
  it('3分以内・同じ金額・同じ店は重複', () => {
    expect(isLikelyDuplicate(a, { ...a, occurredAt: '2026-12-21T03:02:00Z' })).toBe(true);
    expect(isLikelyDuplicate(a, { ...a, merchant: 'ファミリーマート 駅前店' })).toBe(true);
  });
  it('時間が離れている・金額が違う・店が違うなら別', () => {
    expect(isLikelyDuplicate(a, { ...a, occurredAt: '2026-12-21T03:05:00Z' })).toBe(false);
    expect(isLikelyDuplicate(a, { ...a, amount: 231 })).toBe(false);
    expect(isLikelyDuplicate(a, { ...a, merchant: 'ローソン' })).toBe(false);
  });
});

describe('入力チェック', () => {
  it('金額は円の整数だけ', () => {
    expect(parseYen('1,234')).toBe(1234);
    expect(parseYen('¥230')).toBe(230);
    expect(parseYen('１２３円')).toBe(123);
    expect(parseYen('230.0')).toBe(230);
    expect(parseYen('12.5')).toBeNull();
    expect(parseYen('-5')).toBeNull();
    expect(parseYen(0)).toBeNull();
    expect(parseYen('abc')).toBeNull();
  });
  it('設定は整数以外を受け付けない', () => {
    expect(() => sanitizeSettings({ dailyBudget: 3500.5 })).toThrow();
    expect(() => sanitizeSettings({ dailyMode: 'weekly' })).toThrow();
    expect(sanitizeSettings({ dailyBudget: 4000 }).dailyBudget).toBe(4000);
  });
});
