<!--
新しいリポジトリの直下に CLAUDE.md として置くひな形。
〈 〉の部分を書き換える。アプリ固有の章（アプリの構造・ドメインルール）は、作りながら Claude に追記させる。
-->
# CLAUDE.md — 〈アプリ名〉

〈何のためのアプリか 1〜2 行。誰が何人で使うか〉。スマホ向け Web アプリ。
データベースは使わない。データは Google スプレッドシートに置き、Apps Script（GAS）の Web アプリを API にして読み書きする。
公開先: GitHub Pages（`https://〈ユーザー名〉.github.io/〈リポジトリ名〉/`）。

## 構成

| パス | 内容 |
|---|---|
| `app/` | アプリ本体（Vite + React + TypeScript、外部ライブラリなし） |
| `gas/Code.gs` | スプレッドシートに貼る Apps Script（シート作成・初期データ・JSON API） |
| `docs/basic-design.md` | 基本設計書（画面・データ・処理・ルール・フェーズ表）。**仕様を変えたらここも直す** |
| `docs/test-spec.md` | テスト仕様書（自動テストの一覧と、手で確かめる画面）。**テストを足したらここも直す** |
| `docs/setup-gas.md` | スプレッドシート／GAS／Pages のセットアップ手順 |
| `.github/workflows/deploy.yml` | main への push（`app/**`）で test → build → Pages に公開 |

## コマンド（`app/` で実行）

```bash
npm run dev      # 初回画面の「デモモードで試す」でサンプルデータ
npm test         # vitest（lib/*.test.ts）
npm run build    # tsc --noEmit && vite build → dist/
npx tsc --noEmit # 型チェックだけ
```

- `tsc -b` や `noEmit` なしの tsc は使わない（`src/` に `.js` が出て Vite がそちらを読む。`.gitignore` で `src/**/*.js` を除外）。
- 画面の確認は `npm run build && npx vite preview --port 4173` を立て、Playwright（iPhone 13 エミュレーション・デモモード）でスクリーンショットを撮って見る。

## 共通の仕組み（変えない約束）

- **API**：POST・`Content-Type: text/plain`・本文 JSON・`token` 付き。action は `ping` / `getAll` / `getRange` / `save`。`url === 'demo'` ならデモの疑似サーバー（`lib/demo.ts`、localStorage）。
- **store**：編集は `store.upsert/remove` で画面に即反映し、`pending`（キー `sheet:id`）に溜める。「スプレッドシートに保存」で 1 回にまとめて送る。キャッシュと未保存の変更は localStorage。
- **楽観ロック**：送信時に読んだときの `updated_at` を `base_updated_at` として付ける。違えば保存全体を中止して競合を返し、ダイアログで「最新を読み込む／上書き」を選ばせる。
- **データの形**：全セル書式なしテキスト。値はすべて文字列、真偽値は `'TRUE'`/`'FALSE'`、日付は `YYYY-MM-DD`（`lib/dates.ts` で文字列のまま計算）。各行に `id`・`updated_at`・`updated_by`。設定やフラグは `settings` シートの key/value。
- **列を増やすとき**：`gas/Code.gs` の `SHEETS`、`lib/types.ts`、`lib/demo.ts` のシードをそろえて直す。使用中のシートには列を末尾に手で足すようユーザーに案内する。GAS を変えたら「Code.gs を貼り直して、デプロイを新しいバージョンで更新」してもらう。
- **接続情報**（GAS の URL・合言葉・名前）は初回接続画面で入力し、端末にだけ保存する。

## アプリの構造（`app/src/`）

<!-- 作りながら、ファイルごとの役割を 1 行ずつ追記する -->
- `App.tsx` — タブ、ヘッダー（↻ 更新・保存ボタン）、競合ダイアログ
- `lib/` — `types.ts` `api.ts` `demo.ts` `store.ts` `pending.ts` `dates.ts` `ids.ts` `model.ts` …
- `screens/` — 〈画面ごとに〉

## データ（スプレッドシート）

シート: 〈シート名を列挙〉（カラム定義は `gas/Code.gs` の `SHEETS` が正）。

## ドメインルール

<!-- 業務のルールをここに書く。あいまいな言葉（例：「仮」「古い」「不足」）は、どの状態が当てはまるかを定義して書く -->
- 〈ルール〉

## 開発ルール

- UI の文言・コメント・コミットメッセージは日本語。スマホ（幅 390px 前後）での見え方を優先する。
- 一人で開発しているので main に直接マージして push してよい（作業ブランチで作業 → main に fast-forward）。
- **公開リポジトリなので、次はコミットしない**: スプレッドシートの URL、GAS の Web アプリ URL、合言葉（APP_TOKEN）、個人データ。取り込み用の TSV などはリポジトリの外で渡す。
- ロジックを変えたら `lib/*.test.ts` にテストを足し、`docs/test-spec.md` の表も直す。`today()` に依存するテストは `vi.useFakeTimers()` + `vi.setSystemTime()` で日付を固定する。
- 変更後は `npm test` と `npm run build` を通してから push。push 後は Actions の成功を確認する。
- 画面を変えたら、デモモードで Playwright のスクリーンショットを撮って確認する。フォーム部品（特に `<input type="date">`）は iPhone Safari ではみ出しやすいので `min-width:0; max-width:100%` を付ける。Chromium で再現しないものは、実機での確認をユーザーに頼む。
- ルールの解釈が分かれそうなとき（どの状態が対象か）は、実装の前に対象と例を列挙して確認する。
- 今の動きを質問されたら、答える前にコードを読み、`ファイル:行` を示して説明する。記憶で答えない。
- 設定画面にバージョン表記を置き、リリースごとに上げる（ユーザーが更新を確かめられるように）。

## 今後の候補（未着手）

- 〈あとでやること〉
