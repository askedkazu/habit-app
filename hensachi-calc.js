/* ==========================================================
   偏差値ノート - 計算部分（画面に触らないので node でも試せる）

   ・校内偏差値 = 50 + 10 × (自分の点 − 平均点) ÷ 標準偏差
   ・標準偏差（点数のちらばり）が分からないときは、
       1) 順位 → 2) 最高点と最低点 → 3) 目安（満点の17%）の順で考える
   ・全国偏差値（推定）= 学校の偏差値 + (校内偏差値 − 50) × ちらばりの比
       入試なしの学校は 1.0、入試ありの学校は 0.7（生徒の学力が近いので幅がせまい）
   どれも「目安」。本物の全国偏差値は模試でしか分からない。
   ========================================================== */
(function (root) {
  "use strict";

  /** 標準正規分布の累積確率 P(Z ≤ z)（Abramowitz & Stegun 7.1.26、誤差 1.5e-7） */
  function normCdf(z) {
    const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t *
      Math.exp(-(z * z) / 2);
    return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
  }

  /** normCdf の逆（Acklam の近似）。0 < p < 1 */
  function normInv(p) {
    if (!(p > 0 && p < 1)) return NaN;
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const lo = 0.02425;
    if (p < lo) {
      const q = Math.sqrt(-2 * Math.log(p));
      return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    }
    if (p > 1 - lo) return -normInv(1 - p);
    const q = p - 0.5;
    const r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  const num = (v) => (v === "" || v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v));

  /** 学校のタイプごとの「ちらばりの比」。入試ありの学校は生徒の学力が近いので、校内の1点差が全国では小さくなる */
  const SCHOOL_TYPES = {
    none: { label: "入試なし（地元の公立中など）", ratio: 1.0 },
    exam: { label: "入試あり（私立・国立・中高一貫など）", ratio: 0.7 },
  };

  /** 満点から標準偏差の目安。合計（満点300以上）は教科どうしで打ち消し合う分、少し小さめ */
  function defaultSd(max) {
    const m = num(max) || 100;
    return m * (m >= 300 ? 0.14 : 0.17);
  }

  /** N人のときの「最高点−最低点」が標準偏差の何倍になりやすいか（Blom の近似） */
  function rangeFactor(n) {
    return 2 * normInv((n - 0.375) / (n + 0.25));
  }

  /**
   * 定期テストの1教科（または合計）の校内偏差値を出す。
   * row: { score, max, avg, sd?, rank?, hi?, lo? }、count: 人数
   * 返り値: { t, z, sd, method, percentile, estRank } / 入力が足りなければ null
   *   method: "sd"（標準偏差を入力）| "rank"（順位から）| "range"（最高点・最低点から）| "guess"（目安）
   */
  function schoolHensachi(row, count) {
    const score = num(row.score);
    const avg = num(row.avg);
    if (score === null || avg === null) return null;
    const n = num(count);
    const sdIn = num(row.sd);
    const rank = num(row.rank);
    const hi = num(row.hi);
    const lo = num(row.lo);

    let z = null;
    let sd = null;
    let method = null;

    if (sdIn !== null && sdIn > 0) {
      sd = sdIn;
      method = "sd";
    } else if (rank !== null && n !== null && n >= 2 && rank >= 1 && rank <= n) {
      // 順位から「上から何%の位置か」→ その位置の z を出す（同点・ちらばりの形に関係なく使える）
      z = normInv(1 - (rank - 0.5) / n);
      method = "rank";
      const s = (score - avg) / z;
      if (Math.abs(z) > 0.1 && s > 0) sd = s;
    } else if (hi !== null && lo !== null && hi > lo) {
      const nn = n !== null && n >= 2 ? n : 30;
      sd = (hi - lo) / rangeFactor(nn);
      method = "range";
    } else {
      sd = defaultSd(row.max);
      method = "guess";
    }

    if (z === null) z = (score - avg) / sd;
    const t = 50 + 10 * z;
    const percentile = (1 - normCdf(z)) * 100; // 上位何%
    let estRank = null;
    if (n !== null && n >= 1) {
      estRank = method === "rank" ? rank : Math.min(n, Math.max(1, Math.round(n * (1 - normCdf(z)) + 0.5)));
    }
    return { t, z, sd, method, percentile, estRank };
  }

  /** 校内偏差値 → 全国偏差値（推定）。low/high は「このくらいずれるかも」の幅 */
  function toNational(t, schoolH, schoolType) {
    const h = num(schoolH) === null ? 50 : num(schoolH);
    const ratio = (SCHOOL_TYPES[schoolType] || SCHOOL_TYPES.none).ratio;
    const value = h + (t - 50) * ratio;
    const half = 2 + Math.abs(t - 50) * 0.15;
    return { value, low: value - half, high: value + half, ratio };
  }

  /** 全国偏差値 target に届くには、校内偏差値・点数がいくつ必要か */
  function neededFor(target, schoolH, schoolType, avg, sd, max) {
    const h = num(schoolH) === null ? 50 : num(schoolH);
    const ratio = (SCHOOL_TYPES[schoolType] || SCHOOL_TYPES.none).ratio;
    const t = 50 + (target - h) / ratio;
    if (num(avg) === null || !(sd > 0)) return { t, score: null };
    const score = num(avg) + ((t - 50) / 10) * sd;
    return { t, score, overMax: num(max) !== null && score > num(max) };
  }

  /** 志望校との差（いまの偏差値 − 志望校の偏差値）を、ことばで判定 */
  function judge(diff) {
    if (diff >= 3) return { key: "safe", mark: "◎", label: "合格圏" };
    if (diff >= 0) return { key: "ok", mark: "○", label: "合格ラインぎりぎり" };
    if (diff >= -3) return { key: "near", mark: "△", label: "あと少し" };
    if (diff >= -7) return { key: "push", mark: "▲", label: "がんばりどころ" };
    return { key: "far", mark: "☆", label: "大きく伸ばすチャンス" };
  }

  /** 合計の行（「合計」「総合」「5教科」など）を探す */
  function findTotalRow(rows) {
    return rows.find((r) => /合計|総合|総計|[35３５三五]教科|全体/.test(r.name || "")) || null;
  }

  /**
   * 1回分のテストの「代表の偏差値」を出す。
   * 定期テスト: 合計の行があればそれ、なければ各教科の校内偏差値の平均 → 全国（推定）
   * 模試: 合計の行があればそれ、なければ各教科の偏差値の平均（本物の偏差値なので推定ではない）
   */
  function summarize(record, profile) {
    const p = profile || {};
    if (record.kind === "moshi") {
      const rows = (record.rows || []).filter((r) => num(r.hensachi) !== null);
      if (!rows.length) return null;
      const total = findTotalRow(rows);
      const value = total ? num(total.hensachi) : rows.reduce((s, r) => s + num(r.hensachi), 0) / rows.length;
      return { national: value, low: value, high: value, estimated: false, school: null, basis: total ? total.name : "教科の平均" };
    }
    const count = num(record.count) !== null ? record.count : p.count;
    const results = (record.rows || []).map((r) => ({ row: r, res: schoolHensachi(r, count) })).filter((x) => x.res);
    if (!results.length) return null;
    const total = results.find((x) => findTotalRow([x.row]));
    const t = total ? total.res.t : results.reduce((s, x) => s + x.res.t, 0) / results.length;
    const nat = toNational(t, p.schoolH, p.schoolType);
    return {
      national: nat.value, low: nat.low, high: nat.high, estimated: true, school: t,
      basis: total ? total.row.name : results.length === 1 ? results[0].row.name : "教科の平均",
      // 「あと何点」を出せるのは、合計の行があるか、1教科だけのとき
      pointRow: total || (results.length === 1 ? results[0] : null),
    };
  }

  /**
   * 模試と定期テストの結果から、学校の偏差値を逆算する。
   * 模試の偏差値 ≒ 学校の偏差値 +（校内偏差値 − 50）× ちらばりの比 なので、
   *   学校の偏差値 ≒ 模試の偏差値 −（校内偏差値 − 50）× ちらばりの比
   * 模試ごとに、日にちがいちばん近い定期テスト（maxDays 日以内）と組にして計算し、平均する。
   * 「仮」の記録（だいたいの値）は使わない。組がなければ null。
   */
  function estimateSchoolH(records, profile, maxDays) {
    const p = profile || {};
    const ratio = (SCHOOL_TYPES[p.schoolType] || SCHOOL_TYPES.none).ratio;
    const lim = maxDays || 120;
    const day = (d) => Date.parse(d + "T00:00:00Z") / 86400000;
    const real = (records || []).filter((r) => r && !r.provisional && r.date);
    const schools = real.filter((r) => r.kind !== "moshi").map((r) => ({ r, s: summarize(r, p) })).filter((x) => x.s);
    const pairs = [];
    for (const m of real.filter((r) => r.kind === "moshi")) {
      const ms = summarize(m, p);
      if (!ms) continue;
      let best = null;
      for (const x of schools) {
        const gap = Math.abs(day(x.r.date) - day(m.date));
        if (gap <= lim && (!best || gap < best.gap)) best = { x, gap };
      }
      if (best) pairs.push({ moshi: m, school: best.x.r, value: ms.national - (best.x.s.school - 50) * ratio, days: best.gap });
    }
    if (!pairs.length) return null;
    return { value: pairs.reduce((a, b) => a + b.value, 0) / pairs.length, pairs };
  }

  /* ---------- おすすめの学校（AI＋Google検索） ---------- */
  const BANDS = {
    challenge: { label: "チャレンジ校", from: 3, to: 7 },
    match: { label: "実力相応校", from: -2, to: 2 },
    safe: { label: "安全校", from: -7, to: -3 },
  };

  /** AIに渡すお願いの文。stage: "chu"（高校をさがす）| "kou"（大学をさがす）。
   *  search: false なら、検索を使わずAIの知識だけで答えてもらう（無料プランでは検索付きが使えないため） */
  function buildSchoolPrompt({ stage, region, hensachi, memo, search = true }) {
    const kou = stage === "kou";
    const h = Math.round(hensachi * 10) / 10;
    const range = (b) => `${Math.round(h + b.from)}〜${Math.round(h + b.to)}`;
    return [
      `あなたは日本の${kou ? "大学受験" : "高校受験"}の進路情報にくわしいアシスタントです。`,
      search
        ? `Google検索で調べて、次の条件に合う${kou ? "大学・学部" : "高校"}を探してください。`
        : `検索は使えません。あなたが知っている範囲で、次の条件に合う${kou ? "大学・学部" : "高校"}を探してください。`,
      "",
      `地域: ${region}`,
      `生徒のいまの偏差値（目安）: ${h}`,
      `そのほかの希望: ${memo || "特になし"}`,
      "",
      `偏差値が ${range(BANDS.challenge)} の「チャレンジ校」、${range(BANDS.match)} の「実力相応校」、${range(BANDS.safe)} の「安全校」を、それぞれ2〜4校えらんでください。`,
      "ルール:",
      ...(search
        ? ["- 偏差値は、検索で見つかったページに書いてある数字だけを使う。見つからない学校は入れない。数字を作らない。",
          "- その数字が書いてあったサイトの名前を source に書く。"]
        : ["- 実在する学校だけを書く。名前や偏差値に自信がない学校は入れない。",
          "- 偏差値は、よく知られている目安の数字を書く。source には、その数字の出どころ（例：河合塾、みんなの高校情報）として知っているものを書く。分からなければ空にする。"]),
      kou ? "- 大学は学部（できれば学科）まで書く。どの模試の基準（河合塾・駿台・ベネッセなど）か分かれば source に書く。" : "- 同じ高校で学科やコースによって偏差値がちがうときは、学科・コースまで書く。",
      "- 地域の外の学校は入れない。",
      "",
      "答えは次の形のJSONだけにしてください（前後に文章や ``` を書かない）:",
      '{"schools":[{"name":"学校名（学部・学科）","band":"challenge または match または safe","hensachi":数値,"area":"市区町村など","type":"公立・私立・国立など","note":"20字くらいの特徴","source":"サイト名"}]}',
    ].join("\n");
  }

  /** AIの答えを読み取り、形をそろえる。読めなければ例外。
   *  検索を使うと形がくずれやすいので、ゆるく読む（```・[1] などの印・最後のカンマ・
   *  「チャレンジ校」などの日本語・「60〜62」のような幅）。band がなければ偏差値 h との差で決める */
  function parseSchoolSuggestions(text, h) {
    const t = String(text || "").replace(/```(?:json)?/gi, "").replace(/\[\d+(?:\s*,\s*\d+)*\]/g, "");
    const tryParse = (str) => {
      for (const v of [str, str.replace(/,(\s*[}\]])/g, "$1")]) {
        try { return JSON.parse(v); } catch (e) { /* 次へ */ }
      }
      return null;
    };
    let list = null;
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) {
      const obj = tryParse(t.slice(a, b + 1));
      if (obj) list = Array.isArray(obj) ? obj : Array.isArray(obj.schools) ? obj.schools : null;
    }
    if (!list) {
      // 全体が読めなければ、学校1つずつの {…} を拾う
      list = (t.match(/\{[^{}]*"name"[^{}]*\}/g) || []).map(tryParse).filter(Boolean);
    }
    if (!list.length && !/"schools"\s*:\s*\[\s*\]/.test(t)) throw new Error("AIの答えを読み取れませんでした");
    const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
    const toNum = (v) => {
      if (typeof v === "number") return v;
      const ns = String(v || "").match(/\d+(?:\.\d+)?/g);
      if (!ns) return NaN;
      const xs = ns.slice(0, 2).map(Number);
      return xs.reduce((p, q) => p + q, 0) / xs.length; // 「60〜62」なら真ん中
    };
    const toBand = (v, hv) => {
      const k = String(v || "");
      if (/challenge|チャレンジ|挑戦/i.test(k)) return "challenge";
      if (/match|相応|実力|適正/i.test(k)) return "match";
      if (/safe|安全|すべり/i.test(k)) return "safe";
      if (typeof h === "number" && isFinite(hv)) return hv - h >= 2.5 ? "challenge" : hv - h <= -2.5 ? "safe" : "match";
      return null;
    };
    const seen = new Set();
    return list
      .map((x) => {
        const hv = toNum(x && (x.hensachi ?? x["偏差値"]));
        return {
          name: str(x && (x.name ?? x["学校名"]), 60),
          band: toBand(x && x.band, hv),
          hensachi: Math.round(hv * 10) / 10,
          area: str(x && x.area, 40),
          type: str(x && x.type, 20),
          note: str(x && x.note, 60),
          source: str(x && x.source, 60),
        };
      })
      .filter((x) => x.name && x.band && isFinite(x.hensachi) && x.hensachi >= 25 && x.hensachi <= 80)
      .filter((x) => (seen.has(x.name) ? false : seen.add(x.name)));
  }

  const api = { BANDS, buildSchoolPrompt, parseSchoolSuggestions, estimateSchoolH, normCdf, normInv, defaultSd, rangeFactor, schoolHensachi, toNational, neededFor, judge, summarize, findTotalRow, SCHOOL_TYPES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Hensachi = api;
})(typeof window !== "undefined" ? window : globalThis);
