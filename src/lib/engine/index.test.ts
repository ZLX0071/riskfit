import { describe, expect, test } from "vitest";
import { composeFromSeries, simulate } from "./index";
import type { PriceSeries, Position, SimulationData } from "@/lib/types";

function genSeries(symbol: string, days: number, start: number, drift: number, amp: number): PriceSeries {
  const dates: string[] = [];
  const closes: number[] = [];
  const startMs = Date.UTC(2025, 0, 6);
  let c = start;
  for (let i = 0; i < days; i++) {
    dates.push(new Date(startMs + i * 86400000).toISOString().slice(0, 10));
    closes.push(c);
    c = c * (1 + drift + amp * Math.sin(i / 5));
  }
  return { symbol, dates, closes };
}

const POSITIONS: Position[] = [
  { symbol: "AAPL", type: "US", amountUsd: 40000 },
  { symbol: "0700.HK", type: "HK", amountUsd: 35000 },
  { symbol: "BTC", type: "CRYPTO", amountUsd: 25000 },
];

const SERIES: Record<string, PriceSeries> = {
  AAPL: genSeries("AAPL", 60, 200, 0.001, 0.012),
  "0700.HK": genSeries("0700.HK", 60, 300, 0.0008, 0.014),
  BTC: genSeries("BTC", 60, 50000, 0.004, 0.03),
};

const BENCHMARKS: Record<string, PriceSeries> = {
  hsi: genSeries("^HSI", 60, 18000, 0.0005, 0.009),
  spx: genSeries("^GSPC", 60, 5000, 0.0006, 0.008),
};

const STRESS = {
  AAPL: { y2008: -0.5, y2022: -0.25 },
  "0700.HK": { y2008: -0.45, y2022: -0.3 },
  BTC: { y2022: -0.7 },
};

function walkFinite(v: unknown, path = "$"): string[] {
  const bad: string[] = [];
  if (typeof v === "number") {
    if (!Number.isFinite(v)) bad.push(path);
  } else if (Array.isArray(v)) {
    v.forEach((x, i) => bad.push(...walkFinite(x, `${path}[${i}]`)));
  } else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v)) bad.push(...walkFinite(x, `${path}.${k}`));
  }
  return bad;
}

describe("composeFromSeries", () => {
  const out = composeFromSeries(POSITIONS, SERIES, BENCHMARKS, STRESS);

  test("schema 完整：五指标+基准对照+3 情景+评分+相关矩阵", () => {
    expect(out.metrics.annualVol).toBeGreaterThan(0);
    expect(out.metrics.var95Pct).toBeGreaterThanOrEqual(0);
    expect(out.metrics.benchmarkVolMultiple.hsi).toBeGreaterThan(0);
    expect(out.metrics.benchmarkVolMultiple.spx).toBeGreaterThan(0);
    expect(out.scenarios).toHaveLength(3);
    expect(out.scenarios.map((s) => s.name)).toEqual(["2008级股灾", "2022币灾", "主导资产腰斩"]);
    expect(out.correlation.symbols).toEqual(["AAPL", "0700.HK", "BTC"]);
    expect(out.correlation.matrix).toHaveLength(3);
    expect(out.score.total).toBeGreaterThanOrEqual(1);
    expect(out.score.total).toBeLessThanOrEqual(10);
    expect(out.dataMode).toBe("live");
  });

  test("集中度与金额一致：top=0.4、hhi=0.345", () => {
    expect(out.metrics.topWeight).toBeCloseTo(0.4, 10);
    expect(out.metrics.hhi).toBeCloseTo(0.345, 10);
  });

  test("情景亏损金额 = 亏损% × 10 万美元", () => {
    for (const s of out.scenarios) {
      expect(s.lossUsd).toBeCloseTo(s.lossPct * 100000, 6);
    }
  });

  test("全量数值有限（无 NaN/Infinity）", () => {
    expect(walkFinite(out)).toEqual([]);
  });

  test("序列内部 symbol 与组合代码不一致时仍对齐（BTCUSDT vs BTC）", () => {
    const renamed: Record<string, PriceSeries> = {
      ...SERIES,
      BTC: { ...SERIES.BTC, symbol: "BTCUSDT" },
    };
    const r = composeFromSeries(POSITIONS, renamed, BENCHMARKS, STRESS);
    expect(r.correlation.symbols).toEqual(["AAPL", "0700.HK", "BTC"]);
    expect(walkFinite(r)).toEqual([]);
  });
});

test("单品种波动率保留非股票交易日的加密资产涨跌", () => {
  const positions = [{ ...POSITIONS[0], amountUsd: 75000 }, POSITIONS[2]];
  const dates = SERIES.AAPL.dates.slice(0, 4);
  const series = {
    AAPL: { symbol: "AAPL", dates: [dates[0], dates[2], dates[3]], closes: [100, 110, 99] },
    BTC: { symbol: "BTC", dates, closes: [100, 100, 110, 99] },
  };
  const out = composeFromSeries(positions, series, BENCHMARKS, STRESS);
  // 对齐相关为 1；BTC 日收益 [0, +10%, -10%]，AAPL [+10%, -10%]。
  expect(out.scenarios[2].lossPct).toBeCloseTo(0.375 + 0.125 * Math.sqrt((2 / 3) * 365 / 252));
});

test("报告样本只计共同日收益，拒绝单一收益或非有限结果", () => {
  const out = composeFromSeries(POSITIONS, SERIES, BENCHMARKS, STRESS);
  expect(out.sample).toEqual({ start: SERIES.AAPL.dates[0], end: SERIES.AAPL.dates[59], returns: 59 });
  const short = { ...SERIES.AAPL, dates: SERIES.AAPL.dates.slice(0, 2), closes: [100, 90] };
  expect(() => composeFromSeries(POSITIONS, {...SERIES, AAPL: short}, BENCHMARKS, STRESS)).toThrow();
  const extreme = {...SERIES.AAPL, closes: [Number.MIN_VALUE, ...SERIES.AAPL.closes.slice(1)]};
  expect(() => composeFromSeries(POSITIONS, {...SERIES, AAPL: extreme}, BENCHMARKS, STRESS)).toThrow();
});

describe("固定样本重算", () => {
  let data: SimulationData;
  const original = composeFromSeries(POSITIONS, SERIES, BENCHMARKS, STRESS, d => { data = d; });
  original.dataMode = "snapshot";

  test("原权重复现报告，调整后与同组行情重新体检逐项一致", () => {
    expect(simulate(original, data, [0.4, 0.35, 0.25])).toEqual(original);
    const updated = simulate(original, data, [0.2, 0.3, 0.5]);
    const target = POSITIONS.map((p, i) => ({ ...p, amountUsd: [20000, 30000, 50000][i] }));
    const reference = composeFromSeries(target, SERIES, BENCHMARKS, STRESS);
    expect(updated).toEqual({ ...reference, generatedAt: original.generatedAt, dataMode: "snapshot" });
    expect(updated.scenarios[2].lossPct).not.toBe(original.scenarios[2].lossPct);
    expect(updated.attribution!.reduce((sum, a) => sum + a.contribution!, 0)).toBeCloseTo(1, 12);
    expect(original.attribution!.map(a => a.weight)).toEqual([0.4, 0.35, 0.25]);
  });

  test("不同总额不应使同一模拟权重落入不同的集中度分档", () => {
    // 109 × 0.6 / 109 在双精度下小于 0.6。
    const small = { ...original, positions: POSITIONS.map((p, i) => ({ ...p, amountUsd: [50, 40, 19][i] })) };
    const weights = [0.6, 0.2, 0.2];
    expect(simulate(small, data, weights).score).toEqual(simulate(original, data, weights).score);
    const restored = composeFromSeries(POSITIONS.map((p, i) => ({ ...p, amountUsd: weights[i] * 109 })),
      SERIES, BENCHMARKS, STRESS);
    expect(restored.metrics.topWeight).toBe(0.6);
    expect(restored.score).toEqual(simulate(original, data, weights).score);
  });

  test("拒绝无效权重、资产不匹配和行情长度不符", () => {
    for (const weights of [[0.4, 0.6], [0.4, 0, 0.6], [-0.1, 0.7, 0.4], [NaN, 0.2, 0.8], [0.4, 0.4, 0.4]]) {
      expect(() => simulate(original, data, weights)).toThrow();
    }
    for (const returns of [{}, { ...data.returns, BTC: [0] }]) {
      expect(() => simulate(original, { ...data, returns }, [0.4, 0.35, 0.25])).toThrow();
    }
  });

  test("完全反向收益，负贡献可抵消超过 100% 的正贡献，完全对冲时不归因", () => {
    const dates = SERIES.AAPL.dates.slice(0, 3);
    const pair = [POSITIONS[0], POSITIONS[2]].map(p => ({ ...p, amountUsd: 100 }));
    const opposite = {
      AAPL: { symbol: "AAPL", dates, closes: [100, 125, 93.75] },
      BTC: { symbol: "BTC", dates, closes: [100, 75, 93.75] },
    };
    let sample!: SimulationData;
    const flat = composeFromSeries(pair, opposite, BENCHMARKS, STRESS, d => { sample = d; });
    expect(flat.attribution!.map(a => a.contribution)).toEqual([null, null]);
    const hedge = simulate(flat, sample, [0.75, 0.25]);
    expect(hedge.attribution!.map(a => a.contribution)).toEqual([1.5, -0.5]);
  });
});
