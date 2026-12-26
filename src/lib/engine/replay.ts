import type { ReplayWindow } from "../types";

type Weight = { symbol: string; weight: number };
type ReplayPoint = {
  date: string;
  original: number;
  trial: number;
  originalDrawdown: number;
  trialDrawdown: number;
};

function validWeights(rows: Weight[]) {
  return rows.length >= 2 && rows.length <= 8 &&
    rows.every(r => r.symbol && Number.isFinite(r.weight) && r.weight > 0 && r.weight < 1) &&
    new Set(rows.map(r => r.symbol)).size === rows.length &&
    Math.abs(rows.reduce((sum, r) => sum + r.weight, 0) - 1) <= 1e-10;
}

function validDate(day: string) {
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

// Hold the initial allocation throughout. A missing asset keeps its initial
// value only with explicit consent. Never redistribute it across priced assets.
export function buildReplay(data: ReplayWindow, original: Weight[], trial: Weight[], holdMissing: boolean) {
  const missing = new Set(Array.isArray(data?.missing) ? data.missing : []);
  const missingWeight = (rows: Weight[]) =>
    rows.reduce((sum, r) => sum + (missing.has(r.symbol) ? r.weight : 0), 0);
  const coverage = { originalMissing: missingWeight(original), trialMissing: missingWeight(trial) };
  const stop = (reason: string) => ({ ...coverage, points: [] as ReplayPoint[], reason });
  const trialWeights = new Map(trial.map(r => [r.symbol, r.weight]));
  if (!validWeights(original) || !validWeights(trial) || original.length !== trial.length ||
      original.some(r => !trialWeights.has(r.symbol))) return stop("两组配置无法匹配，请重新体检。");
  if (!Array.isArray(data?.missing) || !Array.isArray(data.dates) || !data.factors ||
      missing.size !== data.missing.length || data.missing.some(s => !trialWeights.has(s)) ||
      Object.keys(data.factors).some(s => !trialWeights.has(s) || missing.has(s))) {
    return stop("回放数据与持仓不匹配。");
  }
  if (missing.size === original.length) return stop("所有标的均缺少该时段的历史报价，无法回放。");
  if (data.dates.length < 2) return stop("可用共同报价日不足，无法回放。");
  const assets = original.filter(r => !missing.has(r.symbol)).map(r => ({
    ...r, next: trialWeights.get(r.symbol)!, series: data.factors[r.symbol],
  }));
  if (assets.some(({series}) => !Array.isArray(series) || series.length !== data.dates.length || series[0] !== 1))
    return stop("历史走势缺失或基期不一致，无法回放。");
  if (missing.size && holdMissing !== true) return stop("部分标的缺少该时段的历史报价，完整组合无法回放。");

  const points: ReplayPoint[] = [];
  let peakA = 1, peakB = 1, drawdownA = 0, drawdownB = 0;
  for (let i = 0; i < data.dates.length; i++) {
    const date = data.dates[i];
    if (!validDate(date) || (i && date <= data.dates[i - 1])) return stop("历史日期异常，无法回放。");
    let a = 0, b = 0;
    for (const { series, weight, next } of assets) {
      const factor = series[i];
      if (!Number.isFinite(factor) || factor <= 0) return stop("历史走势异常，无法回放。");
      a += weight * (factor - 1);
      b += next * (factor - 1);
    }
    if (!Number.isFinite(a * 100) || !Number.isFinite(b * 100))
      return stop("组合变化超出计算范围，无法回放。");
    peakA = Math.max(peakA, 1 + a);
    peakB = Math.max(peakB, 1 + b);
    drawdownA = Math.max(drawdownA, (peakA - (1 + a)) / peakA);
    drawdownB = Math.max(drawdownB, (peakB - (1 + b)) / peakB);
    points.push({ date, original: a, trial: b, originalDrawdown: drawdownA, trialDrawdown: drawdownB });
  }
  return { points, ...coverage, reason: null };
}
