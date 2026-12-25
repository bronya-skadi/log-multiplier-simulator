"use strict";
const $ = (id) => document.getElementById(id);
const M = LogMul.METHODS;

/* ---------- 状态 ---------- */
const state = {
  N: 8, conv: "liu", view: "all", metric: "rel", a: 181, b: 107,
  A: { id: "mitchell", m: 3, t: 0, M: 8 }, B: { id: "soa", m: 3, t: 0, M: 8 },
};
let data = {};

const TEXT = {
  rel: "⟦相对误差 (%)¦Relative error (%)⟧", abs: "⟦误差距离（近似值 − 精确值）¦Error distance (approx. − exact)⟧", share: "⟦输入占比 (%)¦Share of inputs (%)⟧", mred: "MRED (%)", bits: "⟦近似或截断的低位数¦Approximated or truncated low bits⟧",
  a: "⟦输入¦Input⟧ A", b: "⟦输入¦Input⟧ B", x: "⟦尾数¦Mantissa⟧ x", y: "⟦尾数¦Mantissa⟧ y", exact: "⟦精确¦Exact⟧ log₂(1+x)", err: "⟦近似值 − 精确值¦Approximation − exact⟧", log: "log₂(1+x)",
};
const T = (k) => TEXT[k];

const PALETTE = {
  light: { surface: "#ffffff", ink: "#191919", ink2: "#666666", grid: "#e7e7e7", axis: "#c2c2c2", A: "#257de0", B: "#f47230", C: "#00b894", mid: "#efefef", neg: ["#84b9f3", "#257de0", "#0e3d7e"], pos: ["#f5a3a3", "#ec4647", "#8c1c1d"] },
  dark: { surface: "#191919", ink: "#efefef", ink2: "#9c9c9c", grid: "#303030", axis: "#474747", A: "#338ced", B: "#e76624", C: "#00a888", mid: "#383838", neg: ["#1b64be", "#338ced", "#b6d5f8"], pos: ["#9c3435", "#eb6263", "#f9c4c4"] },
};
const isDark = () => (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light")) === "dark";
const pal = () => PALETTE[isDark() ? "dark" : "light"];

/* ---------- 小工具 ---------- */
const F = () => state.N - 1;
const maxM = (N) => N - 1;            // 近似加法器最多覆盖全部小数位
const maxT = (N) => N - 4;            // REALM、MBM 截断后至少留 3 位
const label = (s) => {
  const m = M[s.id], p = [];
  if (m.params.includes("M")) p.push("M=" + s.M);
  if (m.params.includes("m")) p.push("m=" + s.m);
  if (m.params.includes("t")) p.push("t=" + s.t);
  return m.name + (p.length ? ` (${p.join(", ")})` : "");
};
const fmt = (v, d = 2) => (Object.is(v, -0) || Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v, d = 2) => (v > 0 && Number(v.toFixed(d)) !== 0 ? "+" : "") + fmt(v, d).replace("-", "−");
const int = (v) => Math.round(v).toLocaleString("en-US").replace("-", "−");
const niceStep = (span, n) => { const r = span / n, e = 10 ** Math.floor(Math.log10(r)), f = r / e; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * e; };
const ticks = (lo, hi, n) => { const s = niceStep(hi - lo, n), out = []; for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-6; v += s) out.push(Math.abs(v) < s * 1e-6 ? 0 : v); return out; };
const tickText = (v) => String(Number(v.toPrecision(6))).replace("-", "−");
function rng(seed) { return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* 遍历输入：10 位以内穷举，更大的位宽用固定种子随机抽样，结果可重复 */
const SAMPLES = 2 ** 20;
function eachInput(N, withZero, samples, fn) {
  const size = 2 ** N, from = withZero ? 0 : 1;
  if (N <= 10 && size * size <= samples) {
    for (let a = from; a < size; a++) for (let b = from; b < size; b++) fn(a, b);
  } else {
    const r = rng(2026);
    for (let i = 0; i < samples; i++) fn(from + Math.floor(r() * (size - from)), from + Math.floor(r() * (size - from)));
  }
}

/* ---------- 统计 ---------- */
function computeStats(s, N, conv, samples = SAMPLES) {
  const f = LogMul.multiplier(N, s.id, s), zero = conv === "liu";
  let n = 0, med = 0, mred = 0, bias = 0, pred = 0, er = 0, wce = 0, lo = 0, hi = 0, sq = 0, worst = [1, 1], pk = -1;
  const rel = new Float32Array(N <= 10 ? 4 ** N : samples);
  eachInput(N, zero, samples, (a, b) => {
    const e = a * b, d = f(a, b) - e, r = e ? d / e : 0, ad = Math.abs(d), ar = Math.abs(r);
    rel[n++] = r * 100; med += ad; mred += ar; bias += r; sq += r * r;
    if (ad) er++; if (ar <= 0.02) pred++; if (ad > wce) wce = ad;
    if (r < lo) lo = r; if (r > hi) hi = r; if (ar > pk) { pk = ar; worst = [a, b]; }
  });
  const mean = bias / n;
  return { n, rel: rel.subarray(0, n), mred: mred / n * 100, nmed: med / n / (zero ? 4 ** N : (2 ** N - 1) ** 2) * 100, med: med / n, bias: mean * 100, variance: (sq / n - mean * mean) * 1e4, min: lo * 100, max: hi * 100, peak: Math.max(-lo, hi) * 100, pred: pred / n * 100, er: er / n * 100, wce, worst };
}

const METRICS = [
  ["mred", "⟦MRED，平均相对误差 (%)¦MRED, mean relative error distance (%)⟧", 2, -1], ["nmed", "⟦NMED，归一化平均误差距离 (%)¦NMED, normalized mean error distance (%)⟧", 3, -1], ["bias", "⟦误差偏置，相对误差均值 (%)¦Error bias, mean of relative error (%)⟧", 2, 0],
  ["min", "⟦最负相对误差 (%)¦Most negative relative error (%)⟧", 2, 0], ["max", "⟦最正相对误差 (%)¦Most positive relative error (%)⟧", 2, 0], ["variance", "⟦相对误差方差 (%²)¦Variance of relative error (%²)⟧", 2, -1],
  ["pred", "⟦PRED，相对误差不超过 2% 的比例 (%)¦PRED, share of inputs with relative error ≤ 2% (%)⟧", 2, 1], ["er", "⟦ER，结果有误的比例 (%)¦ER, error rate (%)⟧", 2, -1], ["wce", "⟦WCE，最大误差距离¦WCE, worst-case error distance⟧", 0, -1],
];

function drawStats() {
  const t = $("stats"); t.replaceChildren();
  const row = (cells, tag) => { const tr = document.createElement("tr"); cells.forEach(([txt, cls]) => { const c = document.createElement(tag); c.textContent = txt; if (cls) c.className = cls; tr.append(c); }); t.append(tr); };
  row(⟦[["指标"]¦[["Metric"]⟧, ["A · " + label(state.A)], ["B · " + label(state.B)]], "th");
  for (const [k, name, d, dir] of METRICS) {
    const a = data.A[k], b = data.B[k], show = (v) => (["bias", "min", "max"].includes(k) ? signed(v, d) : fmt(v, d));
    const eq = show(a) === show(b);
    row([[name], [show(a), dir && !eq && (a - b) * dir > 0 ? "better" : ""], [show(b), dir && !eq && (b - a) * dir > 0 ? "better" : ""]], "td");
  }
  $("statsNote").textContent = (state.N <= 10 ? `⟦穷举 ${data.A.n.toLocaleString("en-US")} 组输入，结果是精确值。¦Exhaustive over ${data.A.n.toLocaleString("en-US")} input pairs, so the results are exact. ⟧` : `⟦固定种子随机抽样 ${data.A.n.toLocaleString("en-US")} 组输入，结果是估计值，最大误差可能略偏小。¦${data.A.n.toLocaleString("en-US")} random input pairs with a fixed seed. The results are estimates, and the extreme errors may be slightly low. ⟧`) + "⟦加粗的是更好的一方。¦The better value is in bold.⟧" +
    (state.N < 16 && ["A", "B"].some((k) => ["realm", "mbm"].includes(state[k].id)) ? "⟦注意：REALM 和 MBM 只有 16 位结果与原论文一致，低位宽时极小乘积的误差会偏大，引用前请看“与论文数据对照”。¦ Note: REALM and MBM match the published results only at 16 bits. At lower widths the error on very small products is too large. See “Comparison with published data” before citing.⟧" : "");
}

/* ---------- 热力图 ---------- */
function computeHeat(s) {
  const N = state.N, f = LogMul.multiplier(N, s.id, s), top = state.view === "top";
  const base = top ? 2 ** (N - 1) : 0, span = top ? 2 ** (N - 1) : 2 ** N, cells = Math.min(256, span), block = span / cells;
  const reps = block === 1 ? 1 : 16, r = rng(99), v = new Float64Array(cells * cells);
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    let sum = 0;
    for (let q = 0; q < reps; q++) {
      const a = base + i * block + (reps > 1 ? Math.floor(r() * block) : 0), b = base + j * block + (reps > 1 ? Math.floor(r() * block) : 0), e = a * b;
      const d = f(a, b) - e; sum += state.metric === "rel" ? (e ? d / e * 100 : 0) : d;
    }
    v[j * cells + i] = sum / reps;
  }
  return { v, cells, base, span, block, f };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function ramp(p) {
  const arm = (stops) => { const all = [p.mid, ...stops].map(hex); return (t) => { const x = Math.min(Math.max(t, 0), 1) * 3, i = Math.min(2, Math.floor(x)), u = x - i; return all[i].map((c, k) => c + (all[i + 1][k] - c) * u); }; };
  const n = arm(p.neg), q = arm(p.pos);
  return (t) => (t < 0 ? n(-t) : q(t));
}

/* 色标取两张图共同的 99.5% 分位，避免个别极小乘积把整张图压成灰色 */
function heatScale() {
  const all = [...data.heatA.v, ...data.heatB.v].map(Math.abs).sort((x, y) => x - y);
  const q = all[Math.floor(all.length * 0.995)] || 1, s = niceStep(q, 5);
  return { lim: Math.ceil(q / s - 1e-9) * s, step: s, max: all[all.length - 1] };
}

const HM = { l: 58, t: 34, r: 78, b: 44 };
function paintHeat(cv, h, side, p, cssW, dpr) {
  const W = cssW, plot = W - HM.l - HM.r, H = plot + HM.t + HM.b, c = cv.getContext("2d");
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = p.surface; c.fillRect(0, 0, W, H);
  const col = ramp(p), lim = data.scale.lim, img = new ImageData(h.cells, h.cells);
  for (let j = 0; j < h.cells; j++) for (let i = 0; i < h.cells; i++) {
    const [r, g, b] = col(h.v[j * h.cells + i] / lim), o = ((h.cells - 1 - j) * h.cells + i) * 4;
    img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = 255;
  }
  const tmp = document.createElement("canvas"); tmp.width = tmp.height = h.cells; tmp.getContext("2d").putImageData(img, 0, 0);
  c.imageSmoothingEnabled = false; c.drawImage(tmp, HM.l, HM.t, plot, plot);
  const font = (s, w = 400) => { c.font = `${w} ${s}px system-ui,"Segoe UI","Microsoft YaHei",sans-serif`; };
  c.fillStyle = p[side]; c.beginPath(); c.roundRect(HM.l, 9, 12, 12, 3); c.fill();
  c.fillStyle = p.ink; font(13, 600); c.textBaseline = "middle"; c.textAlign = "left"; c.fillText(label(state[side]), HM.l + 18, 15.5);
  c.fillStyle = p.ink2; c.strokeStyle = p.axis; c.lineWidth = 1; font(11.5);
  const top = state.view === "top", marks = top ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.25, 0.5, 0.75, 1].map((v) => v * h.span);
  for (const m of marks) {
    const u = top ? m : m / h.span, x = HM.l + u * plot, y = HM.t + (1 - u) * plot, txt = top ? String(m) : m.toLocaleString("en-US");
    c.beginPath(); c.moveTo(x, HM.t + plot); c.lineTo(x, HM.t + plot + 4); c.moveTo(HM.l - 4, y); c.lineTo(HM.l, y); c.stroke();
    c.textAlign = "center"; c.fillText(txt, x, HM.t + plot + 13); c.textAlign = "right"; c.fillText(txt, HM.l - 7, y);
  }
  c.textAlign = "center"; c.fillText(top ? T("x") : T("a"), HM.l + plot / 2, H - 9);
  c.save(); c.translate(9, HM.t + plot / 2); c.rotate(-Math.PI / 2); c.fillText(top ? T("y") : T("b"), 0, 0); c.restore();
  const bx = HM.l + plot + 14, bw = 10;
  for (let y = 0; y < plot; y++) { const [r, g, b] = col(1 - 2 * y / plot); c.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; c.fillRect(bx, HM.t + y, bw, 1.5); }
  c.fillStyle = p.ink2; c.textAlign = "left";
  for (const v of ticks(-lim, lim, 6)) c.fillText(compact(v), bx + bw + 5, HM.t + (1 - (v / lim + 1) / 2) * plot);
  c.textAlign = "right"; c.fillText(state.metric === "rel" ? T("rel") : T("abs"), W - 4, 15.5);
  return { plot, H };
}
const compact = (v) => { const s = Math.abs(v) >= 1e9 ? [1e9, "G"] : Math.abs(v) >= 1e6 ? [1e6, "M"] : Math.abs(v) >= 1e4 ? [1e3, "K"] : [1, ""]; return tickText(v / s[0]) + s[1]; };

function drawHeat() {
  for (const side of ["A", "B"]) {
    const cv = $("heat" + side), w = cv.parentElement.clientWidth, col = innerWidth > 860 ? (w - 16) / 2 : w;
    const g = paintHeat(cv, data["heat" + side], side, pal(), col, devicePixelRatio || 1);
    cv.style.height = g.H + "px"; cv._plot = g.plot; cv._w = col;
    markPoint(cv, side);
    cv.setAttribute("aria-label", `⟦${label(state[side])} 的误差热力图。方向键移动选中的输入，数值见逐步计算。¦Error heatmap of ${label(state[side])}. Arrow keys move the selected input; its values are shown under Step by step.⟧`);
  }
  const h = data.heatA;
  $("heatNote").textContent = "⟦蓝色表示结果偏小，红色表示偏大，两张图共用一套色标。¦Blue means the result is too small, red too large. Both maps share one color scale. ⟧" +
    (data.scale.max > data.scale.lim ? "⟦少数超出色标的点按端点颜色显示。¦A few points beyond the scale take the end color. ⟧" : "") +
    (h.block > 1 ? `⟦每格覆盖 ${h.block}×${h.block} 组输入，显示其中 16 个样本的平均值。¦Each cell covers ${h.block}×${h.block} input pairs and shows the mean of 16 samples. ⟧` : "⟦每格就是一组输入。¦Each cell is one input pair. ⟧") + "⟦点击或用方向键选一组输入，下面会显示逐步计算。¦Click, or use the arrow keys, to pick an input pair and see it worked out step by step below.⟧";
}
function markPoint(cv, side) {
  const h = data["heat" + side], u = (state.a - h.base + 0.5) / h.span, v = (state.b - h.base + 0.5) / h.span;
  if (u < 0 || v < 0) return;
  const c = cv.getContext("2d"), x = HM.l + u * cv._plot, y = HM.t + (1 - v) * cv._plot;
  c.lineWidth = 4; c.strokeStyle = pal().surface; c.beginPath(); c.arc(x, y, 6, 0, 7); c.stroke();
  c.lineWidth = 2; c.strokeStyle = pal().ink; c.beginPath(); c.arc(x, y, 6, 0, 7); c.stroke();
}
function heatHit(cv, ev) {
  const r = cv.getBoundingClientRect(), k = cv._w / r.width, u = ((ev.clientX - r.left) * k - HM.l) / cv._plot, v = 1 - ((ev.clientY - r.top) * k - HM.t) / cv._plot;
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return null;
  const h = data.heatA; return { a: h.base + Math.floor(u * h.span), b: h.base + Math.floor(v * h.span) };
}

/* ---------- 提示框（只用 textContent） ---------- */
function tip(ev, title, rows) {
  const t = $("tip"); t.replaceChildren();
  const h = document.createElement("div"); h.textContent = title; h.style.color = "var(--ink2)"; t.append(h);
  for (const [name, value, color] of rows) {
    const r = document.createElement("div"); r.className = "r";
    if (color) { const i = document.createElement("i"); i.style.background = color; r.append(i); }
    const s = document.createElement("span"), b = document.createElement("b"); s.textContent = name; b.textContent = value; r.append(s, b); t.append(r);
  }
  t.style.display = "block";
  const w = t.offsetWidth, hh = t.offsetHeight;
  t.style.left = Math.max(4, Math.min(ev.clientX + 14, innerWidth - w - 8)) + "px"; t.style.top = (ev.clientY + hh + 24 > innerHeight ? ev.clientY - hh - 12 : ev.clientY + 14) + "px";
}
const hideTip = () => { $("tip").style.display = "none"; };

/* ---------- SVG 图 ---------- */
const NS = "http://www.w3.org/2000/svg";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
/* 通用折线图：返回 SVG 文本。lines: [{name,color,pts:[[x,y]],area,step}] */
function lineChart({ lines, x, y, xLabel, yLabel, p, W = 580, H = 320, zeroX, zeroY, title }) {
  const m = { l: 52, r: 16, t: 14, b: 44 }, w = W - m.l - m.r, h = H - m.t - m.b;
  const X = (v) => m.l + (v - x[0]) / (x[1] - x[0]) * w, Y = (v) => m.t + (1 - (v - y[0]) / (y[1] - y[0])) * h, r = (v) => v.toFixed(2);
  let s = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui,'Segoe UI','Microsoft YaHei',sans-serif" font-size="11.5" role="img" aria-label="${esc(title || yLabel)}"><rect width="${W}" height="${H}" fill="${p.surface}"/>`;
  for (const v of ticks(y[0], y[1], 5)) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${r(Y(v))}" y2="${r(Y(v))}" stroke="${p.grid}"/><text x="${m.l - 7}" y="${r(Y(v) + 4)}" text-anchor="end" fill="${p.ink2}">${tickText(v)}</text>`;
  for (const v of (x[2] || ticks(x[0], x[1], 7))) s += `<line x1="${r(X(v))}" x2="${r(X(v))}" y1="${H - m.b}" y2="${H - m.b + 4}" stroke="${p.axis}"/><text x="${r(X(v))}" y="${H - m.b + 17}" text-anchor="middle" fill="${p.ink2}">${tickText(v)}</text>`;
  s += `<line x1="${m.l}" x2="${W - m.r}" y1="${r(Y(zeroY ? 0 : y[0]))}" y2="${r(Y(zeroY ? 0 : y[0]))}" stroke="${p.axis}"/>`;
  if (zeroX) s += `<line x1="${r(X(0))}" x2="${r(X(0))}" y1="${m.t}" y2="${H - m.b}" stroke="${p.axis}"/>`;
  s += `<text x="${m.l + w / 2}" y="${H - 7}" text-anchor="middle" fill="${p.ink2}">${esc(xLabel)}</text><text transform="translate(13 ${m.t + h / 2}) rotate(-90)" text-anchor="middle" fill="${p.ink2}">${esc(yLabel)}</text>`;
  for (const l of lines) {
    if (!l.pts.length) continue;
    const d = l.pts.map(([a, b], i) => (l.step ? `${i ? "L" : "M"}${r(X(a - l.step / 2))} ${r(Y(b))}L${r(X(a + l.step / 2))} ${r(Y(b))}` : `${i ? "L" : "M"}${r(X(a))} ${r(Y(b))}`)).join("");
    if (l.area) s += `<path d="${d}L${r(X(l.pts[l.pts.length - 1][0] + l.step / 2))} ${r(Y(0))}L${r(X(l.pts[0][0] - l.step / 2))} ${r(Y(0))}Z" fill="${l.color}" fill-opacity=".1"/>`;
    s += `<path d="${d}" fill="none" stroke="${l.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    if (l.dots) for (const [a, b] of l.pts) s += `<circle cx="${r(X(a))}" cy="${r(Y(b))}" r="4" fill="${l.color}" stroke="${p.surface}" stroke-width="2"/>`;
  }
  return { svg: s + "</svg>", X, Y, m, W, H };
}
/* 放进页面并加上十字线和提示框 */
function mount(id, chart, xs, describe) {
  const box = $(id); box.innerHTML = chart.svg;
  const svg = box.firstChild, line = document.createElementNS(NS, "line");
  svg.removeAttribute("width"); svg.removeAttribute("height"); svg.setAttribute("tabindex", "0");
  line.setAttribute("y1", chart.m.t); line.setAttribute("y2", chart.H - chart.m.b); line.setAttribute("stroke", pal().ink2); line.style.display = "none"; svg.append(line);
  let at = -1;
  const show = (i, ev) => { at = i; const px = chart.X(xs[i]); line.setAttribute("x1", px); line.setAttribute("x2", px); line.style.display = ""; const [t, rows] = describe(i); tip(ev, t, rows); };
  const off = () => { line.style.display = "none"; hideTip(); };
  svg.addEventListener("pointermove", (ev) => {
    const b = svg.getBoundingClientRect(), px = (ev.clientX - b.left) / b.width * chart.W;
    let best = 0, bd = Infinity; xs.forEach((v, i) => { const d = Math.abs(chart.X(v) - px); if (d < bd) { bd = d; best = i; } }); show(best, ev);
  });
  svg.addEventListener("pointerleave", off); svg.addEventListener("blur", off);
  svg.addEventListener("keydown", (ev) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (!d) return; ev.preventDefault();
    const i = Math.max(0, Math.min(xs.length - 1, (at < 0 ? xs.length >> 1 : at) + d)), b = svg.getBoundingClientRect(); show(i, { clientX: b.left + chart.X(xs[i]) / chart.W * b.width, clientY: b.top + b.height / 3 });
  });
}

/* 误差分布 */
function computeHist() {
  const lo = Math.min(data.A.min, data.B.min), hi = Math.max(data.A.max, data.B.max), w = niceStep(Math.max(hi - lo, 0.5), 70);
  const from = Math.floor(lo / w - 0.5), to = Math.ceil(hi / w + 0.5), n = to - from + 1, bins = { w, x: Array.from({ length: n }, (_, i) => (from + i) * w) };
  for (const k of ["A", "B"]) { const c = new Float64Array(n); for (const r of data[k].rel) c[Math.min(n - 1, Math.max(0, Math.round(r / w) - from))]++; bins[k] = Array.from(c, (v) => v / data[k].rel.length * 100); }
  return bins;
}
const histChart = (p, big) => {
  const h = data.hist, top = Math.max(...h.A, ...h.B), y = Math.ceil(top / niceStep(top, 5)) * niceStep(top, 5);
  return lineChart({ p, x: [h.x[0] - h.w, h.x[h.x.length - 1] + h.w], y: [0, y], xLabel: T("rel"), yLabel: T("share"), zeroX: true, lines: ["A", "B"].map((k) => ({ color: p[k], step: h.w, area: true, pts: h.x.map((v, i) => [v, h[k][i]]) })) });
};
function drawHist() {
  const h = data.hist, p = pal();
  mount("hist", histChart(p), h.x, (i) => [`⟦相对误差 ${signed(h.x[i] - h.w / 2)}% 到 ${signed(h.x[i] + h.w / 2)}%¦Relative error ${signed(h.x[i] - h.w / 2)}% to ${signed(h.x[i] + h.w / 2)}%⟧`, ["A", "B"].map((k) => [label(state[k]), fmt(h[k][i]) + "%", p[k]])]);
}

/* 近似位数扫描 */
function computeSweep() {
  const N = state.N, out = {}, samples = N <= 8 ? SAMPLES : 2 ** 16;
  for (const k of ["A", "B"]) {
    const s = state[k], key = M[s.id].params.find((q) => q !== "M"), max = key === "t" ? maxT(N) : maxM(N);
    out[k] = Array.from({ length: maxM(N) + 1 }, (_, v) => (!key ? null : v > max ? NaN : computeStats({ ...s, [key]: v }, N, state.conv, samples).mred));
    if (!key) { const v = computeStats(s, N, state.conv, samples).mred; out[k] = out[k].map(() => v); }
    out[k + "fixed"] = !key;
  }
  return out;
}
const sweepChart = (p) => {
  const s = data.sweep, xs = s.A.map((_, i) => i), top = Math.max(...[...s.A, ...s.B].filter(Number.isFinite)), st = niceStep(top, 5);
  return lineChart({ p, x: [0, xs.length - 1, xs], y: [0, Math.ceil(top / st) * st], xLabel: T("bits"), yLabel: T("mred"), lines: ["A", "B"].map((k) => ({ color: p[k], dots: !s[k + "fixed"], pts: xs.filter((i) => Number.isFinite(s[k][i])).map((i) => [i, s[k][i]]) })) });
};
function drawSweep() {
  const s = data.sweep, p = pal(), name = (k) => { const x = state[k]; return M[x.id].name + (M[x.id].params.includes("M") ? ` M=${x.M}` : ""); };
  mount("sweep", sweepChart(p), s.A.map((_, i) => i), (i) => [`⟦低 ${i} 位近似或截断¦Low bits approximated or truncated: ${i}⟧`, ["A", "B"].map((k) => [name(k) + (s[k + "fixed"] ? "⟦（无此参数）¦ (no such parameter)⟧" : ""), Number.isFinite(s[k][i]) ? fmt(s[k][i]) + "%" : "⟦不适用¦n/a⟧", p[k]])]);
}

/* log2(1+x) 曲线 */
const CX = Array.from({ length: 129 }, (_, i) => i / 128);
const APPROX = { exact: (x) => Math.log2(1 + x), mitchell: (x) => x, ilm: (x) => (x < 0.5 ? x : (1 + x) / 2) };
const curveSeries = (p) => [["exact", T("exact"), p.ink2], ["mitchell", "Mitchell", p.C], ["ilm", "ILM", p.B]];
const curveChart = (p) => lineChart({ p, x: [0, 1], y: [0, 1], xLabel: "x", yLabel: T("log"), H: 340, lines: curveSeries(p).map(([k, , color]) => ({ color, pts: ilmGap(k, (x) => APPROX[k](x)) })) });
const curveErrChart = (p) => lineChart({ p, x: [0, 1], y: [-0.1, 0.2], xLabel: "x", yLabel: T("err"), H: 340, zeroY: true, lines: curveSeries(p).slice(1).map(([k, , color]) => ({ color, pts: ilmGap(k, (x) => APPROX[k](x) - APPROX.exact(x)) })) });
/* ILM 在 x=0.5 处有跳变，补上跳变前的一点，让竖线落在准确位置 */
const ilmGap = (k, f) => { const pts = CX.map((x) => [x, f(x)]); if (k === "ilm") pts.splice(64, 0, [0.5, f(0.5 - 1e-9)]); return pts; };
function drawCurve() {
  const p = pal(), rows = (sub) => (i) => [`x = ${CX[i].toFixed(3)}`, curveSeries(p).slice(sub ? 1 : 0).map(([k, n, c]) => [n, sub ? signed(APPROX[k](CX[i]) - APPROX.exact(CX[i]), 4) : APPROX[k](CX[i]).toFixed(4), c])];
  mount("curve", curveChart(p), CX, rows(false)); mount("curveErr", curveErrChart(p), CX, rows(true));
  legend($("curveLegend"), curveSeries(p).map(([, n, c]) => [n, c]));
}
function legend(box, items) {
  box.replaceChildren(...items.map(([n, c]) => { const s = document.createElement("span"), k = document.createElement("i"); k.style.cssText = `width:16px;height:2px;background:${c}`; s.append(k, document.createTextNode(n)); return s; }));
}

/* ---------- 逐步计算 ---------- */
const bin = (v, n) => v.toString(2).padStart(n, "0");
function bitsEl(parts) { const d = document.createElement("div"); d.className = "bits"; parts.forEach(([txt, tag]) => { if (!txt) return; const e = tag ? document.createElement(tag) : document.createTextNode(txt); if (tag) e.textContent = txt; d.append(e); }); return d; }
function drawSteps() {
  const { a, b, N } = state, root = $("steps"); root.replaceChildren();
  for (const side of ["A", "B"]) {
    const s = state[side], m = M[s.id], col = document.createElement("div"), r = LogMul.trace(a, b, N, s.id, s);
    const h = document.createElement("div"); h.className = "legend"; h.style.paddingTop = "8px"; legend(h, [[label(s), pal()[side]]]); h.firstChild.style.cssText = "color:var(--ink);font-weight:650"; col.append(h);
    const add = (name, ...content) => { const d = document.createElement("div"), n = document.createElement("span"), v = document.createElement("div"); d.className = "step"; n.textContent = name; v.append(...content.map((c) => { if (c instanceof Node) return c; const q = document.createElement("div"); q.textContent = c; return q; })); d.append(n, v); col.append(d); };
    root.append(col);
    if (r.zero) { ⟦add("结果"¦add("Result"⟧, "⟦有一个输入是 0，硬件直接输出 0。¦One input is 0, so the hardware outputs 0 directly.⟧"); continue; }
    const one = 2 ** r.F, low = m.params.includes("m") ? s.m : m.params.includes("t") && s.t ? s.t + 1 : 0;
    const lead = (v) => { const t = bin(v, N), i = t.indexOf("1"); return [[t.slice(0, i), ""], ["1", "mark"], [t.slice(i + 1), ""]]; };
    add("⟦最高位的 1¦Leading one⟧", bitsEl([["A = "], ...lead(a)]), bitsEl([["B = "], ...lead(b)]), m.nearest ? `⟦取最近的 2 的幂：A ≈ 2^${r.A.k}，B ≈ 2^${r.B.k}¦Nearest power of two: A ≈ 2^${r.A.k}, B ≈ 2^${r.B.k}⟧` : `⟦kA = ${r.A.k}，kB = ${r.B.k}¦kA = ${r.A.k}, kB = ${r.B.k}⟧`);
    const lg = (n, v, e) => `log₂ ${n} ≈ ${(e.k + e.X / one).toFixed(4)}⟦（精确值 ${Math.log2(v).toFixed(4)}）¦ (exact ${Math.log2(v).toFixed(4)})⟧`;
    add("⟦近似对数¦Approx. log⟧", lg("A", a, r.A), lg("B", b, r.B));
    if (m.nearest) add("⟦小数相加¦Add fractions⟧", `${(r.A.X / one).toFixed(4)} + ${(r.B.X / one).toFixed(4)} = ${(r.S / one).toFixed(4)}`.replace(/-/g, "−"));
    else {
      const w = r.F, cut = (n, t, k = w - low) => [[n], [t.slice(0, k)], [t.slice(k), "u"]];
      const sum = bin(r.S, w + 1);
      add("⟦小数相加¦Add fractions⟧", bitsEl(cut("  0.", bin(r.A.X, w))), bitsEl(cut("+ 0.", bin(r.B.X, w))), bitsEl([["= " + sum[0] + "."], [sum.slice(1, 1 + w - low)], [sum.slice(1 + w - low), "u"]]), ADDER_NOTE[s.id](s));
    }
    ⟦add("进位"¦add("Carry"⟧, r.carry ? "⟦小数和 ≥ 1，指数加 1¦Sum of fractions ≥ 1, exponent + 1⟧" : "⟦小数和 < 1，指数不变¦Sum of fractions < 1, exponent unchanged⟧");
    if (r.c) {
      const c = [`${r.carry ? "⟦有进位，补偿量减半：¦Carry, so the correction is halved: ⟧" : ⟦"补偿量："¦"Correction: "⟧}+${(r.cUsed / one).toFixed(5)}`];
      if (s.id === "realm") { const g = r.F - Math.log2(s.M); c.unshift(`⟦查表：第 (${r.A.X >> g}, ${r.B.X >> g}) 段，s = ¦Table lookup: segment (${r.A.X >> g}, ${r.B.X >> g}), s = ⟧${(r.c / one).toFixed(5)}`); }
      add("⟦误差补偿¦Error correction⟧", ...c);
    }
    const e = a * b, d = r.product - e;
    add("⟦移位还原¦Shift back⟧", `2^${r.exp} × ${(1 + r.frac / one).toFixed(5)} = ${tickText(Number(r.raw.toFixed(3)))}` + (r.raw !== r.product ? `⟦，舍去小数后为 ¦, truncated to ⟧${int(r.product)}` : ""));
    const res = document.createElement("div"); const strong = document.createElement("b"); strong.textContent = int(r.product); res.append(⟦"近似 "¦"Approx. "⟧, strong, `⟦，精确 ${int(e)}，误差 ¦, exact ${int(e)}, error ⟧${d > 0 ? "+" : ""}${int(d)}⟦（${signed(d / e * 100)}%）¦ (${signed(d / e * 100)}%)⟧`); ⟦add("结果"¦add("Result"⟧, res);
  }
}
const ADDER_NOTE = {
  mitchell: () => ⟦"精确相加"¦"Exact addition"⟧, ta: (s) => (s.m ? `⟦低 ${s.m} 位直接置 0¦Low ${s.m} bits set to 0⟧` : ⟦"没有近似"¦"No approximation"⟧), loa: (s) => (s.m ? `⟦低 ${s.m} 位用或门代替加法¦Low ${s.m} bits use OR gates instead of addition⟧` : ⟦"没有近似"¦"No approximation"⟧),
  maa3: (s) => (s.m ? `⟦低 ${s.m} 位直接取 B 的值¦Low ${s.m} bits copied from B⟧` : ⟦"没有近似"¦"No approximation"⟧), soa: (s) => (s.m ? `⟦低 ${s.m} 位全部置 1¦Low ${s.m} bits all set to 1⟧` : ⟦"没有近似"¦"No approximation"⟧),
  healms: (s) => (s.m ? `⟦低 ${s.m} 位置 0，再向第 ${s.m} 位补一个进位¦Low ${s.m} bits set to 0, then a carry is added at bit ${s.m}⟧` : ⟦"最低位补一个进位"¦"A carry is added at the lowest bit"⟧),
  mbm: (s) => (s.t ? `⟦两个输入各截去低 ${s.t} 位，剩余最低位置 1¦Low ${s.t} bits of both inputs dropped, lowest remaining bit set to 1⟧` : ⟦"精确相加"¦"Exact addition"⟧), realm: (s) => (s.t ? `⟦两个输入各截去低 ${s.t} 位，剩余最低位置 1¦Low ${s.t} bits of both inputs dropped, lowest remaining bit set to 1⟧` : ⟦"精确相加"¦"Exact addition"⟧),
};

/* ---------- 论文对照 ---------- */
const PAPER8 = {
  mitchell: [[0.93, 3.76, 36.59, 93.09, 4096]],
  loa: [, [0.91, 3.73, 37, 93.09, 4096], [0.9, 3.68, 37.94, 93.09, 4225], [0.92, 3.68, 38.16, 93.09, 4605], [1.01, 3.91, 32.23, 93.09, 5369], [1.32, 4.94, 24.4, 93.09, 6897], [2.16, 7.88, 16.26, 93.09, 9953], [4.11, 14.42, 13.47, 93.09, 16320]],
  maa3: [, [0.88, 3.65, 38.21, 93.87, 4096], [0.87, 3.58, 39.64, 94.65, 4288], [0.9, 3.61, 39.24, 95.24, 4672], [1.01, 3.96, 31.96, 95.63, 5440], [1.33, 5.21, 23.33, 95.88, 6976], [2.22, 8.77, 13.78, 96.02, 10048], [4.15, 16.79, 8.17, 96.11, 16320]],
  soa: [, [0.87, 3.5, 40.54, 96.61, 4032], [0.81, 3.23, 45.54, 97.43, 4223], [0.78, 3.06, 44.42, 98.06, 4605], [0.85, 3.44, 35.62, 98.42, 5369], [1.31, 5.53, 22.43, 98.8, 7680], [2.61, 11.16, 11.89, 98.96, 15104], [5.46, 23.28, 6.35, 99.01, 28416]],
};
const PAPER8B = [["ta", 1, 4.02, 12.03], ["ta", 2, 4.79, 13.83], ["ta", 3, 6.58, 17.25], ["ta", 4, 10.29, 23.53], ["healms", 1, 3.21, 11.11], ["healms", 2, 3.17, 12.02], ["healms", 3, 3.39, 13.79], ["healms", 4, 4.26, 17.12]];
const PAPER16 = [
  ["mitchell", {}, -3.85, 3.85, -11.11, 0], ["ilm", {}, -0.04, 2.89, -11.11, 11.11],
  ["mbm", { t: 0 }, -0.09, 2.58, -7.64, 7.81], ["mbm", { t: 9 }, -0.38, 2.7, -10.19, 10.94],
  ["realm", { M: 4, t: 0 }, -0.02, 1.38, -5.71, 5.21], ["realm", { M: 8, t: 0 }, -0.05, 0.75, -3.7, 2.88], ["realm", { M: 16, t: 0 }, 0.01, 0.42, -2.08, 1.79], ["realm", { M: 8, t: 9 }, -0.18, 1.06, -5.27, 4.81],
];
function runVerify() {
  const out = $("verifyOut"); if (out.childElementCount) return;
  const make = (caption, heads, rows) => {
    const c = document.createElement("p"); c.className = "note"; c.style.color = "var(--ink)"; c.textContent = caption;
    const t = document.createElement("table"), tr = (cells, tag) => { const r = document.createElement("tr"); cells.forEach((x) => { const d = document.createElement(tag); d.textContent = x.txt ?? x; if (x.ok) d.className = "ok"; r.append(d); }); t.append(r); };
    tr(heads, "th"); rows.forEach((r) => tr(r, "td")); out.append(c, t);
  };
  const cell = (got, want, tol, d = 2) => { const ok = Math.abs(got - want) <= tol + 1e-9; return { txt: `${fmt(got, d)} / ${fmt(want, d)} ${ok ? "✓" : "✗"}`, ok }; };
  const rows = [];
  for (const id in PAPER8) PAPER8[id].forEach((w, m) => { const s = computeStats({ id, m }, 8, "liu"); rows.push([m ? `${M[id].name} (m=${m})` : M[id].name, cell(s.nmed, w[0], 0.0101), cell(s.mred, w[1], 0.0101), cell(s.pred, w[2], 0.0101), cell(s.er, w[3], 0.0101), cell(s.wce, w[4], 0, 0)]); });
  make("⟦8 位穷举，Liu 等 2018 表 I [2]。允许末位差 0.01。¦8-bit, exhaustive. Liu et al. 2018, Table I [2]. Tolerance 0.01.⟧", ⟦["方法", "NMED¦["Method", "NMED⟧ (%)", "MRED (%)", "PRED (%)", "ER (%)", "WCE"], rows);
  make("⟦8 位，Yu 等 2022 表 I [6]。论文用 100 万组随机输入，MRED 允许差 0.05。¦8-bit. Yu et al. 2022, Table I [6]. The paper uses 1 million random inputs, so the MRED tolerance is 0.05.⟧", ⟦["方法", "MRED (%)", "最大相对误差 (%)"]¦["Method", "MRED (%)", "Peak relative error (%)"]⟧, PAPER8B.map(([id, m, a, b]) => { const s = computeStats({ id, m }, 8, "liu"); return [`${M[id].name} (m=${m})`, cell(s.mred, a, 0.05), cell(s.peak, b, 0.0101)]; }));
  make("⟦16 位随机抽样，Saadat 等 2020 表 I [5]。均值允许差 0.02，极值允许差 0.1（论文抽样 2²⁴ 组，这里 2²⁰ 组）。¦16-bit, random inputs. Saadat et al. 2020, Table I [5]. Tolerance 0.02 for means and 0.1 for extremes (2²⁴ samples in the paper, 2²⁰ here).⟧", ⟦["方法", "偏置 (%)", "MRED (%)", "最负 (%)", "最正 (%)"]¦["Method", "Bias (%)", "MRED (%)", "Min (%)", "Max (%)"]⟧, PAPER16.map(([id, p, a, b, c, d]) => { const s = computeStats({ id, ...p }, 16, "std"); return [label({ id, ...p }), cell(s.bias, a, 0.02), cell(s.mred, b, 0.02), cell(s.min, c, 0.1), cell(s.max, d, 0.1)]; }));
  const n = document.createElement("p"); n.className = "note"; n.textContent = "⟦REALM 和 MBM 只有 16 位结果与原论文一致。8 位 REALM（M=8）与文献 [6] 表 I 不一致：t=0 时本工具的 MRED 为 0.84%、最大误差 11.11%，文献为 0.90%、3.96%；t=1 时 MRED 约 1.35%，文献为 1.06%。已知的一个原因是极小的乘积会因舍去小数出现较大的相对误差（例如 3×3 得 8），原文提到对这类情况有专门处理，但没有给出细节，本工具没有实现。低位宽的 REALM、MBM 数值不要直接当作论文结果引用。MBM 的补偿常数取 5/64，这是能复现文献 [5] 所列 MBM 16 位误差的取值，没有核对过 MBM 原文 [4]。¦REALM and MBM match the published results only at 16 bits. 8-bit REALM (M=8) does not match Table I of [6]: at t=0 this tool gives an MRED of 0.84% and a peak error of 11.11%, the paper 0.90% and 3.96%; at t=1 the MRED is about 1.35% here and 1.06% in the paper. One known cause is that truncating very small products gives large relative errors (3×3 becomes 8, for example). The original paper mentions special handling for such cases without giving details, and it is not implemented here. Do not cite the low-width REALM and MBM figures as results of the papers. The MBM correction constant is 5/64, the value that reproduces the 16-bit errors listed in [5]; the original MBM paper [4] was not consulted.⟧"; out.append(n);
}

const METHOD_INFO = [
  ["Mitchell", "⟦用 x 代替 log₂(1+x)，其余精确¦Replaces log₂(1+x) with x, everything else exact⟧", "[1]"], ["ALM-LOA", "⟦低 m 位加法换成或门¦OR gates replace addition in the low m bits⟧", "[2]"], ["ALM-MAA3", "⟦低 m 位直接取其中一个操作数¦Low m bits copied from one operand⟧", "[2]"], ["ALM-SOA", "⟦低 m 位全部置 1，抵消偏小的误差¦Low m bits set to 1 to offset the negative error⟧", "[2]"],
  ["ILM", "⟦改用最近的 2 的幂，误差有正有负（精确加法版本 ILM-EA）¦Uses the nearest power of two, giving double-sided errors (exact-adder version, ILM-EA)⟧", "[3]"], ["MBM", "⟦加一个固定补偿量，可截断 t 位¦Adds one fixed correction term, with optional truncation of t bits⟧", "[4]"], ["REALM", "⟦尾数平面分成 M×M 段，每段查表补偿，可截断 t 位¦Splits the mantissa plane into M×M segments with a correction per segment, with optional truncation of t bits⟧", "[5]"], ["ALM-TA", "⟦低 m 位直接截断¦Truncates the low m bits⟧", "[6]"], ["HEALM-TA-S", "⟦截断后在最低位补一个进位¦Truncates, then adds a carry at the lowest remaining bit⟧", "[6]"],
];
const REFS = [
  "J. N. Mitchell, “Computer Multiplication and Division Using Binary Logarithms,” IRE Trans. Electronic Computers, 1962, pp. 512–517.",
  "W. Liu et al., “Design and Evaluation of Approximate Logarithmic Multipliers for Low Power Error-Tolerant Applications,” IEEE TCAS-I, 65(9), 2018. doi:10.1109/TCSI.2018.2792902",
  "M. S. Ansari, B. F. Cockburn, J. Han, “A Hardware-Efficient Logarithmic Multiplier with Improved Accuracy,” DATE 2019, pp. 928–931.",
  "H. Saadat, H. Bokhari, S. Parameswaran, “Minimally Biased Multipliers for Approximate Integer and Floating-Point Multiplication,” IEEE TCAD, 37(11), 2018. doi:10.1109/TCAD.2018.2857262",
  "H. Saadat, H. Javaid, A. Ignjatovic, S. Parameswaran, “REALM: Reduced-Error Approximate Log-based Integer Multiplier,” DATE 2020. doi:10.23919/DATE48585.2020.9116315",
  "S. Yu, M. Tasnim, S. X.-D. Tan, “HEALM: Hardware-Efficient Approximate Logarithmic Multiplier with Reduced Error,” ASP-DAC 2022. doi:10.1109/ASP-DAC52403.2022.9712543",
];

/* ---------- 导出 ---------- */
function save(name, blob) { const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
const csv = (name, rows) => save(name, new Blob(["\ufeff" + rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(",")).join("\r\n")], { type: "text/csv" }));
const tag = () => `${state.A.id}-vs-${state.B.id}-${state.N}bit`;
/* 导出图自带图例；始终用浅色，方便放进论文 */
function svgWithLegend(chart, items) {
  const H = chart.H + 26; let x = chart.m.l, g = "";
  for (const [n, c] of items) { g += `<line x1="${x}" x2="${x + 16}" y1="14" y2="14" stroke="${c}" stroke-width="2"/><text x="${x + 22}" y="18" fill="#191919">${esc(n)}</text>`; x += 44 + [...n].reduce((s, ch) => s + (ch.charCodeAt(0) > 255 ? 12 : 6.6), 0); }
  return chart.svg.replace(/viewBox="[^"]*" width="\d+" height="\d+"/, `viewBox="0 0 ${chart.W} ${H}" width="${chart.W}" height="${H}"`).replace(/(<rect width="\d+" height=")\d+(" fill="[^"]*"\/>)/, `$1${H}$2${g}<g transform="translate(0 26)">`).replace("</svg>", "</g></svg>");
}
const EXPORT = {
  stats: () => csv(`stats-${tag()}.csv`, [["metric", label(state.A), label(state.B)], ...METRICS.map(([k]) => [k, data.A[k], data.B[k]])]),
  heatCsv: () => { const h = data.heatA, rows = [["a", "b", label(state.A), label(state.B)]]; for (let j = 0; j < h.cells; j++) for (let i = 0; i < h.cells; i++) rows.push([h.base + i * h.block, h.base + j * h.block, data.heatA.v[j * h.cells + i], data.heatB.v[j * h.cells + i]]); csv(`heatmap-${state.metric}-${tag()}.csv`, rows); },
  heatPng: () => { const a = document.createElement("canvas"), b = document.createElement("canvas"); paintHeat(a, data.heatA, "A", PALETTE.light, 560, 3); paintHeat(b, data.heatB, "B", PALETTE.light, 560, 3); const o = document.createElement("canvas"); o.width = a.width * 2; o.height = a.height; const c = o.getContext("2d"); c.drawImage(a, 0, 0); c.drawImage(b, a.width, 0); o.toBlob((x) => save(`heatmap-${state.metric}-${tag()}.png`, x)); },
  hist: () => save(`distribution-${tag()}.svg`, new Blob([svgWithLegend(histChart(PALETTE.light), ["A", "B"].map((k) => [label(state[k]), PALETTE.light[k]]))], { type: "image/svg+xml" })),
  histCsv: () => csv(`distribution-${tag()}.csv`, [["relative_error_bin_center_%", label(state.A), label(state.B)], ...data.hist.x.map((x, i) => [Number(x.toFixed(6)), data.hist.A[i], data.hist.B[i]])]),
  sweep: () => save(`sweep-${tag()}.svg`, new Blob([svgWithLegend(sweepChart(PALETTE.light), ["A", "B"].map((k) => [M[state[k].id].name, PALETTE.light[k]]))], { type: "image/svg+xml" })),
  sweepCsv: () => csv(`sweep-${tag()}.csv`, [["bits", M[state.A.id].name, M[state.B.id].name], ...data.sweep.A.map((v, i) => [i, Number.isFinite(v) ? v : "", Number.isFinite(data.sweep.B[i]) ? data.sweep.B[i] : ""])]),
  curve: () => save("log2-approximation.svg", new Blob([svgWithLegend(curveChart(PALETTE.light), curveSeries(PALETTE.light).map(([, n, c]) => [n, c]))], { type: "image/svg+xml" })),
};

/* ---------- 控件与刷新 ---------- */
function buildControls(side) {
  const box = $("ctl" + side), s = state[side], m = M[s.id]; box.replaceChildren();
  const k = document.createElement("i"); k.className = "key"; k.style.background = `var(--${side.toLowerCase()})`;
  const l = document.createElement("label"), sel = document.createElement("select"); l.append(⟦`方法 ${side}`¦`Method ${side}`⟧, sel); sel.id = "sel" + side;
  for (const id in M) sel.append(new Option(M[id].name, id, false, id === s.id));
  sel.onchange = () => { s.id = sel.value; buildControls(side); refresh(); $("sel" + side).focus(); };
  box.append(k, l);
  if (m.params.includes("M")) { const q = document.createElement("label"), e = document.createElement("select"); [4, 8, 16].forEach((v) => e.append(new Option(v, v, false, v === s.M))); e.onchange = () => { s.M = +e.value; refresh(); }; q.append("⟦分段数 M¦Segments M⟧", e); box.append(q); }
  for (const key of ["m", "t"]) if (m.params.includes(key)) {
    const max = key === "m" ? maxM(state.N) : maxT(state.N); s[key] = Math.min(s[key], max);
    const q = document.createElement("label"), e = document.createElement("input"), o = document.createElement("output"); e.type = "range"; e.min = 0; e.max = max; e.value = s[key]; e.id = key + side; o.textContent = s[key];
    e.oninput = () => { s[key] = +e.value; o.textContent = e.value; refresh(); }; q.append(key === "m" ? "⟦近似位数 m¦Approximate bits m⟧" : "⟦截断位数 t¦Truncated bits t⟧", e, o); box.append(q);
  }
}
function drawAll() {
  drawStats(); drawHeat(); drawHist(); drawSweep(); drawSteps(); drawCurve();
  document.querySelectorAll("[data-legend]").forEach((b) => legend(b, ["A", "B"].map((k) => [label(state[k]), pal()[k]])));
}
function recompute() {
  data.A = computeStats(state.A, state.N, state.conv); data.B = computeStats(state.B, state.N, state.conv);
  recomputeHeat(); data.hist = computeHist(); data.sweep = computeSweep(); drawAll(); document.body.classList.remove("busy");
}
function recomputeHeat() { data.heatA = computeHeat(state.A); data.heatB = computeHeat(state.B); data.scale = heatScale(); }
let timer; function refresh() { clearTimeout(timer); document.body.classList.add("busy"); timer = setTimeout(recompute, 30); }
function setPoint(a, b) {
  const max = 2 ** state.N - 1; state.a = Math.max(0, Math.min(max, Math.floor(a) || 0)); state.b = Math.max(0, Math.min(max, Math.floor(b) || 0));
  $("a").value = state.a; $("b").value = state.b; $("a").max = $("b").max = max; if (data.heatA) { drawSteps(); drawHeat(); }
}

for (const side of ["A", "B"]) {
  buildControls(side); const cv = $("heat" + side);
  cv.addEventListener("pointermove", (ev) => {
    const q = heatHit(cv, ev); if (!q) return hideTip();
    const e = q.a * q.b, p = pal();
    tip(ev, `⟦A = ${q.a.toLocaleString("en-US")}，B = ${q.b.toLocaleString("en-US")}，精确值 ${int(e)}¦A = ${q.a.toLocaleString("en-US")}, B = ${q.b.toLocaleString("en-US")}, exact ${int(e)}⟧`, ["A", "B"].map((k) => { const v = data["heat" + k].f(q.a, q.b); return [label(state[k]), `${int(v)}⟦（${signed(e ? (v / e - 1) * 100 : 0)}%）¦ (${signed(e ? (v / e - 1) * 100 : 0)}%)⟧`, p[k]]; }));
  });
  cv.addEventListener("pointerleave", hideTip);
  cv.addEventListener("click", (ev) => { const q = heatHit(cv, ev); if (q) setPoint(q.a, q.b); });
  cv.addEventListener("keydown", (ev) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key]; if (!d) return; ev.preventDefault(); const k = data.heatA.block * (ev.shiftKey ? 16 : 1); setPoint(state.a + d[0] * k, state.b + d[1] * k); });
}
$("N").onchange = () => { const old = state.N; state.N = +$("N").value; const k = 2 ** (state.N - old); buildControls("A"); buildControls("B"); setPoint(state.a * k, state.b * k); refresh(); };
$("conv").onchange = () => { state.conv = $("conv").value; refresh(); };
$("view").onchange = () => { state.view = $("view").value; recomputeHeat(); drawHeat(); };
$("metric").onchange = () => { state.metric = $("metric").value; recomputeHeat(); drawHeat(); };
$("a").onchange = $("b").onchange = () => setPoint($("a").value, $("b").value);
$("random").onclick = () => setPoint(1 + Math.random() * (2 ** state.N - 1), 1 + Math.random() * (2 ** state.N - 1));
$("worst").onclick = () => setPoint(...data.A.worst);
$("theme").onclick = () => { document.documentElement.dataset.theme = isDark() ? "light" : "dark"; drawAll(); };
$("verify").ontoggle = () => { if ($("verify").open) setTimeout(runVerify, 20); };
document.querySelectorAll("[data-export]").forEach((b) => { b.onclick = () => EXPORT[b.dataset.export](); });
matchMedia("(prefers-color-scheme:dark)").addEventListener("change", drawAll);
let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(drawHeat, 80); });

{ const t = $("methods"), row = (c, g) => { const r = document.createElement("tr"); c.forEach((x) => { const d = document.createElement(g); d.textContent = x; d.style.textAlign = "left"; d.style.whiteSpace = "normal"; r.append(d); }); t.append(r); }; row(⟦["方法", "做法", "出处"]¦["Method", "How it works", "Source"]⟧, "th"); METHOD_INFO.forEach((r) => row(r, "td")); $("refs").append(...REFS.map((r) => { const l = document.createElement("li"); l.textContent = r; return l; })); }
setPoint(state.a, state.b); recompute();
