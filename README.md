# NOKORI

「使った金額」ではなく「**今日あといくら使えるか**」を見るアプリ。
Apple Pay・Suica のタッチ決済は、払った瞬間に iPhone のショートカットが自動で記録します。

- アプリ：PWA（React + TypeScript）。Safari で開いてホーム画面に追加して使う
- API：Cloudflare Workers + D1（SQLite）
- 自動記録：iOS ショートカットのオートメーション「ウォレット（取引）」→ API

## いま動くもの・まだのもの

| 機能 | 状態 |
| --- | --- |
| ホーム：今日あと使える金額（いちばん大きく）、今日の予算・支出、今月・今週・特別枠の残り | ✅ |
| 予算：1日（固定）／月の予算から日割り、1週間、曜日別、特定の日、特別枠 | ✅ |
| 支出の手入力・編集・削除（カテゴリ、特別枠、支出／返金／移動の切り替え） | ✅ |
| 履歴：月ごと・日ごと、自動か手入力かの表示 | ✅ |
| Apple Pay・Suica の自動記録（ショートカット → API） | ✅ |
| 記録時の通知（支出の記録、1日の予算の50%・80%・超過、月の予算の80%）と個別ON/OFF | ✅ ショートカットの通知として表示 |
| 重複検知（ショートカットの二重実行、オフラインからの再送） | ✅ |
| 店名からのカテゴリ自動分類、Suica／PayPay チャージ・カード引落の「移動」判定 | ✅ |
| 日付変更（日本時間の0時）でのリセット、月初の切り替え | ✅ |
| オフライン：最後の残額を表示、手入力は送信待ちにして復帰時に送る | ✅ |
| ダークモード | ✅ |
| デモ表示（`?demo` を付けて開く。実データとは別でメモリ上だけ） | ✅ |
| PayPay・銀行・カードの CSV 取り込み | ⏳ 次に作る |
| アプリを閉じているときのプッシュ通知（Web Push） | ⏳ 今はショートカットの通知で代用 |
| ネイティブ版（SwiftUI、ウィジェット、App Intents） | ⏳ Apple Developer Program 加入後 |
| 複数ユーザー | ⏳ DB は `user_id` を持たせて対応できる形にしてある |

## 自動取得の方針（調査の結論）

| 決済 | 方法 | 理由 |
| --- | --- | --- |
| Apple Pay（デビット・クレカ）、Suica | ショートカット「ウォレット」オートメーション | iOS 標準。金額・加盟店・カードが決済直後に取れる |
| PayPay | CSV 取り込み＋手入力 | 個人向けの公開 API はない（公開 API は加盟店向け） |
| ネットでのカード払い | カード会社の CSV 取り込み | 個人が使えるカード会社 API はない |
| 銀行 | CSV 取り込みで照合 | 銀行 API の利用には電子決済等代行業の登録が必要 |

FinanceKit は日本の Suica・カードには使えない（Apple Card などの米国限定）ため採用していません。
スクレイピングや、銀行・決済サービスのパスワードを預かる方式も使いません。

## セットアップ

Windows でもブラウザだけでできます。

### 1. Cloudflare

1. Cloudflare のダッシュボード →「Storage & Databases」→「D1」→「Create Database」。名前は `nokori`。表示される **Database ID** を `worker/wrangler.toml` の `database_id` に書く
2. 右上のアカウント →「API トークン」→「トークンを作成」→ テンプレート「Cloudflare Workers を編集する」。権限に **D1：編集** を追加して作成。**API トークン** を控える
3. ダッシュボードのURLやWorkersの画面にある **アカウント ID** を控える

### 2. アプリ用・ショートカット用のトークンを作る

```
npm run token
```

Node がなければ PowerShell で次を2回実行（出てきた文字列を1つずつ使う）：

```powershell
[Convert]::ToBase64String((1..36 | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]]).Replace('+','-').Replace('/','_')
```

- `APP_TOKEN`：アプリで使う（読み書きできる）
- `SHORTCUT_TOKEN`：ショートカットで使う（記録しかできない）

### 3. GitHub

リポジトリの Settings →「Secrets and variables」→「Actions」→「New repository secret」で次を登録：

| 名前 | 中身 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | 1-2 の API トークン |
| `CLOUDFLARE_ACCOUNT_ID` | 1-3 のアカウント ID |
| `APP_TOKEN` | 2 で作ったもの |
| `SHORTCUT_TOKEN` | 2 で作ったもの |

Settings →「Pages」→「Source」を **GitHub Actions** にする。

`main` に push すると「Deploy」が動き、API とアプリが公開されます。

- API：`https://nokori-api.<Cloudflareのサブドメイン>.workers.dev`（Deploy のログに出ます）
- アプリ：`https://<GitHubユーザー名>.github.io/<リポジトリ名>/`

### 4. iPhone

1. Safari でアプリの URL を開き、共有 →「ホーム画面に追加」
2. 開いて、API の URL と `APP_TOKEN` を入れて「接続する」
3. ショートカットを設定する → [docs/shortcut.md](docs/shortcut.md)

## ローカルで動かす

```
npm install
cp worker/.dev.vars.example worker/.dev.vars
npm run dev:api     # http://127.0.0.1:8787
npm run dev:web     # http://localhost:5173 （APIのURLに http://127.0.0.1:8787、トークンは .dev.vars の APP_TOKEN）
npm test            # 計算ロジックと API（ローカルD1）のテスト
```

## 設計で決めたこと

- **金額はすべて円の整数**。浮動小数点は使わない（DB は `INTEGER`、入力は `parseYen` で整数以外を拒否）
- **日付は常に日本時間**で決める（`shared/src/dates.ts`）。決済時刻は UTC で保存し、日本時間の日付を別に持つ
- **「移動」と「支出」を分ける**。Suica・PayPay へのチャージやカードの引き落としを支出に数えると二重計上になるため
- **特別枠**：美容院・ライブ・服など1回で大きい支出を1日の予算から外し、月の枠で管理。設定した金額以上と「美容・服」は自動で特別枠に入る（あとから変更可）
- **日割りモード**：月の予算の残り ÷ 今日を含む残り日数。使いすぎた翌日は自然に少なくなる
- **計算ロジックは1か所**（`shared/`）。API とアプリの両方が同じコードで残額を出すので、オフライン時の表示もずれない
- **認証はトークン2本**：アプリ用（全部）とショートカット用（記録だけ）。ショートカットに入れたキーが漏れても、データは読めない
- **Supabase ではなく Cloudflare Workers + D1**：すでに使っている環境で、無料枠で足りる。D1 には RLS がないため、すべてのクエリを `user_id` で絞り、プレースホルダで値を渡す
- **ログに金額や店名を出さない**（エラーの種類だけ）

## データ構造

`worker/migrations/0001_init.sql`

- `users`：ユーザー
- `settings`：予算設定・通知設定（JSON、`shared/src/validate.ts` で検証）
- `transactions`：決済履歴（金額、店、カテゴリ、支出／移動／返金、特別枠、取得元、決済時刻、日本時間の日付）
- `payment_methods`：決済手段（ショートカットのカード名から自動登録）
- `categories`：支出カテゴリ
- `sources`：取得元（ショートカット／手入力／銀行CSV／PayPay CSV）。自動か手入力かを区別

## セキュリティ

- 銀行・カード・決済サービスのログイン情報は扱わない
- トークンは GitHub Secrets と Cloudflare の secret にだけ置く（リポジトリには書かない）。アプリでは端末の localStorage に保存
- API は許可したサイト（GitHub Pages）からのみブラウザで呼べる（CORS）
- 通信は HTTPS（Workers / GitHub Pages）
