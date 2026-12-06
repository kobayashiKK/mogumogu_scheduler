# もぐもぐスケジューラー

離乳食の献立づくりをサポートするスマホ向け Web アプリ。
データは Google スプレッドシート（Apps Script 経由）に保存し、夫婦で共有する。

| フォルダ | 内容 |
|---|---|
| `app/` | アプリ本体（Vite + React + TypeScript）。GitHub Pages で公開 |
| `gas/Code.gs` | スプレッドシートに貼る Apps Script（シート作成・API） |
| `docs/basic-design.md` | 基本設計書 |
| `docs/setup-gas.md` | スプレッドシート／Apps Script／GitHub Pages のセットアップ手順 |
| `docs/images/` | 画面イメージ |

## 開発

```bash
cd app
npm install
npm run dev     # http://localhost:5173 （初回画面の「デモモード」でサンプルデータを使って試せる）
npm test        # ユニットテスト
npm run build   # dist/ に出力
```

main ブランチに push すると GitHub Actions が GitHub Pages に公開する。
