import type { CategoryId, TxKind } from './types';

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'food', label: '食費' },
  { id: 'transport', label: '交通費' },
  { id: 'fun', label: '娯楽' },
  { id: 'daily', label: '日用品' },
  { id: 'social', label: '交際費' },
  { id: 'learning', label: '学習・自己投資' },
  { id: 'beauty', label: '美容・服' },
  { id: 'other', label: 'その他' },
];

export function categoryLabel(id: CategoryId): string {
  return CATEGORIES.find((c) => c.id === id)?.label ?? 'その他';
}

export function isCategoryId(s: unknown): s is CategoryId {
  return typeof s === 'string' && CATEGORIES.some((c) => c.id === s);
}

/** 全角/半角・大文字小文字のゆれを吸収して比較用にする */
export function normalizeMerchant(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/[\s\u3000・\-－ー_/／]+/g, '').trim();
}

/** 店名に含まれていたら、そのカテゴリにする（上から順に判定） */
const RULES: [CategoryId, string[]][] = [
  ['transport', ['jr東日本', 'suica', 'pasmo', 'メトロ', '都営', '京王', '小田急', '東急', '西武', '東武', 'バス', 'luup', 'タクシー', 'goタクシー', 'タッチ決済交通', 'taptoride', '駐輪']],
  ['beauty', ['美容', 'hair', 'ヘア', 'salon', 'サロン', 'zozo', 'ユニクロ', 'uniqlo', 'ルミネ', 'lumine', 'shein', 'abcmart', 'コンタクト']],
  ['learning', ['ジュンク堂', '紀伊國屋', 'udemy', '千石電商', 'cbt', '受験']],
  ['social', ['鳥貴族', 'やきとん', '居酒屋']],
  ['fun', ['まねきねこ', 'カラオケ', '快活', 'livepocket', 'チケットぴあ', 'toho', 'steam']],
  ['daily', ['ドンキ', 'ドン・キホーテ', 'ダイソー', 'キャンドゥ', 'ココカラ', 'スギ薬局', 'スギドラッグ', 'マツモトキヨシ', 'ツルハ', 'コーナン', 'ikea', 'amazon', 'メルカリ', 'チャージスポット', 'chargespot']],
  ['food', ['セブン', 'seven', '7eleven', 'ファミリーマート', 'フアミリーマート', 'familymart', 'ファミマ', 'ローソン', 'lawson', 'newdays', 'デイリー', '食堂', '学食', '定食', '生協', '購買', 'やよい軒', '松屋', 'すき家', '吉野家', 'マクドナルド', 'サイゼリヤ', 'ガスト', 'スターバックス', 'スタバ', 'starbucks', 'ドトール', 'ゴンチャ', 'コメダ', 'ベローチェ', '自販機', '自動販売機', 'vending', 'マルエツ', '成城石井', 'ハナマサ', 'マルマン', '西友', 'イオン', 'ビッグエー', 'oxストア', 'odakyuox', 'ラーメン', 'らーめん', '油堂', '壱角家', 'くら寿司', 'モス', 'バーガー', 'ケンタッキー', 'ドミノ', '焼肉', 'カフェ', 'cafe', 'ベーカリー']],
];

export function categorize(merchant: string): CategoryId {
  const m = normalizeMerchant(merchant);
  for (const [cat, keys] of RULES) {
    if (keys.some((k) => m.includes(normalizeMerchant(k)))) return cat;
  }
  return 'other';
}

/**
 * 支出ではない「お金の移動」を見分ける。
 * - デビットなどからSuicaへのチャージ（Suicaで使った時点を支出とする）
 * - PayPayへのチャージ
 * - クレジットカードの引き落とし（使った時点で記録済みのため）
 */
const CARD_BILLS = ['ミツイスミトモカード', '三井住友カード', 'ビューカード', 'ビユーカード', 'smbc card', 'カード引落'];

export function detectKind(merchant: string, card: string | null): TxKind {
  const m = normalizeMerchant(merchant);
  const c = card ? normalizeMerchant(card) : '';
  const cardIsSuica = c.includes('suica') || c.includes('pasmo');
  if (!cardIsSuica && (m.includes('suica') || m.includes('pasmo'))) return 'transfer';
  if (m.includes('チャージ') && !cardIsSuica) return 'transfer';
  if (m.includes('paypay') && (m.includes('チャージ') || m === 'paypay')) return 'transfer';
  if (CARD_BILLS.some((k) => m.includes(normalizeMerchant(k)))) return 'transfer';
  return 'expense';
}
