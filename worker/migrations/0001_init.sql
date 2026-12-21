-- NOKORI 初期スキーマ
-- 金額はすべて INTEGER（円）。将来の複数ユーザー化に備えて全テーブルに user_id を持たせる。

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);

-- 予算設定と通知設定（Settings 型のJSON。検証は shared/src/validate.ts）
CREATE TABLE settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  sort INTEGER NOT NULL
);

-- 決済手段（ショートカットの「カードまたはパス」名で自動登録）
CREATE TABLE payment_methods (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'unknown', -- debit / credit / suica / paypay / cash / unknown
  created_at TEXT NOT NULL,
  UNIQUE (user_id, name)
);

-- 取得元。automatic=1 が自動取得
CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  automatic INTEGER NOT NULL
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  merchant TEXT NOT NULL DEFAULT '',
  payment_method_id TEXT REFERENCES payment_methods(id),
  category TEXT NOT NULL REFERENCES categories(id),
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'transfer', 'refund')),
  special INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL REFERENCES sources(id),
  occurred_at TEXT NOT NULL, -- UTC ISO
  local_date TEXT NOT NULL,  -- 日本時間 YYYY-MM-DD
  note TEXT,
  client_id TEXT,            -- 送信側が付けるID（同じ送信の二重登録を防ぐ）
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE (user_id, client_id)
);
CREATE INDEX tx_user_date ON transactions (user_id, local_date);
CREATE INDEX tx_user_time ON transactions (user_id, occurred_at);

INSERT INTO users (id, created_at) VALUES ('me', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

INSERT INTO categories (id, label, sort) VALUES
  ('food', '食費', 1), ('transport', '交通費', 2), ('fun', '娯楽', 3), ('daily', '日用品', 4),
  ('social', '交際費', 5), ('learning', '学習・自己投資', 6), ('beauty', '美容・服', 7), ('other', 'その他', 8);

INSERT INTO sources (id, label, automatic) VALUES
  ('shortcut', 'ショートカット（Apple Pay）', 1), ('manual', '手入力', 0),
  ('csv_bank', '銀行CSV', 0), ('csv_paypay', 'PayPay CSV', 0);
