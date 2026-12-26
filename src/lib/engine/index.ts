// 引擎组装：数据注入（不碰网络），API 路由与 CLI 脚本共用。口径：spec §5。
// dataMode 由调用方按 resolver 实际来源覆盖（此处恒 'live' 占位）。

import type { EngineOutput, PriceSeries, Position, SimulationData } from "@/lib/types";
import { alignSeries } from "./alignment";
import {
  annualVol,
  concentration,
  correlationMatrix,
  maxDrawdown,
  var95,
} from "./metrics";
import { FULL } from "./weights";
import { riskScore } from "./score";
import { stressScenarios } from "./stress";

export function composeFromSeries(
  positions: Position[],
  seriesBySymbol: Record<string, PriceSeries>,
  benchmarks: Record<string, PriceSeries>,
  stressReturns: SimulationData["stressReturns"],
  onSample?: (data: SimulationData) => void,
): EngineOutput {
  const cryptoSymbols = new Set(positions.filter((p) => p.type === "CRYPTO").map((p) => p.symbol));
  // 数据源内部 symbol（如 BTCUSDT）与组合代码（BTC）可能不同：统一成组合代码再对齐
  const aligned = alignSeries(
    positions.map((p) => ({ ...seriesBySymbol[p.symbol], symbol: p.symbol })),
    cryptoSymbols,
  );

  const seriesVol = (s: PriceSeries, periods = 252) => {
    const rets: number[] = [];
    for (let i = 1; i < s.closes.length; i++) rets.push(s.closes[i] / s.closes[i - 1] - 1);
    return annualVol(rets, periods);
  };
  const hsiVol = seriesVol(benchmarks.hsi);
  const spxVol = seriesVol(benchmarks.spx);

  // 每资产年化波动率（单资产口径：crypto √365、股票 √252）供情景联动
  const perAssetVol: Record<string, number> = {};
  for (const p of positions) {
    perAssetVol[p.symbol] = seriesVol(
      seriesBySymbol[p.symbol],
      cryptoSymbols.has(p.symbol) ? 365 : 252,
    );
  }

  const nDays = aligned.dates.length - 1;
  if (nDays < 2) throw new Error("insufficient common returns");
  const data: SimulationData = {
    sample: { start: aligned.dates[0], end: aligned.dates[nDays], returns: nDays },
    returns: aligned.returns,
    benchmarkVol: { hsi: hsiVol, spx: spxVol },
    perAssetVol,
    stressReturns,
  };
  const result = calculate(positions, data);
  onSample?.(data);
  return result;
}

/** 仅在原组合的固定标的、总额和行情上调整权重，不请求行情。 */
export function simulate(engine: EngineOutput, simulation: SimulationData, weights: number[]): EngineOutput {
  if (weights.length !== engine.positions.length ||
      (engine.sample && (engine.sample.start !== simulation.sample.start ||
        engine.sample.end !== simulation.sample.end || engine.sample.returns !== simulation.sample.returns)) ||
      !engine.positions.every((p, i) => Number.isFinite(weights[i]) && weights[i] > 0 && weights[i] < 1 &&
        simulation.returns[p.symbol]?.length === simulation.sample.returns) ||
      Math.abs(weights.reduce((sum, n) => sum + n, 0) - 1) > 1e-10) {
    throw new Error("模拟权重或样本无效");
  }
  const total = engine.positions.reduce((sum, p) => sum + p.amountUsd, 0);
  const positions = engine.positions.map((p, i) => ({
    ...p,
    amountUsd: weights[i] === p.amountUsd / total ? p.amountUsd : weights[i] * total,
  }));
  const result = calculate(positions, simulation, total, weights);
  return { ...result, dataMode: engine.dataMode, generatedAt: engine.generatedAt };
}

function calculate(
  positions: Position[],
  data: SimulationData,
  valueUsd = positions.reduce((sum, p) => sum + p.amountUsd, 0),
  explicitWeights?: number[],
): EngineOutput {
  const { sample, returns, perAssetVol, stressReturns, benchmarkVol: { hsi: hsiVol, spx: spxVol } } = data;
  const nDays = sample.returns;
  const periodsPerYear = positions.every(p => p.type === "CRYPTO") ? 365 : 252;
  const weights = Object.fromEntries(positions.map((p, i) => {
    // 恢复权重后补填总额，乘除的浮点尾差可能让 60% 错落在低一档。
    // 仅校正与整数基点相差机器精度的数，不抹掉用户原始的小额持仓。
    const raw = p.amountUsd / valueUsd;
    const nearest = Math.round(raw * FULL) / FULL;
    const value = Math.abs(raw - nearest) <= Number.EPSILON * raw * 4 ? nearest : raw;
    return [p.symbol, explicitWeights?.[i] ?? value];
  }));
  // 组合日收益 = 固定权重加权和；再重构组合净值曲线供回撤计算
  const portReturns: number[] = [];
  for (let t = 0; t < nDays; t++) {
    portReturns.push(positions.reduce((a, p) => a + weights[p.symbol] * returns[p.symbol][t], 0));
  }
  let nav = 100;
  const navCloses: number[] = [];
  for (const r of portReturns) {
    navCloses.push(nav);
    nav *= 1 + r;
  }
  navCloses.push(nav);

  const vol = annualVol(portReturns, periodsPerYear);
  const mdd = maxDrawdown(navCloses);
  const varResult = var95(portReturns, valueUsd);
  const conc = concentration(positions.map((p) => weights[p.symbol]));
  const corr = correlationMatrix(returns);

  // 平均两两相关（上三角）
  let sum = 0;
  let count = 0;
  for (let i = 0; i < corr.symbols.length; i++) {
    for (let j = i + 1; j < corr.symbols.length; j++) {
      sum += corr.matrix[i][j];
      count++;
    }
  }
  const avgPairwiseCorr = count > 0 ? sum / count : 0;

  const scenarios = stressScenarios({
    positions: positions.map((p) => ({ symbol: p.symbol, weight: weights[p.symbol] })),
    windowReturns: stressReturns,
    perAssetVol,
    correlations: Object.fromEntries(
      corr.symbols.map((s, i) => [s, Object.fromEntries(corr.symbols.map((s2, j) => [s2, corr.matrix[i][j]]))]),
    ),
    valueUsd,
  });

  const score = riskScore({
    annualVol: vol,
    maxDrawdown: mdd,
    var95Pct: varResult.pct,
    topWeight: conc.top,
    avgPairwiseCorr,
  });

  const output: EngineOutput = {
    sample,
    positions,
    attribution: volatilityAttribution(positions, weights, returns, portReturns),
    metrics: {
      annualVol: vol,
      maxDrawdown: mdd,
      var95Pct: varResult.pct,
      var95Usd: varResult.usd,
      topWeight: conc.top,
      hhi: conc.hhi,
      avgPairwiseCorr,
      benchmarkVolMultiple: {
        hsi: hsiVol > 0 ? vol / hsiVol : 0,
        spx: spxVol > 0 ? vol / spxVol : 0,
      },
    },
    correlation: corr,
    scenarios,
    score,
    dataMode: "live",
    generatedAt: new Date().toISOString(),
  };
  const assertFinite = (value: unknown): void => {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("non-finite engine result");
    if (value && typeof value === "object") Object.values(value).forEach(assertFinite);
  };
  assertFinite(output);
  return output;
}

/** 欧拉波动贡献比例 = wᵢ × cov(rᵢ, rₚ) / var(rₚ)。分子和分母使用相同交易日，年化因子抵消。 */
function volatilityAttribution(
  positions: Position[],
  weights: Record<string, number>,
  returns: Record<string, number[]>,
  portfolio: number[],
) {
  const mean = (xs: number[]) => xs.reduce((total, x) => total + x, 0) / xs.length;
  const center = mean(portfolio);
  const deviations = portfolio.map(r => r - center);
  const squareSum = deviations.reduce((sum, d) => sum + d * d, 0);
  // 完全对冲、常数收益时，价格除法和求和可能留下浮点噪声。
  const flat = squareSum <= portfolio.length * Number.EPSILON ** 2;
  return positions.map(({ symbol }) => {
    const weight = weights[symbol];
    const xs = returns[symbol];
    const average = mean(xs);
    const productSum = xs.reduce((sum, x, i) => sum + (x - average) * deviations[i], 0);
    return { symbol, weight, contribution: flat ? null : weight * productSum / squareSum };
  });
}
