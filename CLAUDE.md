# Shufflers9 — CLAUDE.md

## プロジェクト概要

**豊浦マイナースポーツリーグ** のサイト。トップページ（`/`）から、競技別のランキングサイトと大会ライブへ進む。

- `/shufflers/…` — **豊浦シャッフラーズクラブ** (Toyoura Shufflers Club) の会員管理・ランキングシステム（テーブルシャッフルボード）
- `/league` — マイナースポーツリーグの大会一覧、`/league/実施年月日` — 大会ライブ（3種競技：SB・CH・ML）
- コーンホール・モルックのランキングは準備中

本番URL: https://toyoura.online

---

## 技術スタック

| 項目 | 内容 |
|------|------|
| Framework | Next.js 16.2.1 (App Router) |
| Language | TypeScript 5 |
| Styling | Tailwind CSS v4 |
| Auth / DB | Supabase (PostgreSQL + RLS) |
| Hosting | Vercel |
| Notifications | Nodemailer (email), LINE Official Account |
| CAPTCHA | Cloudflare Turnstile |

---

## ディレクトリ構成

```
app/
  page.tsx          # トップページ（競技別ランキング・大会一覧への入り口）
  shufflers/        # シャッフラーズクラブ（/shufflers 配下）
    (public)/       # 認証不要の公開ページ（ホーム・ランキング・メンバー・試合結果・大会など）
    (auth)/         # ログイン必須ページ（マイページ・試合登録・大会エントリー）
    admin/          # 管理者専用ページ
  (public)/         # 共通ページ（会員登録・パスワード再設定・規約・お問い合わせ）※アドレスは / 直下
  login/            # ログイン
  auth/             # 認証フロー (callback, confirm, reset)
  api/              # API ルート
  league/           # マイナースポーツリーグ（大会一覧・大会ライブ）
components/         # 共通コンポーネント
lib/
  supabase/
    server.ts       # SSR クライアント (cookie ベース)
    admin.ts        # 管理者クライアント (service role key / RLS バイパス)
    client.ts       # クライアントサイドクライアント (anon key)
  queries/          # DB クエリ関数群
  league/           # 大会ライブ（app.js＝画面本体、shim.ts＝Supabase への読み書き、events.ts）
  elo.ts            # ELO レーティング計算 (K=32)
types/index.ts      # 全 TypeScript 型定義
```

---

## 主要機能

シャッフラーズクラブのページはすべて `/shufflers` 配下。旧アドレス（`/players` など）は `next.config.ts` で `/shufflers/…` へ転送している。
`/login`・`/register`・`/forgot-password`・`/reset-password`・`/welcome`・`/auth/*`・`/api/*`・`/terms`・`/privacy`・`/contact` は Supabase の認証メールや外部連携の都合で `/` 直下のまま。

### 公開ページ
- `/shufflers` — ホームページ (統計・トップ5・バナー・告知・最近の試合)
- `/shufflers/players` — 会員一覧 (HC/レーティング順ソート、検索)
- `/shufflers/rankings` — ランキング (週次/月次/全期間)
- `/shufflers/matches` — 試合結果一覧
- `/shufflers/tournaments` — トーナメント一覧・詳細

### ユーザーページ (要ログイン)
- `/shufflers/mypage` — マイページ (勝敗・stats)
- `/shufflers/matches/register/singles` — シングルス試合登録
- `/shufflers/matches/register/doubles` — ダブルス試合登録

### 管理者ページ
- `/shufflers/admin` — ダッシュボード
- `/shufflers/admin/players` — 会員管理 (作成/編集/非活性化)
- `/shufflers/admin/matches` — 試合管理 (編集/削除)
- `/shufflers/admin/tournaments/[id]` — トーナメント進行 (エントリー → 予選 → 決勝)
- `/shufflers/admin/ranking-config` — ランキング計算パラメータ調整
- `/shufflers/admin/line` — LINE ブロードキャスト

### マイナースポーツリーグ（大会ライブ）
- `/league` — 大会一覧。管理者は大会の作成・削除ができる
- `/league/rules` — ルール説明（大会の決まり）。`/league/rules/shuffleboard`・`/cornhole`・`/molkky` が各競技の遊び方・点の数え方・この大会での決まり。図は `components/league/rules/Diagrams.tsx`（SVG）
- `/league/実施年月日` — 大会ライブ。`#display`（プロジェクタ）、`#score`（得点入力）、`#admin`（本部：タイマー・設定・リセット）、`#display-standings` などの固定表示
- 当日スケジュール：本部の「大会の設定」で受付・開会の時刻と、練習・試合・インターバルなどの分数を設定すると、プロジェクタの「スケジュール」ページ（`#display-schedule`）に各ラウンドの時刻と組み合わせが出る。設定は `event/config` の `sched`。練習・試合・インターバルの分数は本部タイマーにも使う（`schedCfg()`・`daySchedule()`）
- 4チームは2種競技（SB・CH）用。`format: 4`。初期値は6ラウンドの総当たり・決勝戦なしで、対抗戦の1位が優勝（`noKO()`）。`event/config` の `p4: 4` で4ラウンド（各競技2試合ずつ）、`ko: true` で決勝・3位決定戦（`KO4`）を付けられる。大会の作成画面で「2種競技」を選ぶとこの形で始まる
- ラストエンドの合図：`sched.lc`（試合終了の何分前か。4チームは初期値3、ほかは0＝なし）。その時刻にアラート音と「ラストエンド」表示を出し、進行中のエンドを最後までやって試合終了とする（`lcMs()`・`lastCall()`）。使うときは残り1分の合図は出さない
- 確定漏れの警告：試合の時間が終わったのに結果が確定していない試合を `unsettled()` で探し、本部・得点入力の上に赤い警告（「この得点で確定」「得点を直す」）、プロジェクタの順位・最終順位に「結果の確定待ち」を出す。全形式共通
- `#print` — 試合報告用紙（紙で結果をもらうための用紙）。A4縦に4試合分。保存したチーム名・メンバー、ラウンド、時刻、競技が入る。本部の「試合報告用紙を印刷」から開く（`renderPrint()`・`slipHtml()`）
- チーム数は本部で「未定／4／6／7／8」を選ぶ（`event/config` の `fmtFixed`。新しい大会は未定から）。未定の間は、大会ページ（`/league/実施年月日`）とプロジェクタのスケジュールに 6・7・8チームの目安を並べて出す（`guideTable()`）。決まると、大会ページに当日の流れと、対戦表の各ラウンドの時刻が出る
- 画面本体は `lib/league/app.js`（claude.ai の試作版から移植した素の JS）。`components/league/LeagueLive.tsx` が Supabase につないで起動する
- データは `league_events`（大会）と `league_docs`（大会ごとの設定・タイマー・得点・写真の記録を path ごとに jsonb で保存）。写真と動画は Storage の `league-media` バケット
- 読み取りは誰でも、書き込みは2段階認証を済ませた管理者（`players.is_admin`）だけ（RLS と `is_league_admin()`）。ページ右上に管理者ログイン・ログアウト（`components/league/LeagueAuthBar.tsx`）。変更は Realtime で配信し、30秒ごとの読み直しでも追いつく
- テーブル・ポリシー・バケットの作成 SQL は `supabase/league.sql`

---

## データベース主要テーブル

| テーブル | 目的 |
|---------|------|
| `players` | 会員プロフィール・stats (rating, hc, wins, losses 等) |
| `singles_matches` | シングルス試合記録 |
| `doubles_matches` | ダブルス試合記録 |
| `tournaments` | トーナメント情報 |
| `tournament_entries` | 出場登録 |
| `tournament_blocks` | 予選ブロック |
| `tournament_block_players` | ブロック配置 |
| `tournament_qualifying_matches` | 予選試合 |
| `tournament_finals_matches` | 決勝トーナメント試合 |
| `tournament_finals_sets` | 決勝セットスコア |
| `tournament_pairs` | ダブルスペア |
| `notices` | 告知 |
| `ranking_config` | ランキング計算設定 |
| `league_events` | マイナースポーツリーグの大会（slug＝実施年月日） |
| `league_docs` | 大会ごとのデータ（event/config・event/timer・matches/*・photos/*） |

---

## 重要な注意事項

### RLS (Row-Level Security)
- Supabase の RLS が有効。ユーザー操作は `createClient()` (anon key)、管理者操作は `createAdminClient()` (service role key) を使う
- 試合登録など RLS に引っかかる操作は API ルート経由で adminClient を使う設計になっている

### 試合ステータス
- `pending` — 未確定
- `confirmed` — 通常試合
- `retirement` — 途中棄権 (レーティング変動なし)
- `walkover` — 不戦勝 (レーティング変動なし、stats 更新なし)

### ELO レーティング
- K 係数: 32
- 期待スコア: `1 / (1 + 10^((ratingB - ratingA) / 400))`
- 実装: `lib/elo.ts`

### Supabase RPC 関数
- `calc_elo(...)` — ELO 計算
- `calc_hc(...)` — ハンデ計算
- `update_tournament_stats(tournament_id)` — トーナメント終了時にバッジ更新

### 特殊プレーヤー
- `user_id = 00000000-0000-0000-0000-000000000000` — ダミープレーヤー。予選ブロックが3人未満の場合に自動補填

### 管理者チェック
- `players.is_admin = true` で判定
- 管理者ページは layout.tsx でリダイレクト
- 管理者 API は全てリクエスト内で admin 確認を行う

### 管理者の2段階認証（認証アプリ）
- 管理者は、パスワードに加えて認証アプリ（TOTP）の6桁の数字を入れたログイン（アクセストークンの `aal` が `aal2`）でなければ管理操作をできない。一般の会員は今までどおりパスワードだけ
- `/mfa` — 登録（QR コード）・毎回の数字の入力・端末の追加と解除。管理者がログインすると `/api/auth/login` が `/mfa?next=…` へ回す
- サーバー側の判定は `lib/auth/mfa.ts` の `hasMfa()`（`getClaims()` で署名を確かめてから `aal` を見る）。管理者ページの layout と、管理者 API すべてで確認する
- データベース側は `supabase/admin-mfa.sql`。RLS が有効な public の全テーブルと storage.objects に、「管理者なら aal2 のときだけ書き込み可」の制限ポリシー（restrictive）を足している。`is_league_admin()` も aal2 込み
- 新しい管理者 API を作るときは、is_admin の確認のあとに `hasMfa(supabase)` も確認すること。新しいテーブルを作ったら `supabase/admin-mfa.sql` を実行し直す
- 端末をなくした管理者は、Supabase の管理画面（Authentication → Users → その人 → MFA factors）で登録を消すと、次のログインで登録し直せる
- `/login?next=/league/…` のように `next` を付けると、ログイン後にそのページへ戻る（サイト内のアドレスだけ。`safeNext()`）

---

## 環境変数

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
NEXT_PUBLIC_TURNSTILE_SITE_KEY
TURNSTILE_SECRET_KEY
LINE_CHANNEL_ACCESS_TOKEN
```

GitHub Actions 用シークレット: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `APP_URL`

---

## GitHub Actions

| ワークフロー | 実行タイミング | 内容 |
|------------|-------------|------|
| `backup.yml` | 毎日 16:00 UTC (01:00 JST) | 全テーブルを JSON で `backups` ブランチに保存 (7日分) |
| `deactivate-inactive.yml` | 毎日 16:00 UTC | 1年間試合なしの会員を非活性化 |

---

## 開発コマンド

```bash
npm run dev     # 開発サーバー起動
npm run build   # ビルド
npm run lint    # ESLint
```
