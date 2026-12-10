# 同じ構成でアプリを作るための資料（blueprint）

もぐもぐスケジューラーの「Google スプレッドシート × Apps Script × ブラウザアプリ（GitHub Pages）」の構成を、
ほかのアプリにも使い回せるようにまとめたもの。Claude に新しいアプリを作ってもらうときに使う。

| ファイル | 中身 | 使い方 |
|---|---|---|
| [architecture.md](architecture.md) | システム体系（全体図、層ごとの役割と約束ごと、作る順番、ハマりどころ） | 人が読んで全体をつかむ。Claude にも読ませる |
| [kickoff-prompt.md](kickoff-prompt.md) | 新しいアプリを始めるときの指示文（設計 → 実装 → 追加要望） | 〈 〉を埋めて Claude に送る |
| [CLAUDE.template.md](CLAUDE.template.md) | 新しいリポジトリ用の CLAUDE.md のひな形 | 新リポジトリの直下に `CLAUDE.md` として置く |
| [Code.template.gs](Code.template.gs) | 汎用の Apps Script（シート作成・合言葉・JSON API・まとめて保存・楽観ロック） | `SHEETS` などを書き換えてスプレッドシートに貼る |

## 新しいアプリを作る手順（まとめ）

1. GitHub で新しいリポジトリを作る（公開でも可。ただし URL・合言葉・個人データはコミットしない）
2. Claude Code をそのリポジトリで開き、[kickoff-prompt.md](kickoff-prompt.md) のステップ 1 を送る
3. 設計書とモックを確認して直してもらう
4. ステップ 2 を送って Phase 1 を作ってもらう
5. 新しいスプレッドシートを作り、できた `gas/Code.gs` を貼って `setup` → ウェブアプリとしてデプロイ（手順は Claude が書く `docs/setup-gas.md`）
6. リポジトリの Settings → Pages → Source を「GitHub Actions」にする
7. スマホで公開 URL を開き、ウェブアプリ URL と合言葉を入れる →「ホーム画面に追加」
8. 使いながら要望を 1 つずつ出す

## このリポジトリの中の参考実装

| 役割 | ファイル |
|---|---|
| API 呼び出し・デモ切替 | `app/src/lib/api.ts` |
| 疑似サーバー（デモモード） | `app/src/lib/demo.ts` |
| 状態管理・未保存の変更・保存・競合 | `app/src/lib/store.ts` |
| 保存前の明細 | `app/src/lib/pending.ts` |
| 日付ユーティリティ | `app/src/lib/dates.ts` |
| 初回接続画面 | `app/src/screens/Setup.tsx` |
| ヘッダー・保存ボタン・競合ダイアログ・前面復帰時の再読込 | `app/src/App.tsx` |
| Apps Script（実物） | `gas/Code.gs` |
| 公開ワークフロー | `.github/workflows/deploy.yml` |
| 設計書・テスト仕様書・セットアップ手順の書き方の例 | `docs/basic-design.md`・`docs/test-spec.md`・`docs/setup-gas.md` |
