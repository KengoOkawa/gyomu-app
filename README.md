# 業務アプリ

個人用の業務アプリ（PWA）。ビルドなしの HTML / CSS / JavaScript。

- データは利用者の OneDrive のアプリ専用フォルダに保存し、端末の中（IndexedDB）にも控えを持つ。**このリポジトリにデータは含まれない**
- サインインは Microsoft の個人用アカウント（MSAL Browser 5.24.0、`vendor/` に同梱。ライセンスは `vendor/MSAL-LICENSE.txt`）
- 許可は `Files.ReadWrite.AppFolder`（アプリ専用フォルダの中だけ）
- `?demo` を付けて開くと、架空のデータで動くお試しモード（サインインなし・OneDriveに保存しない）

## ファイル

| ファイル | 役割 |
|---|---|
| `index.html` / `css/app.css` | 画面の枠と見た目 |
| `js/main.js` | 起動・画面の切り替え |
| `js/store.js` / `js/db.js` | データの置き場（端末の中の保存） |
| `js/sync.js` / `js/auth.js` | OneDrive との同期・サインイン |
| `js/inbox.js` | 受け取り箱（外から置かれた変更）の取り込み |
| `js/lock.js` | パスコード |
| `js/model.js` | 組・名簿・在籍異動・担当授業・座席の読み方 |
| `js/attendance.js` / `js/calendar.js` | 担任の出欠の記録と累計／祝日と授業日の計算 |
| `js/lessonrec.js` | 授業の記録（その日の授業・出欠・欠課時数・指名のくじ・授業メモ・休講と追加） |
| `js/views/` | 朝礼・終礼・授業・名簿・座席・設定の画面（`grid.js` は座席の並びの共通部品） |
| `js/demo.js` | お試しモードの架空のデータ |
| `sw.js` | 電波がなくても開けるようにする（サービスワーカー） |
| `redirect.html` | サインイン画面からの戻り先 |
