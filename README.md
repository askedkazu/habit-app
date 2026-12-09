# ちょいステップ習慣（MVP）

**▶ アプリを開く：https://askedkazu.github.io/habit-app/**

「超低ハードルな達成記録」と「証拠写真からのAIテスト自動生成」を組み合わせた習慣化支援Webアプリです。
HTML / CSS / JavaScript のみで動作し、ビルドは不要です。

## ファイル構成

| ファイル | 内容 |
| --- | --- |
| `index.html` | 画面構造（Tailwind CSS を CDN で読み込み） |
| `style.css` | 共通部品・アニメーションの追加スタイル |
| `app.js` | 画面遷移、ショートステップ、写真処理、Gemini API 呼び出し、クイズ採点、アカウント同期 |
| `firebase-config.js` | アカウント機能用の Firebase 設定（未設定ならログイン機能なし） |
| `admin.html`, `admin.js` | 管理者ページ（証拠写真・アンケートの答え・記録を匿名IDで一覧） |
| `build.py` | 1ファイル版 `habit-app.html` を作るスクリプト |
| `sw.js` | Service Worker。アプリを閉じていても通知を受け取って表示する |
| `manifest.webmanifest`, `icons/` | ホーム画面に追加したときのアプリ名・アイコン |
| `scripts/send-reminders.mjs` | リマインド通知を送るスクリプト（GitHub Actions から実行） |
| `scripts/cleanup-photos.mjs` | 60日たった証拠写真を消すスクリプト（GitHub Actions から実行） |
| `scripts/sync-calendars.mjs` | カレンダーの予定（埋まっている時間帯）を読み込むスクリプト（GitHub Actions から実行） |
| `.github/workflows/notify.yml` | 15分ごとにカレンダーの読み込みと通知を実行する |

## 起動方法

カメラ起動や `fetch` を確実に動かすため、ローカルサーバー経由で開いてください。

```bash
cd habit-app
python3 -m http.server 8000
# → http://localhost:8000 をブラウザで開く
```

スマホ実機で試す場合は、PCと同じWi-Fiに繋いで `http://<PCのIPアドレス>:8000` を開きます
（`capture` 属性によるカメラ起動は HTTPS でなくても動作しますが、環境によっては HTTPS が必要です）。

## 使い方

1. 右上の ⚙️ から **Gemini APIキー** を入力して「保存」（[Google AI Studio](https://aistudio.google.com/apikey) で取得）
2. **STEP1**：「机に座った」などを1つ以上チェック →「達成！次へ進む」
3. **STEP2**：教科書・ノートを撮影（または写真を選択）→「写真を送信して問題生成」
4. **STEP3**：AIが作った4択3問に回答。1問ごとに正解／不正解と解説を表示
5. 全問終了で「テストクリア！習慣達成！」→ 連続日数・累計が更新されます

APIキーがなくても「APIキーなしでデモ問題を試す」で画面の流れを確認できます。

## Gemini API 連携の仕組み（`app.js`）

- エンドポイント: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`
- APIキーは `x-goog-api-key` ヘッダーで送信
- 画像は送信前に長辺1280pxのJPEGへ縮小し、`inline_data`（Base64）で送信
- `responseMimeType: "application/json"` と `responseSchema` で
  `{ topic, questions: [{ question, choices[4], answerIndex, explanation }] }` 形式のJSONを強制
- 応答は検証してから表示し、選択肢はシャッフルして正解位置の偏りを防止

## 注意

- APIキーはブラウザの localStorage に平文で保存されます。MVP・個人利用向けの実装です。
  公開サービスにする場合は、APIキーをサーバー側に置きプロキシ経由で呼び出してください。
- 保存データ（APIキー、追加したステップ、達成履歴）は端末のブラウザに保存されます。ログイン中はアカウント（Firestore）にも保存され、端末間で共有されます。

## 写真なしで記録 → あとで報告

- 証拠写真の画面の「写真なしで記録する（あとで報告）」で、写真とテストなしでもその日は達成になる（記録に `pending: true`）
- ホームの「📸」カードや記録の「📸 写真を報告」から、その記録の教材のまま写真を送って確認テストを受けられ、
  結果でその記録（テーマ・正解数）を更新する
- 記録はアカウントに「追加」で同期しているため、更新前の記録は `arrayRemove` で消し、読み込み時も同じ `ts` の記録は1つにまとめる

## 利用状況の集計（アナリティクス）とプライバシー

- Firebase の Google アナリティクス（`firebase-config.js` の `measurementId`）で、操作の回数を集計する。
  Firebase コンソール →「Analytics」→「イベント」で見られる（反映まで最大24時間ほど。「DebugView」ならすぐ確認できる）
- 送るのは操作の種類と数字だけ。名前・メールアドレス・アンケートの答え・記録の中身・写真は送らない
- 主なイベント：`app_open` / `login` / `sign_up` / `survey_complete` / `flow_start` / `steps_done` / `study_recorded` /
  `quiz_generate_start` / `quiz_generate_success`（model・seconds）/ `quiz_generate_error`（reason）/ `quiz_complete` /
  `photo_skip` / `photo_report_start` / `demo_quiz` / `plan_add` / `notify_enable` / `notify_disable` / `calendar_link` / `calendar_unlink`
- 設定タブの「🔒 プライバシー」で送信をオフにできる（端末ごと）。「プライバシーと利用状況について」で、保存するもの・
  管理者が見られること・外部に送るものを説明している

## 証拠写真の保存と管理者ページ

- テストを解き終えたとき、証拠写真を長辺480px・JPEG画質0.6に縮めて（1枚数十KB）、
  匿名ID（uid）・日時・教材名・テーマ・正解数と一緒に Firestore の `photos` に保存する（Firebase Storage は使わない＝無料プランのまま）
- 利用者は設定タブの「🔒 プライバシー」で保存をオフにできる（`users/{uid}.savePhotos`）。証拠写真の画面とプライバシーのページで案内している
- 保存から60日たった写真は GitHub Actions（`scripts/cleanup-photos.mjs`）が自動で消す
- **管理者ページ**：`https://askedkazu.github.io/habit-app/admin.html`。証拠写真と、利用者ごとのアンケートの答え・教材・記録を
  「利用者 #uidの先頭6文字」で一覧できる。読めるのは Firestore のルールで管理者にしたアカウントだけ
- Firestore のルール（`管理者のUID` は、管理者ページにログインすると表示されるUIDに置き換える）：
  ```
  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      function isAdmin() {
        return request.auth != null && request.auth.uid == "管理者のUID";
      }
      match /users/{uid} {
        allow read, write: if request.auth != null && request.auth.uid == uid;
        allow read: if isAdmin();
      }
      match /photos/{id} {
        allow create: if request.auth != null && request.resource.data.uid == request.auth.uid;
        allow read, delete: if isAdmin();
      }
      match /feedback/{id} {
        allow create: if request.auth != null && request.resource.data.uid == request.auth.uid;
        allow read, delete: if isAdmin();
      }
    }
  }
  ```
- **フィードバック**：設定タブの一番下から、種類（不具合／こうしてほしい／その他）と文章を `feedback` に送る（ログイン中のみ）。
  管理者ページの「💬 フィードバック」で読み、「対応済みにして消す」で消せる

## 問題モード

- 画面上の「📝 問題モード」（ホームの「📝 問題モードにする」）でワンタップで切り替え。もう一度押すと通常に戻る。モードは端末ごとに覚える
- 紫系の配色に変わり、下のタブを隠して、ホームが「写真 → テスト」をくり返す専用の画面になる
  （今日解いた問題数・正解率、📷 撮って問題を作る／🖼️ アルバムから、教材、問題の数、撮ったらすぐ作る、最近の結果）
- 「撮ったらすぐ問題を作る」がオンなら、写真を撮った（選んだ）時点で自動で問題を作る
- 解き終わったら「📷 次の写真で問題を作る」（すぐカメラ）か「🔁 同じ写真で別の問題」（前に出した問題を避けるようAIに伝えて作り直す。
  管理者用の写真は二重に保存しない）。連続日数の演出は出さず、点数を大きく出す
- 記録には「📝 問題だけ」と付き、その日の達成にも数える

## 使い方ガイド

- はじめてのアンケートのあとに、6枚のカード（ようこそ・ちょいステップ・勉強の記録・写真→AIテスト・問題モード・続けるコツ）を出す。
  「次へ」「戻る」、左右のスワイプ、「スキップ」でめくれる。iPhone の Safari で開いている人には「ホーム画面に追加」も案内する
- 見たかどうかは `profile.guideSeen`（アカウントにも同期）。設定タブの「📖 使い方ガイドを見る」でいつでも見直せる

## 問題のレベルと類題

- **問題のレベル**（問題の数の下で選ぶ。アカウントに同期）
  - 確認：写真に書いてあることを確かめる、やさしい問題（以前の動き）
  - 理解（既定）：「なぜ？」「どういう意味？」を聞く。写真の文を丸写しせず言いかえる
  - 応用：写真の考え方・公式・文法を使って解く新しい問題（数字や例文を変える）
- **類題**：もとの問題の文字だけをAIに渡し、同じ考え方で数字や場面を変えた問題を作る（写真は送らないので速い）
  - 解いている途中：間違えたら「この問題の類題を次に出す」で、類題を1問、次の問題として差し込む
  - 結果画面：「間違えた問題の類題を解く」（全問正解なら「類題で力だめし」）で、問題の数ぶんの類題テストを解く。記録には `kind: "similar"` で残し、証拠写真は保存しない

## スマホ断ちモード

勉強記録のタイマーの下にある「📵 スマホ断ち」をオンにしてタイマーを始めると、集中モードがスマホ断ち仕様になります。

- 時間は「止めるまで」か 15・25・45・60分。分数を選ぶと残り時間を表示し、0になると自動で止めて記録します
- 傾きセンサーで「画面を下にして置いた」かを判定。持ち上げてもタイマーは止まらず、10秒以内に伏せ直せばセーフ、過ぎたら「触った回数」に1回数えます
- アプリから離れた時間（3秒以上）は「よそ見」として数えます
- iPhone はセンサーの許可が必要（スタート時に聞きます）。センサーのない端末では、よそ見だけ数えます
- 終わると結果（時間・触った回数・よそ見）を表示し、次の記録に `detox` として保存します

## 偏差値ノート（`hensachi.html`）

**▶ 開く：https://askedkazu.github.io/habit-app/hensachi.html**

定期テストの点数から校内偏差値・全国偏差値（推定）を出し、志望校とくらべるページ（中学生・高校生）。ちょいステップとは別のページ。

- **保存先**：まず端末の localStorage（`hensachi-note-v1`）に保存し、さらに
  - 公開URLで **Googleでログイン** しているとき：ちょいステップと同じ Firebase の `users/{uid}` の `hensachi` 欄
    （`{ profile, records: {id: 記録}, goals: {id: 志望校} }`）。ちょいステップは `merge` で書くので互いに消し合わない。
    今の Firestore のルール（本人だけ読み書き＋管理者は読める）のままで動く。ちょいステップでログイン済みなら、こちらも自動でログイン状態になる
  - claude.ai のアーティファクトで開いたとき：claude.ai の db（`data/users/<id>/…`、本人だけが読める場所）
- **仮の記録**：入力フォームの「だいたいの値で入れておく」で、自己採点・平均点の予想などを `provisional: true` で保存。
  一覧に「仮」と出し、「📬 結果が返ってきた！本当の値に直す」で同じ記録を直せる（直すと仮が外れる）
- **学校の偏差値の自動計算**：「模試の結果から自動で計算する」をオンにすると、模試ごとに前後120日以内でいちばん近い定期テスト
  （仮ではないもの）と組にして、学校の偏差値 ≒ 模試の偏差値 −（校内偏差値 − 50）× ちらばりの比 を出し、平均して使う
  （`estimateSchoolH()`）。手で入れた値は残し、オフにすると戻る
- **おすすめの学校**（志望校タブ）：地域・偏差値（いまの値が入る）・希望を入れて「AIでさがす」。ちょいステップと同じ Firebase AI Logic の Gemini に
  Google検索（`tools: [{ googleSearch: {} }]`）を付けて、チャレンジ校（+3〜+7）・実力相応校（−2〜+2）・安全校（−7〜−3）を調べさせる。
  お願いの文と答えの読み取りは `buildSchoolPrompt()` / `parseSchoolSuggestions()`。「検索で見つかった数字だけ・出どころのサイト名を書く」と指示し、
  画面でも「AIが調べた目安・要確認」と出す。調べたページのリンクと、Google検索の候補（決まりで表示が必要）も出す。
  ログイン中だけ使える（ゲスト・アーティファクトでは使えない）。軽いモデル → だめなら gemini-3.8-flash の順。地域は `profile.region` に保存
  - **Firebase の無料プラン（Spark）では Google検索付きのAIは使えない**（429 の回数の上限になる。検索なしの問題作りは使える）。
    そのため、検索付きが回数の上限で断られたら**検索なし**（AIの知識だけ）で答えさせ、「古い・まちがいが多い目安」と強く注意し、
    学校ごとに「🔎 調べる」（Google検索へのリンク）を出す。断られたら1日は検索付きを試さない（`hensachi-note-v1-nosearch-until`）。
    Blaze プランにすれば、次の日から自動で検索付きに戻る
- **中学生／高校生**：「わたしの学校」で切りかえる（`profile.stage`）。高校生のときは
  - 「学校の偏差値」を「学校の平均偏差値（模試）」として聞く（大学受験の模試での学校の平均。分からなければ高校の偏差値から5〜10引いた数が目安）。
    推定の偏差値は「模試の基準」と表示し、学校のタイプは「入試がある、ふつうの高校」（比0.7）を最初に選ぶ
  - 教科の候補（数学Ⅰ・英語コミュニケーションⅠ など）、志望校の入力（〇〇大学 〇〇学部・ボーダー偏差値）を高校向けにし、
    「大学の偏差値は模試の会社でかなりちがう（進研模試は全統模試より高めに出やすい）」の注意を出す
- **ゲスト**：はじめて開くと「Googleでログイン」か「ゲストではじめる」を選ぶ。ゲストはログインせず、記録はその端末だけ（`hensachi-note-v1-guest`）。
  Firebase の匿名ログインは使わない（ちょいステップまでゲストでログイン状態になり、AIの問題作成が使えてしまうため）。
  「Googleでログインして引き継ぐ」でログインすると、端末の記録をアカウントへ足す
- 端末で初めてそのアカウントと同期するときだけ、端末にある記録をアカウントへ足す（`hensachi-note-v1-synced-uid` で記録）。
  同期済みの端末ではアカウントの内容を正とし、ほかの端末で消したものを生き返らせない。ログアウトすると端末のデータは消す（アカウントには残る）

| ファイル | 内容 |
| --- | --- |
| `hensachi.html` | 画面（テスト／グラフ／志望校の3タブ）とログイン・同期。Tailwind なし。`firebase-config.js` を読み込む |
| `hensachi-calc.js` | 計算だけの部分（画面に触らない）。`node --test tests/hensachi-calc.test.js` で試せる |

- **校内偏差値** = 50 + 10 ×（自分の点 − 平均点）÷ 標準偏差
  - 標準偏差が分からないときは、**順位**（人数とあわせて「上から何%か」→ 正規分布の位置）→
    **最高点と最低点**（N人の「範囲 ÷ 標準偏差」の期待値で割る）→ **目安**（満点の17%、満点300以上の合計は14%）の順に使う
- **全国偏差値（推定）** = 学校の偏差値 +（校内偏差値 − 50）× ちらばりの比（入試なしの学校 1.0、入試ありの学校 0.7）。
  ±(2 + |校内偏差値−50|×0.15) を「だいたいの幅」として出す
- 1回分の代表は「合計」「5教科」などの行があればそれ、なければ教科の平均。**模試**は偏差値をそのまま使う（推定ではない）
- **志望校**：いちばん新しい記録の偏差値との差で判定（◎合格圏 +3以上／○ぎりぎり 0〜+3／△あと少し −3〜0／▲がんばりどころ −7〜−3／☆大きく伸ばすチャンス）。
  最新の定期テストに合計の行（または1教科だけ）があれば、「何点取れば届くか」も出す
- どれも目安。志望校の偏差値は出どころ（塾・模試の会社）で基準がちがうので、画面でもそう説明している

## 開発の流れ（機能を追加するとき）

1. 分割版（`index.html` / `style.css` / `app.js`）を編集する
2. `python3 build.py` を実行して、1ファイル版 `habit-app.html` を作り直す
3. 普段は `habit-app.html` をダブルクリックで開いて使う

## アカウント機能（Googleログインで端末間共有）の設定

1. [Firebase コンソール](https://console.firebase.google.com/) でプロジェクトを作成
2. **Authentication** →「始める」→ ログイン方法で **Google** と **メール / パスワード** を有効化
   （Googleアカウントがない人は、メールアドレスとパスワードでアカウントを作れる）
3. Authentication → 設定 → **承認済みドメイン** に `askedkazu.github.io` を追加
4. **Firestore Database** → データベースを作成 → **ルール** に次を貼り付けて公開
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
5. プロジェクトの設定 → マイアプリ → ウェブアプリ（`</>`）を追加し、表示された `firebaseConfig` を `firebase-config.js` に貼り付ける
6. **AI Logic** →「始める」→ **Gemini Developer API** を選んで有効化
   （これで利用者はAPIキー不要。ログインするだけで問題を生成できる）
7. **App Check**（AIを他のサイトから勝手に使われないようにする）
   - [Google Cloud の reCAPTCHA（Fraud Defense）](https://console.cloud.google.com/security/recaptcha) で
     種類「ウェブ」、ドメイン `askedkazu.github.io` のキーを作成（チェックボックスのチャレンジはオフ）
   - Firebase → セキュリティ → App Check → アプリ → ウェブアプリに **Fraud Defense** でそのキーを登録
   - キーIDを `firebase-config.js` の `FIREBASE_APP_CHECK.siteKey` に設定

- Firebase 設定済みで公開URLから開いた場合、問題生成は Firebase AI Logic 経由（APIキーはプロジェクト側で管理、利用料もプロジェクト持ち）。
  ファイルを直接開いた場合や Firebase 未設定の場合は、従来どおり自分の Gemini APIキーで動作する
- データは `users/{uid}` に保存（APIキー、モデル、追加ステップ、教材、達成履歴、記録〔テーマ・正解数・教材・勉強時間〕）
- ログインは公開URL（GitHub Pages）や `localhost` で開いたときに使えます。ファイルを直接開いた場合（file://）は使えません
- ログアウトすると、その端末に保存されたデータは消去されます（アカウントには残ります）

## リマインド通知の設定

毎日決まった時刻に「今日のちょいステップ」を通知します。その日に達成するまで、間をあけて送り直します。
通知は GitHub Actions が15分ごとに確認して送るため、数分〜15分ほど遅れることがあります。

- 1回目：設定した時刻（3時間以上遅れたらその日は送らない）
- 送り直し：まだ達成していなければ 30分／1時間／2時間ごとに、1日 2／3／5 回まで（既定は1時間ごと・3回）。
  23時以降は送り直さない。最後の1回は連続記録の話にする
- 勉強の予定の前：アプリに入れた予定の開始15分前ごろ（オフにもできる）
- 達成した日は、それ以降は送らない
- 判定は `scripts/send-reminders.mjs` の `decideReminder()`（Firestore やFCMに触らないので単体で試せる）

1. Firebase → プロジェクトの設定 → **Cloud Messaging** →「ウェブ プッシュ証明書」で **鍵ペアを生成**し、
   公開鍵を `firebase-config.js` の `FIREBASE_VAPID_KEY` に設定
2. Firebase → プロジェクトの設定 → **サービス アカウント** →「新しい秘密鍵の生成」で JSON をダウンロード
3. GitHub のリポジトリ → Settings → Secrets and variables → Actions →「New repository secret」で、
   名前 `FIREBASE_SERVICE_ACCOUNT`、値に JSON の中身を丸ごと貼り付け
4. iPhone は「ホーム画面に追加」したアプリから開き、「この端末で通知を受け取る」を押す

- 通知の宛先（FCMトークン）・通知時刻・タイムゾーンは `users/{uid}` に保存
- ログアウトすると、その端末への通知は止まる
- GitHub は、リポジトリに60日間更新がないと定期実行を自動で止めます（Actions タブから再開できます）

## 勉強の予定とカレンダー連携

- ホームの「📅 今日の勉強の予定」と記録タブの「これからの予定」から、勉強の予定（日にち・時刻・時間・教材）を
  **このアプリの中に**追加・削除できる。予定は `users/{uid}.plans` に保存して端末間で共有（30日より前のものは消す）
- 設定タブの「📅 カレンダー連携」で、予定の入っている時間帯を**読むだけ**で取り込み、空き時間をおすすめする
  （「＋ この時間で予定に入れる」でアプリの予定にできる）。外部のカレンダーには書き込まない
- **Google カレンダーはワンタップ**：Google の許可画面で「許可」するだけ。ブラウザから Google Calendar API の
  `freeBusy`（空き時間情報）と `calendarList` だけを読む（スコープ：`calendar.freebusy`、`calendar.calendarlist.readonly`）。
  許可は約1時間で切れるので、アプリを開いたときに有効なら自動で、切れていれば「予定を読み込み直す」で読み直す
  - 事前に Google Cloud で **Google Calendar API を有効化**し、**OAuth 同意画面（Google Auth Platform）**にスコープを追加しておく
- **iPhone（iCloud）・Outlook、または Google の予備**：カレンダーの **iCal 形式のURL** を貼る
  - 対応：Google カレンダー（iCal 形式の非公開URL）、iPhone / iCloud（公開カレンダーのリンク）、Outlook（予定表の公開 → ICS）
  - 読み込みは GitHub Actions（`scripts/sync-calendars.mjs`）が1時間に1回（URLを登録した直後は次の15分ごとの実行で）行う。
    ブラウザからは他サイトのカレンダーを直接読めないため
  - 保存するのは今日から8日分の「埋まっている時間帯」だけ（予定の名前・場所・内容は保存しない）。終日の予定と「予定なし」の予定は除く
  - おすすめはアンケートの「勉強しやすい時間帯」「1日の目標時間」から決める。希望の時間帯が埋まっていれば 7〜23時の空き → 5分だけ、の順に探す
  - 予定を追加するとき、カレンダーの予定やほかの勉強の予定と重なっていれば注意を出す
