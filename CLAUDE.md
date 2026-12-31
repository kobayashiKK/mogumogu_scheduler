# CLAUDE.md — もぐもぐスケジューラー

離乳食の献立づくりを支えるスマホ向け Web アプリ。夫婦 2 人で使う個人開発。
データベースは使わない。データは Google スプレッドシートに置き、Apps Script（GAS）の Web アプリを API にして読み書きする。
公開先: GitHub Pages（`https://kobayashikk.github.io/mogumogu_scheduler/`）。

## 構成

| パス | 内容 |
|---|---|
| `app/` | アプリ本体（Vite 8 + React 19 + TypeScript 7、外部ライブラリなし） |
| `gas/Code.gs` | スプレッドシートに貼る Apps Script（シート作成・初期データ・JSON API） |
| `docs/basic-design.md` | 基本設計書（画面・データ・チェック仕様・フェーズ表）。**仕様を変えたらここも直す** |
| `docs/test-spec.md` | テスト仕様書（自動テストの一覧と、手で確かめる画面）。**テストを足したらここも直す** |
| `docs/blueprint/` | この構成でほかのアプリを作るための資料（システム体系・Claude への指示文・CLAUDE.md ひな形・汎用 Code.gs） |
| `docs/setup-gas.md` | スプレッドシート／GAS／Pages のセットアップ手順・データ取り込み手順 |
| `docs/mockups/`, `docs/images/` | 画面モック（HTML と PNG） |
| `.github/workflows/deploy.yml` | main への push（`app/**` の変更）で test → build → Pages に公開 |

## コマンド（`app/` で実行）

```bash
npm run dev      # http://localhost:5173 （初回画面の「デモモードで試す」でサンプルデータ）
npm test         # vitest（lib/*.test.ts）
npm run build    # tsc --noEmit && vite build → dist/
npx tsc --noEmit # 型チェックだけ
```

- `tsc -b` や `noEmit` なしの tsc は使わない。`src/` に `.js` が出力され、Vite が `.ts` より先に `.js` を読んでしまう（`.gitignore` で除外済み）。
- 画面の確認は `npm run build && npx vite preview --port 4173` を立てて Playwright で行う（デモモードを使い、iPhone 13 のエミュレーション）。

## アプリの構造（`app/src/`）

- `App.tsx` — タブ（献立 / ストック / 食材 / 設定）、ヘッダーの「↻ 更新」（最新を読み込む。アプリが前面に戻ったときも未保存がなければ自動で読み込む）、保存ボタン（未保存があるときだけ「スプレッドシートに保存」。上スワイプか「︿ 明細」で保存する内容の明細＝`lib/pending.ts`。明細の行ごとに「取り消す」・「すべて取り消す」＝`lib/undo.ts`）、競合ダイアログ
- `lib/`
  - `types.ts` — シートの行型（全カラム string）、ラベル定義
  - `api.ts` — GAS API（POST、`Content-Type: text/plain` で CORS のプリフライトを避ける）。`url === 'demo'` なら `demo.ts` の localStorage バックエンド
  - `store.ts` — 状態管理（`useStore`）。編集は `store.upsert/remove` で pending（キー `sheet:id`）に溜め、`store.save()` でまとめて送る。キャッシュは localStorage（`mogumogu.conn` / `mogumogu.cache`）
  - `model.ts` — 共通の計算（`stockIngredients`, `stockNutritions`, `mealsPerDay`, `menusOf`, `plannedCount`, `madeInfo`, `amountLabel` など）
  - `checks.ts` — 1 日のチェック `dayChecks`。コード: `nutrition` `ng` `solo` `dislike` `dup` `new_day` `new_meal` `new_count` `iron` `stage` `stock`、レベルは `err` / `warn` / `info`
  - `rules.ts` — settings シートの JSON（定期食材・新食材の曜日ルール・段階）を読む。段階の機能は `stagesEnabled`（settings の `stages_enabled`、既定は停止中）で切り替え、停止中は提案・C9・段階の選択と表示を出さない
  - `auto.ts` — 週の自動配置 `autoPlace`（ロックされていない auto の予定を置き直す）
  - `record.ts` — 「食べた？」の記録（在庫を減らす・初回日と状態の更新。昨日以前の回は `keepStock` で在庫を変えずに記録でき、menus の `note` に印を入れる＝`model.isStockKept`。在庫をいくつ減らした記録かは `eaten` ではなく `model.usedQty` で見る）、昨日までの14日間の未記録の回 `unrecordedMeals`、段階を上げる提案
  - `batches.ts` — 作成日ごとの在庫（stocks の `batches` 列「YYYY-MM-DD:個数,…」）。`getBatches`（列が空なら made_date に quantity 個）、`setBatches`（quantity＝合計・made_date＝残りの最古をそろえる）、`addBatch`、`changeQty`（減らすのは古い分から）。在庫を変えるときは quantity を直接書かずにこれを通す
  - `undo.ts` — 保存前の変更の取り消し。`store` が変更前の行（`origin`、キャッシュにも保存）を覚え、`planUndo` / `planUndoAll` で戻す計画を作る（「食べた」の取り消しは在庫・はじめて食べた日も戻す）。明細の「前 → 後」＝`changeDetail`
  - `merge.ts` — 未保存の変更を最新データに載せ直す `mergeLatest`。在庫は上書きではなく増減を当て（`batches.rebaseBatches`）、同じ回の「食べた」の重なりは二重に減らさない。ほかは自分が変えた列だけ。変更前と在庫が違えば `diffs` を返し、`store` が保存・読み直しの前に確認を出す（`stockCheck`）
  - `acks.ts` — 1日チェックの承認（settings の `ack:YYYY-MM-DD` に承認した警告の文言を JSON 配列で保存）。承認済みは `dayMark` の印・件数に数えない
  - `prompt.ts` — 生成AIのチャットに貼る献立の相談文 `buildPrompt`（期間・離乳期 `weaning_phase`・ストック残・既食/未食・ルール・予定・答え方）。新食材を入れない指定もできる
  - `report.ts` — きろく PDF（たべものずかん）の内容 `buildReport`（食べた食材・はじめて食べた日・年表・カレンダー）
  - `copy.ts` — 回の献立を文字にする `mealText`（LINE で確認する用。献立の各回の見出しの「📋」でコピー）
  - `dates.ts` — 日付は常に `YYYY-MM-DD` 文字列で扱う（`today()`, `addDays`, `weekStart` は月曜始まり）
- `screens/` — `MenuDay`（日の献立・各回の見出しに献立をコピーする「📋」・1日チェック（警告ごとに「承認」、承認済みは下に灰色で残す）・週ストリップ・横スワイプで日移動（左→翌日・右→前日）・今日以外を見ているときは日付の横に「今日に戻る」・自動配置・未記録の回があれば上にお知らせと「まとめて記録」・いちばん下に「AI に献立を相談する文章を作る」＝`AiPrompt`）、`MenuWeek`（週一覧・定期食材トラッカー）、`SlotSheet`（ストック選択。複数選んでまとめて追加でき、どれも1個ずつ。追加時の警告プレビューは `checks.addedAlerts` で選んだもの全部を入れた状態で出す）、`EatenSheet`（1回分の記録と、記録漏れをまとめて記録する `EatenBulkSheet`）、`Stocks`（一覧・作るものリスト・登録フォーム）、`Ingredients`、`Settings`（離乳期の切替、きろく PDF＝`Report`：条件シートと印刷用の画面。`window.print()` と `@media print` で PDF にする）+ `RulesSettings`、`Setup`

## データ（スプレッドシート）

シート: `ingredients` / `stocks` / `menus` / `meal_counts` / `settings`（カラム定義は `gas/Code.gs` の `SHEETS` が正）。

- 全セルを書式「書式なしテキスト（@）」で扱う。値はすべて文字列、真偽値は `'TRUE'` / `'FALSE'`、日付は `YYYY-MM-DD`。
- 楽観ロック: 送信時に `base_updated_at` を付け、サーバー側の `updated_at` と違えば、その保存全体を中止して競合を返す（`store` が競合ダイアログを出す）。
- カラムを増やすときは `gas/Code.gs` の `SHEETS`、`lib/types.ts`、`lib/demo.ts` のシードをそろえて直す。`setup()` は空のシートにしかヘッダーを書かないので、使用中のシートには列を手で足すよう案内する（末尾に足せば既存データはそのまま）。GAS を変えたらユーザーに「Code.gs を貼り直して、デプロイを新しいバージョンで更新」してもらう必要がある。
- ドメインルール（詳細は設計書）: 新食材は 1 日 1 品、日曜は不可、木・土は低リスクのみ（果物は低リスク扱い）。苦手は警告だけで NG ではない（食べ終わった回＝昨日以前と今日の「食べた」を記録した回までには新しく出さない。承認済みは残す＝`checks.isPastMeal`）。主食は重複チェックの対象外。ナッツは種類ごとに管理。ストックは作成から 7 日（設定値）で「古い」。在庫切れでも予定に入れられ、不足分は「作るものリスト」に出る。献立の枠で、見つからない名前をそのまま「作る予定」のストックにできる（名前に含まれる食材を候補に出し、ほかの食材や新しい食材もその場で追加できる。作成日は空でよい。食材を選ばなければ構成食材が空の「仮ストック」＝`model.isDraft`）。作成日がなく在庫 0 のストックも、まだ作っていないので「仮」と表示する（`model.isUnmade`。作るものリストでは「足りなくなる日」ではなく「最初の予定」を出す）。定期食材ルールの入れる回は `meals: number[]`（旧 `meal_no` も読む）。重複チェック（C3）は別の回にまたがったときだけ。

## 開発ルール

- UI の文言・コメント・コミットメッセージは日本語。スマホ（幅 390px 前後）での見え方を優先する。
- 一人で開発しているので main に直接マージして push してよい（作業ブランチで作業 → main に fast-forward）。
- **公開リポジトリなので、次はコミットしない**: スプレッドシートの URL、GAS の Web アプリ URL、合言葉（APP_TOKEN）、子どもの日付などの個人データ（ぴよろぐの記録・食事回数の開始日など）。取り込み用の TSV などはリポジトリの外で渡す。
- ロジックを変えたら `lib/*.test.ts` にテストを足し、`docs/test-spec.md` の表も直す。`today()` に依存するテストは `vi.useFakeTimers()` + `vi.setSystemTime()` で日付を固定する。
- 変更後は `npm test` と `npm run build` を通してから push。push 後は Actions の成功を確認する。

## 今後の候補（未着手）

- C8 目安量チェック（単位が混在するため保留）
- AI の答え（表）を献立に取り込む
- Phase 4: 献立の複製ボタン、単品のまとめて登録、空き枠の自動提案
