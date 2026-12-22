# 信頼性工学 2026 授業資料

日本大学 情報科学専攻「信頼性工学」2026年度の授業資料を公開するリポジトリです。教科書『ディペンダビリティ保証入門』（コロナ社）の紹介、各回のスライド、HEPTA-SAT シミュレーターを掲載します。

## 構成

- `index.html`：授業と教科書の紹介、シミュレーターおよび各回のスライドへのリンク
- [15分チュートリアル](https://yutakajssst.github.io/reliability-engineering/simulator.html#tutorial)　衛星の構成と給電、放出を確認した後、各班で正常時と異常時を比較します。観測結果と分析メモは再読み込みの前にテキストファイルで保存してください。
- `simulator.html`：第11〜13回の総合演習向け HEPTA-SAT ブラウザ版シミュレーター（36秒の導入、正常時と故障時の比較、放出実験、情報科学班と電子班の要求テストを収録した単一 HTML。授業内限定図は使用せず、オリジナルの SVG/Canvas 描画のみで構成）
- `slides/sim_tutorial.html`：HEPTA-SAT シミュレーターの使い方と安全分析検証の手引きスライド（学生配布用25枚。2〜8枚目は導入、9〜25枚目は操作説明書。講師用の解答例とノートは含まない）
- `slides/lecNN.html`：各回のスライド（学生配布用。演習の解答例と講師ノートは含まない）
- `slides/deck.css`、`slides/deck.js`：スライドの表示と発表モード
- `slides/img/`：スライドで使う図
- `tools/build.mjs`、`tools/index.template.html`：上のHTMLを作るスクリプトとトップページのひな形

`index.html`、`slides/lecNN.html`、`slides/sim_tutorial.html` は生成物です。直接は編集しません。

## 更新

スライドの元データは、別リポジトリ `assurance_book_tex` の `lecture2026/slides/lectures/lecNN.json` です。回を追加・修正したら、次を実行します。

```bash
node tools/build.mjs                      # ../assurance_book_tex を参照
node tools/build.mjs /path/to/lecture2026/slides   # 場所が違う場合
```

追加のパッケージは不要です（Node.js 18以降）。`role` が `answer` のスライドと講師ノートは出力しません。また、外部再配布不可の図（山﨑研究室提供のHEPTA-SAT構成図）、授業内限定のMiro URL、受講生個人名は公開版では省略・匿名化します。公開する最終回は環境変数 `MAX_LECTURE`（既定: `13`）で制御します。授業予定の表は、第1回の「授業スケジュール」と各回の題名から作ります。

`simulator.html` を更新する場合は、`assurance_book_tex/lecture2026/hepta-sat/simulator.html` からコピーします。同ファイルはオリジナルの SVG/Canvas 描画のみを用いており、授業内限定図の外部再配布を含みません。

## 公開

GitHub Pages で、`main` ブランチのルートを公開します。

## スライドの操作

- 通常は、縦に並んだスライドをスクロールして読む
- `F` キーまたは「発表モード」で、1枚ずつ全画面で表示する。`←` `→` でページ送り、`Esc` で終了
- 印刷すると、1枚が1ページになる
