# LP Frame Studio

美容室のホットペッパービューティー掲載URLを起点に、**予約に絞った1枚のLP**と、**初めての人が店を知るための5ページの公式サイト**を制作するツールです。同じ店舗情報を使いながら、LPには予約までの流れを、公式サイトには料金・スタイル・スタッフ・アクセスをまとめます。

AIに渡す制作手順は [SKILL.md](SKILL.md) にまとめています。

## 店舗URLから制作する

Node.js 18以上を使います。リポジトリのルートで、`<店舗の掲載URL>` を自店または制作を依頼された美容室の掲載URLに置き換えて実行します。

```sh
node scripts/lp.mjs import "<店舗の掲載URL>" --out projects/my-salon
```

1. 店舗名、営業時間、アクセス、メニューなどを `source.json` に保存します。取得した写真は `photos.html` で一覧できます。写真が不要なら `--no-photos` を指定します。
2. LP用の `frame.json` と公式サイト用の `site.json` ができます。担当者が原稿を整え、料金や条件を確認し、使う写真を選びます。掲載文は事実確認の資料として扱い、写真は店舗と被写体が利用を認めたものを選んでください。
3. 編集した原稿を検査し、HTMLを生成します。

```sh
node scripts/lp.mjs validate projects/my-salon
node scripts/lp.mjs build projects/my-salon
node scripts/lp.mjs validate projects/my-salon --site
node scripts/lp.mjs site projects/my-salon
```

LPは `projects/my-salon/index.html`、公式サイトは `projects/my-salon/site/index.html` をブラウザで開いて確認します。

## 必要な画像を追加する

画面を組み立ててから不足しているイメージ素材だけを生成できます。次のコマンドは、フレームに残っている画像枠の指示を `codex-image-brief.md` に書き出します。

```sh
node scripts/lp.mjs images projects/my-salon
```

画像生成を利用できるCodex CLIを設定済みの場合は、末尾に `--run` を加えて生成を実行できます。公式サイト用の画像は `--site`、対象の画像枠を指定する場合は `--only` を使います。取り込んだ実写のファイルは生成の対象外です。

## 実装の見どころ

- **取材メモと原稿を分離**　取り込んだ事実と、LP・公式サイトで編集する原稿を別ファイルに保存します。同じ店舗を再度取り込んでも、既存の原稿は保持します。
- **素材の出所を追跡**　画像ごとに掲載元と用途を記録し、公式サイトには選んだ画像だけをコピーします。店内やスタッフの紹介には店舗が確認した実写を使えます。
- **静的HTMLを出力**　Node.jsが必要なのは制作時です。公式サイトはトップ、メニュー、ヘアスタイル、スタッフ、店舗案内の5ページで構成されます。
- **AIとの分担**　[SKILL.md](SKILL.md) に編集の手順をまとめています。原稿や写真の選定を対話しながら進められます。MCP対応のクライアントからは `node mcp/server.mjs` で同じ取り込み・検査・サイト生成処理を呼び出せます。

掲載ページのHTML構造が変わると、取得できる項目も変わります。公開前に、店舗名・金額・予約先を掲載元と照合してください。
