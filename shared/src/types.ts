/** 金額はすべて「円の整数」。浮動小数点は使わない。 */
export type Yen = number;

/** 支出 / 移動（チャージ・引き落とし）/ 返金 */
export type TxKind = 'expense' | 'transfer' | 'refund';

/** どこから記録されたか。自動取得と手入力を区別する。 */
export type TxSource = 'shortcut' | 'manual' | 'csv_bank' | 'csv_paypay';

export type CategoryId =
  | 'food' // 食費
  | 'transport' // 交通費
  | 'fun' // 娯楽
  | 'daily' // 日用品
  | 'social' // 交際費
  | 'learning' // 学習・自己投資
  | 'beauty' // 美容・服
  | 'other'; // その他

export interface Transaction {
  id: string;
  amount: Yen;
  merchant: string;
  /** 決済手段の名前（ショートカットの「カードまたはパス」） */
  card: string | null;
  category: CategoryId;
  kind: TxKind;
  /** 特別枠で払った支出なら true（1日の予算からは引かない） */
  special: boolean;
  source: TxSource;
  /** 決済した瞬間（UTCのISO文字列） */
  occurredAt: string;
  /** 日本時間の日付 YYYY-MM-DD */
  localDate: string;
  note: string | null;
  createdAt: string;
}

export type DailyMode = 'fixed' | 'split';

export interface NotifySettings {
  /** 1日の予算の50%を使ったとき */
  half: boolean;
  /** 1日の予算の80%を使ったとき */
  eighty: boolean;
  /** 1日の予算を超えたとき */
  over: boolean;
  /** 月の予算の80%を使ったとき */
  monthEighty: boolean;
  /** 新しい支出が記録されたとき */
  newTx: boolean;
}

export interface Settings {
  /** fixed: 1日の予算を固定 / split: 月の予算の残りを残り日数で割る */
  dailyMode: DailyMode;
  dailyBudget: Yen;
  /** 曜日ごとの予算（月=0 … 日=6）。null ならdailyBudgetを使う */
  weekdayBudgets: (Yen | null)[];
  /** 特定の日の予算 { '2026-12-24': 8000 } */
  dateBudgets: Record<string, Yen>;
  weeklyBudget: Yen | null;
  monthlyBudget: Yen;
  /** 特別枠（美容院・ライブ・服・通販など）の月の予算 */
  specialMonthly: Yen;
  /** この金額以上の支出は自動で特別枠に入れる */
  specialAutoThreshold: Yen;
  notify: NotifySettings;
}

export interface Period {
  budget: Yen;
  spent: Yen;
  remaining: Yen;
  /** 使った割合（0〜）。予算0なら0 */
  ratio: number;
}

export interface Summary {
  date: string;
  today: Period;
  week: Period | null;
  month: Period & { daysLeft: number; month: string };
  special: Period;
}

export type AlertKind = 'half' | 'eighty' | 'over' | 'monthEighty';
