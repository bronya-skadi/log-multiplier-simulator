/* 与论文公布的误差表逐项对照。node verify.cjs */
const fs = require("fs");
const path = require("path");
const mod = { exports: {} };
new Function("module", fs.readFileSync(path.join(__dirname, "core.js"), "utf8"))(mod);
const L = mod.exports;

function stats8(id, p, withZero) {
  let med = 0, mred = 0, pred = 0, er = 0, wce = 0, peak = 0, n = 0, nz = 0;
  for (let a = withZero ? 0 : 1; a < 256; a++) for (let b = withZero ? 0 : 1; b < 256; b++) {
    const e = a * b, v = L.multiply(a, b, 8, id, p), d = Math.abs(v - e);
    n++; med += d; wce = Math.max(wce, d); if (d) er++;
    const r = e ? d / e : 0; if (e) nz++;
    mred += r; peak = Math.max(peak, r); if (r <= 0.02) pred++;
  }
  return { nmed: med / n / 65536 * 100, mred: mred / n * 100, pred: pred / n * 100, er: er / n * 100, wce, peak: peak * 100 };
}
const f = (v) => v.toFixed(2).padStart(6);
let bad = 0;
const check = (got, want, tol) => { const ok = Math.abs(got - want) <= tol + 1e-9; if (!ok) bad++; return `${f(got)}/${f(want)}${ok ? " " : "*"}`; };

/* Liu et al., TCAS-I 2018, Table I（8 位穷举）: NMED MRED PRED ER WCE */
const liu = {
  mitchell: [[0.93, 3.76, 36.59, 93.09, 4096]],
  loa: [null, [0.91, 3.73, 37.00, 93.09, 4096], [0.90, 3.68, 37.94, 93.09, 4225], [0.92, 3.68, 38.16, 93.09, 4605], [1.01, 3.91, 32.23, 93.09, 5369], [1.32, 4.94, 24.40, 93.09, 6897], [2.16, 7.88, 16.26, 93.09, 9953], [4.11, 14.42, 13.47, 93.09, 16320]],
  maa3: [null, [0.88, 3.65, 38.21, 93.87, 4096], [0.87, 3.58, 39.64, 94.65, 4288], [0.90, 3.61, 39.24, 95.24, 4672], [1.01, 3.96, 31.96, 95.63, 5440], [1.33, 5.21, 23.33, 95.88, 6976], [2.22, 8.77, 13.78, 96.02, 10048], [4.15, 16.79, 8.17, 96.11, 16320]],
  soa: [null, [0.87, 3.50, 40.54, 96.61, 4032], [0.81, 3.23, 45.54, 97.43, 4223], [0.78, 3.06, 44.42, 98.06, 4605], [0.85, 3.44, 35.62, 98.42, 5369], [1.31, 5.53, 22.43, 98.80, 7680], [2.61, 11.16, 11.89, 98.96, 15104], [5.46, 23.28, 6.35, 99.01, 28416]],
};
for (const wz of [true]) {
  bad = 0;
  console.log(`\n== Liu 2018 Table I, ${wz ? "0..255" : "1..255"}  (got/paper, * = off by more than rounding)`);
  for (const id in liu) liu[id].forEach((w, m) => {
    if (!w) return;
    const s = stats8(id, { m }, wz);
    console.log(id.padEnd(9), m, "NMED", check(s.nmed, w[0], 0.0051), "MRED", check(s.mred, w[1], 0.0051), "PRED", check(s.pred, w[2], 0.0051), "ER", check(s.er, w[3], 0.0051), "WCE", check(s.wce, w[4], 0));
  });
  console.log("mismatches:", bad);
}

/* Yu et al., HEALM, ASP-DAC 2022, Table I（8 位，100 万随机样本）: mean, peak */
console.log("\n== HEALM 2022 Table I (Monte Carlo in the paper, so small differences are expected)");
const healm = [
  ["mitchell", {}, 3.76, 11.11], ["ta", { m: 1 }, 4.02, 12.03], ["ta", { m: 2 }, 4.79, 13.83], ["ta", { m: 3 }, 6.58, 17.25], ["ta", { m: 4 }, 10.29, 23.53],
  ["soa", { m: 1 }, 3.50, 11.11], ["soa", { m: 2 }, 3.23, 11.46], ["soa", { m: 3 }, 3.07, 12.36], ["soa", { m: 4 }, 3.47, 14.13],
  ["healms", { m: 1 }, 3.21, 11.11], ["healms", { m: 2 }, 3.17, 12.02], ["healms", { m: 3 }, 3.39, 13.79], ["healms", { m: 4 }, 4.26, 17.12],
  ["ilm", {}, 2.84, 11.11],
  ["realm", { M: 8, t: 0 }, 0.90, 3.96], ["realm", { M: 8, t: 1 }, 1.06, 4.76], ["realm", { M: 8, t: 2 }, 1.81, 8.27], ["realm", { M: 8, t: 3 }, 3.25, 12.80],
];
for (const [id, p, mean, peak] of healm) {
  const s = stats8(id, p, false);
  console.log(id.padEnd(9), JSON.stringify(p).padEnd(14), "mean", check(s.mred, mean, 0.02), "peak", check(s.peak, peak, 0.02));
}

/* Saadat et al., REALM, DATE 2020, Table I（16 位，2^24 随机样本）: bias mean min max */
console.log("\n== REALM 2020 Table I (16-bit)");
let seed = 12345;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const realm = [
  ["mitchell", {}, -3.85, 3.85, -11.11, 0], ["ilm", {}, -0.04, 2.89, -11.11, 11.11],
  ["mbm", { t: 0 }, -0.09, 2.58, -7.64, 7.81], ["mbm", { t: 6 }, -0.09, 2.58, -7.87, 8.20], ["mbm", { t: 9 }, -0.38, 2.70, -10.19, 10.94],
  ["realm", { M: 4, t: 0 }, -0.02, 1.38, -5.71, 5.21], ["realm", { M: 8, t: 0 }, -0.05, 0.75, -3.70, 2.88], ["realm", { M: 16, t: 0 }, 0.01, 0.42, -2.08, 1.79],
  ["realm", { M: 8, t: 6 }, -0.04, 0.76, -3.88, 3.13], ["realm", { M: 8, t: 9 }, -0.18, 1.06, -5.27, 4.81], ["realm", { M: 16, t: 8 }, 0.02, 0.55, -2.84, 2.68],
  ["maa3", { m: 9 }, -3.84, 3.86, -11.56, 0.78], ["maa3", { m: 12 }, -3.81, 4.37, -14.66, 5.88],
  ["soa", { m: 9 }, -3.58, 3.63, -11.56, 1.56], ["soa", { m: 11 }, -2.80, 3.34, -12.91, 6.25], ["soa", { m: 12 }, -1.75, 3.58, -14.66, 12.50],
];
for (const [id, p, bias, mean, mn, mx] of realm) {
  const fast = L.multiplier(16, id, p);
  let sb = 0, sm = 0, lo = 0, hi = 0, n = 0; seed = 7;
  for (let i = 0; i < 2 ** 22; i++) {
    const a = Math.floor(rnd() * 65536), b = Math.floor(rnd() * 65536); if (!a || !b) continue;
    const v = fast(a, b); if (i < 200000 && v !== L.multiply(a, b, 16, id, p)) throw new Error("fast != trace " + id); const r = v / (a * b) - 1; n++; sb += r; sm += Math.abs(r); lo = Math.min(lo, r); hi = Math.max(hi, r);
  }
  console.log(id.padEnd(9), JSON.stringify(p).padEnd(15), "bias", check(sb / n * 100, bias, 0.02), "mean", check(sm / n * 100, mean, 0.02), "min", check(lo * 100, mn, 0.06), "max", check(hi * 100, mx, 0.06));
}

let cmp = 0; for (const id in L.METHODS) for (let m = 0; m <= 4; m++) { const p = { m, t: m, M: 8 }, g = L.multiplier(8, id, p); for (let a = 0; a < 256; a++) for (let b = 0; b < 256; b++) { cmp++; if (g(a, b) !== L.multiply(a, b, 8, id, p)) throw new Error("fast != trace " + id + a + "," + b); } }
console.log("\nfast version equals step-by-step version on", cmp, "8-bit cases");
