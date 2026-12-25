/* ===== 计算核心：全部为位精确的整数行为模型，与界面无关 =====
 * 记号：N 位无符号输入 A = 2^ka (1+x)，小数部分统一左对齐成 F = N-1 位整数 X = x·2^F。
 * 每种方法只决定"小数部分怎么相加、怎么补偿"，最后都用同一个反对数（移位）还原。
 */
const LogMul = (() => {
  const floorLog2 = (a) => 31 - Math.clz32(a);
  const ln2 = Math.LN2;

  /* ---------- 近似加法器：a、b 为 F 位小数，返回和（可含进位 2^F） ---------- */
  const adders = {
    exact: (a, b) => a + b,
    // 低 m 位直接截断为 0，不产生进位
    ta: (a, b, m) => ((a >> m) + (b >> m)) << m,
    // 低 m 位用或门，向高位的进位为 a[m-1]·b[m-1]
    loa: (a, b, m) => {
      if (m === 0) return a + b;
      const mask = (1 << m) - 1, cin = (a >> (m - 1)) & (b >> (m - 1)) & 1;
      return (((a >> m) + (b >> m) + cin) << m) | ((a | b) & mask);
    },
    // 低 m 位直接取 b，进位取 a[m-1]
    maa3: (a, b, m) => {
      if (m === 0) return a + b;
      const mask = (1 << m) - 1, cin = (a >> (m - 1)) & 1;
      return (((a >> m) + (b >> m) + cin) << m) | (b & mask);
    },
    // 低 m 位恒为 1，进位为 a[m-1]·b[m-1]
    soa: (a, b, m) => {
      if (m === 0) return a + b;
      const cin = (a >> (m - 1)) & (b >> (m - 1)) & 1;
      return (((a >> m) + (b >> m) + cin) << m) | ((1 << m) - 1);
    },
  };

  /* ---------- REALM 误差补偿表 s_ij（论文式 11），量化到 q 位 ---------- */
  const realmCache = new Map();
  function realmTable(M, q = 6) {
    const key = M + "/" + q;
    if (realmCache.has(key)) return realmCache.get(key);
    const table = [];
    const n = 256; // 每段中点法积分的点数
    for (let i = 0; i < M; i++) {
      for (let j = 0; j < M; j++) {
        let num = 0, den = 0;
        for (let p = 0; p < n; p++) {
          const x = (i + (p + 0.5) / n) / M;
          for (let r = 0; r < n; r++) {
            const y = (j + (r + 0.5) / n) / M;
            const w = 1 / ((1 + x) * (1 + y)), s = x + y;
            num += (s < 1 ? 1 + s : 2 * s) * w - 1;
            den += w;
          }
        }
        const exact = -num / den;
        table.push({ exact, q: Math.round(exact * 2 ** q) / 2 ** q });
      }
    }
    realmCache.set(key, table);
    return table;
  }

  /* 截断 t 位并把剩余最低位置 1，用来抵消截断误差（MBM、REALM 的做法） */
  const truncRound = (v, t) => (t === 0 ? v : ((v >> (t + 1)) << (t + 1)) | (1 << t));

  /* ---------- 方法表 ----------
   * frac(X, Y, F, p) 返回 { S, c }：S 为 F 位小数和（可含进位），c 为补偿量（单位 2^-F，按 S<1 计）
   */
  const METHODS = {
    mitchell: {
      name: "Mitchell", params: [],
      frac: (X, Y) => ({ S: X + Y, c: 0 }),
    },
    ta: {
      name: "ALM-TA", params: ["m"],
      frac: (X, Y, F, p) => ({ S: adders.ta(X, Y, p.m), c: 0 }),
    },
    loa: {
      name: "ALM-LOA", params: ["m"],
      frac: (X, Y, F, p) => ({ S: adders.loa(X, Y, p.m), c: 0 }),
    },
    maa3: {
      name: "ALM-MAA3", params: ["m"],
      frac: (X, Y, F, p) => ({ S: adders.maa3(X, Y, p.m), c: 0 }),
    },
    soa: {
      name: "ALM-SOA", params: ["m"],
      frac: (X, Y, F, p) => ({ S: adders.soa(X, Y, p.m), c: 0 }),
    },
    healms: {
      name: "HEALM-TA-S", params: ["m"],
      // 截断加法器的最低有效位补一个进位 2^-(F-m)
      frac: (X, Y, F, p) => ({ S: adders.ta(X, Y, p.m) + (1 << p.m), c: 0 }),
    },
    ilm: {
      name: "ILM", params: [], nearest: true,
      frac: (X, Y) => ({ S: X + Y, c: 0 }),
    },
    mbm: {
      name: "MBM", params: ["t"],
      // 理论平均误差为 1/12；5/64 是能复现原文误差表的硬件取值
      frac: (X, Y, F, p) => ({ S: truncRound(X, p.t) + truncRound(Y, p.t), c: 2 ** F * 5 / 64 }),
    },
    realm: {
      name: "REALM", params: ["M", "t"],
      frac: (X, Y, F, p) => {
        const b = Math.log2(p.M), i = X >> (F - b), j = Y >> (F - b);
        return { S: truncRound(X, p.t) + truncRound(Y, p.t), c: realmTable(p.M)[i * p.M + j].q * 2 ** F };
      },
    },
  };

  /* 对数近似：返回特征 k 与 F 位小数 X（ILM 的 X 可为负） */
  function encode(a, N, nearest) {
    const F = N - 1;
    let k = floorLog2(a);
    let X = (a - 2 ** k) * 2 ** (F - k);
    // ILM：离哪个 2 的幂更近就用哪个，x 落在 [-1/4, 1/2)
    if (nearest && X >= 2 ** (F - 1)) { X = (X - 2 ** F) / 2; k += 1; }
    return { k, X };
  }

  /* 完整计算过程，供逐步演示使用 */
  function trace(a, b, N, id, p) {
    const m = METHODS[id], F = N - 1, one = 2 ** F;
    if (a === 0 || b === 0) return { product: 0, zero: true };
    const A = encode(a, N, m.nearest), B = encode(b, N, m.nearest);
    const { S, c } = m.frac(A.X, B.X, F, p);
    const carry = S >= one ? 1 : 0, exp = A.k + B.k + carry;
    // 有进位时补偿量减半；补偿量只保留到加法器的最低位（截断 t 位后为 2^t）
    const grid = 2 ** (p.t || 0), cUsed = Math.floor((carry ? c / 2 : c) / grid) * grid;
    const frac = S - carry * one + cUsed;
    const raw = 2 ** exp * (1 + frac / one);
    const product = Math.min(Math.floor(raw), 2 ** (2 * N) - 1);
    return { A, B, S, c, cUsed, carry, exp, frac, raw, product, F };
  }

  /* 批量计算用的快速版本：先把每个操作数的 k、X 查表，再内联还原。结果与 trace 完全一致（verify.cjs 会检查） */
  function multiplier(N, id, p) {
    const m = METHODS[id], F = N - 1, one = 2 ** F, size = 2 ** N, cap = 2 ** (2 * N) - 1;
    const K = new Uint8Array(size), X = new Float64Array(size); // ILM 的 X 可能带半位，不能用整数数组
    for (let a = 1; a < size; a++) { const e = encode(a, N, m.nearest); K[a] = e.k; X[a] = e.X; }
    const pow = Float64Array.from({ length: 2 * N + 2 }, (_, i) => 2 ** i), grid = 2 ** (p.t || 0);
    return (a, b) => {
      if (a === 0 || b === 0) return 0;
      const { S, c } = m.frac(X[a], X[b], F, p);
      let e = K[a] + K[b], s = S, h = c;
      if (S >= one) { e++; s -= one; h /= 2; }
      if (h) s += Math.floor(h / grid) * grid;
      return Math.min(Math.floor(pow[e] * (1 + s / one)), cap);
    };
  }
  const multiply = (a, b, N, id, p) => (a === 0 || b === 0 ? 0 : trace(a, b, N, id, p).product);

  return { METHODS, multiply, multiplier, trace, encode, realmTable, floorLog2, log2: (v) => Math.log(v) / ln2 };
})();
if (typeof module !== "undefined") module.exports = LogMul;
