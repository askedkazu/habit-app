// 偏差値の計算のテスト。実行: node --test tests/hensachi-calc.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const H = require("../hensachi-calc.js");

const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) < eps, `${a} ≒ ${b}`);

test("正規分布の関数", () => {
  near(H.normCdf(0), 0.5, 1e-6);
  near(H.normCdf(1), 0.8413, 1e-3);
  near(H.normInv(0.975), 1.96, 1e-3);
  near(H.normInv(0.5), 0, 1e-9);
  near(H.normInv(0.01), -2.326, 1e-3);
});

test("標準偏差が分かれば、教科書どおりの式", () => {
  const r = H.schoolHensachi({ score: 80, avg: 60, sd: 10, max: 100 }, 200);
  assert.equal(r.method, "sd");
  near(r.t, 70);
  near(r.percentile, 2.28, 0.05); // 上位約2.3%
  assert.equal(r.estRank, 5);
});

test("平均点ちょうどなら50", () => {
  near(H.schoolHensachi({ score: 62, avg: 62, max: 100 }, 150).t, 50);
});

test("順位から：200人中1番と200番は対称、真ん中は50", () => {
  const top = H.schoolHensachi({ score: 95, avg: 60, rank: 1 }, 200);
  const last = H.schoolHensachi({ score: 20, avg: 60, rank: 200 }, 200);
  assert.equal(top.method, "rank");
  near(top.t + last.t, 100, 1e-6);
  near(H.schoolHensachi({ score: 60, avg: 60, rank: 100.5 }, 200).t, 50, 1e-6);
  assert.equal(top.estRank, 1);
  assert.ok(top.sd > 0); // 点数から標準偏差も逆算できる
});

test("最高点・最低点から標準偏差を見積もる", () => {
  const r = H.schoolHensachi({ score: 70, avg: 60, hi: 100, lo: 20 }, 100);
  assert.equal(r.method, "range");
  near(r.sd, 80 / H.rangeFactor(100), 1e-9);
  near(H.rangeFactor(30), 4.08, 0.05); // 30人なら 範囲 ≒ 標準偏差の約4倍
});

test("何もなければ目安の標準偏差（満点の17%、合計は14%）", () => {
  const r = H.schoolHensachi({ score: 77, avg: 60, max: 100 }, 100);
  assert.equal(r.method, "guess");
  near(r.t, 60);
  near(H.defaultSd(500), 70, 1e-9);
});

test("入力が足りなければ null", () => {
  assert.equal(H.schoolHensachi({ score: 70 }, 100), null);
});

test("全国偏差値の推定と、志望校に必要な点数", () => {
  near(H.toNational(60, 50, "none").value, 60);
  near(H.toNational(60, 62, "exam").value, 69);
  near(H.toNational(50, 62, "exam").value, 62);
  // 学校の偏差値62・入試あり・平均300点・標準偏差70 で全国65に届くには
  const need = H.neededFor(65, 62, "exam", 300, 70, 500);
  near(need.t, 50 + 3 / 0.7);
  near(need.score, 300 + (3 / 0.7) / 10 * 70);
  assert.equal(need.overMax, false);
});

test("判定", () => {
  assert.equal(H.judge(5).key, "safe");
  assert.equal(H.judge(0).key, "ok");
  assert.equal(H.judge(-2).key, "near");
  assert.equal(H.judge(-5).key, "push");
  assert.equal(H.judge(-10).key, "far");
});

test("1回分のまとめ：合計の行があればそれを使う", () => {
  const profile = { schoolH: 55, schoolType: "none", count: 160 };
  const rec = { kind: "school", rows: [
    { name: "国語", score: 70, avg: 60, sd: 10, max: 100 },
    { name: "5教科合計", score: 380, avg: 300, sd: 40, max: 500 },
  ] };
  const s = H.summarize(rec, profile);
  near(s.school, 70);
  near(s.national, 75);
  assert.equal(s.basis, "5教科合計");
  assert.ok(s.pointRow);
});

test("1回分のまとめ：合計がなければ教科の平均、模試は本物の偏差値", () => {
  const profile = { schoolH: 50, schoolType: "none", count: 100 };
  const s = H.summarize({ kind: "school", rows: [
    { name: "国語", score: 70, avg: 60, sd: 10 },
    { name: "数学", score: 50, avg: 60, sd: 10 },
  ] }, profile);
  near(s.school, 50);
  assert.equal(s.pointRow, null);
  const m = H.summarize({ kind: "moshi", rows: [{ name: "国語", hensachi: 58 }, { name: "3教科", hensachi: 61 }] }, profile);
  assert.equal(m.national, 61);
  assert.equal(m.estimated, false);
});

test("模試と定期テストから学校の偏差値を逆算", () => {
  const school = (date, score, extra) => ({ kind: "school", date, rows: [{ name: "5教科合計", score, avg: 300, sd: 50, max: 500 }], ...extra });
  const moshi = (date, h, extra) => ({ kind: "moshi", date, rows: [{ name: "5教科", hensachi: h }], ...extra });
  // 校内偏差値60（350点）・模試58、入試なし（比1.0）→ 学校の偏差値 48
  let r = H.estimateSchoolH([school("2026-07-01", 350), moshi("2026-07-20", 58)], { schoolType: "none" });
  near(r.value, 48);
  assert.equal(r.pairs.length, 1);
  // 入試あり（比0.7）→ 58 − 10×0.7 = 51
  near(H.estimateSchoolH([school("2026-07-01", 350), moshi("2026-07-20", 58)], { schoolType: "exam" }).value, 51);
  // 2組なら平均。それぞれ近いほうの定期テストと組む
  r = H.estimateSchoolH([
    school("2026-05-20", 350), moshi("2026-06-01", 58), // 60 → 48
    school("2026-10-15", 300), moshi("2026-10-25", 52), // 50 → 52
  ], { schoolType: "none" });
  near(r.value, 50);
  // 日にちが離れすぎ・仮の記録は使わない
  assert.equal(H.estimateSchoolH([school("2026-01-01", 350), moshi("2026-08-01", 58)], {}), null);
  assert.equal(H.estimateSchoolH([school("2026-07-01", 350, { provisional: true }), moshi("2026-07-20", 58)], {}), null);
  assert.equal(H.estimateSchoolH([school("2026-07-01", 350)], {}), null);
});

test("おすすめの学校：お願いの文と、AIの答えの読み取り", () => {
  const prompt = H.buildSchoolPrompt({ stage: "chu", region: "神奈川県 横浜市", hensachi: 58.2, memo: "共学" });
  assert.ok(prompt.includes("神奈川県 横浜市") && prompt.includes("高校受験") && prompt.includes("61〜65"));
  assert.ok(H.buildSchoolPrompt({ stage: "kou", region: "関東", hensachi: 55 }).includes("大学・学部"));

  const text = '検索しました。\n```json\n{"schools":[' +
    '{"name":"A高校","band":"challenge","hensachi":63,"area":"横浜市","type":"公立","note":"進学","source":"サイトX"},' +
    '{"name":"A高校","band":"match","hensachi":58,"area":"","type":"","note":"","source":""},' + // 名前が重複 → 1つに
    '{"name":"B高校","band":"near","hensachi":55},' + // band がおかしい → 捨てる
    '{"name":"C高校","band":"safe","hensachi":"52"},' + // 文字の数字は数にする
    '{"name":"D高校","band":"safe","hensachi":120}' + // ありえない偏差値 → 捨てる
    ']}\n```';
  const r = H.parseSchoolSuggestions(text);
  assert.deepEqual(r.map((x) => x.name), ["A高校", "C高校"]);
  assert.equal(r[1].hensachi, 52);
  assert.throws(() => H.parseSchoolSuggestions("見つかりませんでした"));
});

test("おすすめの学校：くずれた答えもゆるく読む", () => {
  const text = 'はい。[1]\n{"schools":[' +
    '{"name":"E高校","band":"チャレンジ校","hensachi":"64〜66","source":"サイトZ"[2]},' + // 日本語の band・幅・引用の印
    '{"name":"F高校","hensachi":58},' + // band なし → h=58 との差で実力相応
    '{"name":"G高校","band":"安全校","hensachi":50,},' + // 最後のカンマ
    ']}';
  const r = H.parseSchoolSuggestions(text, 58);
  assert.deepEqual(r.map((x) => [x.name, x.band, x.hensachi]), [["E高校", "challenge", 65], ["F高校", "match", 58], ["G高校", "safe", 50]]);
  // 本当に0校なら空（例外にしない）
  assert.deepEqual(H.parseSchoolSuggestions('{"schools":[]}', 58), []);
});

test("おすすめの学校：検索なしのお願いの文", () => {
  const noSearch = H.buildSchoolPrompt({ stage: "chu", region: "東京都", hensachi: 63.7, search: false });
  assert.ok(noSearch.includes("検索は使えません") && !noSearch.includes("Google検索で調べて"));
  assert.ok(H.buildSchoolPrompt({ stage: "chu", region: "東京都", hensachi: 63.7 }).includes("Google検索で調べて"));
});
