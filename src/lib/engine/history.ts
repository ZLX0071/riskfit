import { findAsset } from "@/lib/assets";
import type { EngineOutput } from "@/lib/types";

const events = ["2008级股灾", "2022币灾", "主导资产腰斩"] as const;

export type HistorySnapshot = Pick<EngineOutput, "generatedAt" | "dataMode" | "sample"> &
  Pick<EngineOutput["metrics"], "annualVol" | "maxDrawdown" | "var95Pct" | "topWeight"> & {
    simulated: boolean;
    score: number;
    leader: string;
    scenarios: { name: string; lossPct: number }[];
  };

export function stressLeader({attribution,positions}: EngineOutput) {
  return attribution?.length
    ? attribution.reduce((a, b) => b.weight > a.weight ? b : a).symbol
    : positions.reduce((a, b) => b.amountUsd > a.amountUsd ? b : a).symbol;
}

export function captureHistory(engine: EngineOutput, simulated: boolean): HistorySnapshot {
  const { generatedAt, dataMode, sample, scenarios, metrics } = engine;
  const { annualVol, maxDrawdown, var95Pct, topWeight } = metrics;
  const leader = stressLeader(engine);
  return {
    generatedAt, dataMode, simulated, score: engine.score.total,
    annualVol, maxDrawdown, var95Pct, topWeight, leader,
    ...(sample && { sample: { start: sample.start, end: sample.end, returns: sample.returns } }),
    scenarios: scenarios.map(({ name, lossPct }) => ({ name, lossPct })),
  };
}

function validDay(day: unknown): day is string {
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

function ratio(n: unknown): n is number {
  return typeof n === "number" && n >= 0 && n <= 1 + 1e-12;
}

// 从不可信的本机数据重新投影，不把额外属性带回存储。
export function parseHistory(input: unknown): HistorySnapshot | null {
  if (!input || typeof input !== "object") return null;
  const { generatedAt, dataMode, simulated, sample, score, annualVol, maxDrawdown,
    var95Pct, topWeight, leader, scenarios } = input as HistorySnapshot;
  if (typeof generatedAt !== "string" || !Number.isFinite(Date.parse(generatedAt)) ||
      new Date(generatedAt).toISOString() !== generatedAt ||
      !["snapshot", "cache", "live"].includes(dataMode) || typeof simulated !== "boolean" ||
      !Number.isFinite(score) || score < 1 || score > 10 ||
      typeof annualVol !== "number" || !Number.isFinite(annualVol * 100) || annualVol < 0 ||
      !ratio(maxDrawdown) || !ratio(var95Pct) || !ratio(topWeight) || !topWeight ||
      typeof leader !== "string" || findAsset(leader)?.symbol !== leader) return null;
  if (sample !== undefined && (!sample || !validDay(sample.start) || !validDay(sample.end) ||
      sample.start >= sample.end || !Number.isSafeInteger(sample.returns) || sample.returns < 2)) return null;
  if (!Array.isArray(scenarios) || scenarios.length !== events.length ||
      !events.every(name => scenarios.some(s => s?.name === name && ratio(s.lossPct)))) return null;
  return {
    generatedAt, dataMode, simulated, score, annualVol, maxDrawdown, var95Pct, topWeight, leader,
    ...(sample && { sample: { start: sample.start, end: sample.end, returns: sample.returns } }),
    scenarios: scenarios.map(({ name, lossPct }) => ({ name, lossPct })),
  };
}

function metric(label: string, from: number, to: number, score = false) {
  // 对展示精度下的值作差，避免相同读数显示非零差异。
  const value = (n: number) => score ? n.toFixed(1) : (n * 100).toFixed(2);
  const a = value(from), b = value(to);
  const diff = Number(b) - Number(a);
  const suffix = score ? "" : "%";
  return {
    label, before: a + suffix, after: b + suffix,
    change: diff === 0 ? "持平" : (diff > 0 ? "+" : "") + diff.toFixed(score ? 1 : 2) +
      (score ? " 分" : " 个百分点"),
  };
}

export function compareHistory(before: HistorySnapshot, after: HistorySnapshot, sameWeights: boolean) {
  const notes: string[] = [];
  const a = before.sample, b = after.sample;
  if (!sameWeights) notes.push("标的、权重或并列顺序有变化，差异不能只归因于行情。");
  if (!a || !b) notes.push("缺少样本信息，无法确认行情是否更新。");
  else if (a.start === b.start && a.end === b.end && a.returns === b.returns)
    notes.push("样本区间和数量未变，报告日期变化不代表行情更新。");
  else if (b.end < a.end) notes.push("本次样本截止日更早，可能使用了较旧的行情。");
  else notes.push("样本区间或数量有变化，差异反映两次估算，不代表持有期收益。");
  if (before.dataMode !== after.dataMode) notes.push("两次行情来源不同，请核对样本日期。");
  const rows = [
    metric("风险体质分", before.score, after.score, true),
    metric("年化波动率", before.annualVol, after.annualVol),
    metric("最大回撤", before.maxDrawdown, after.maxDrawdown),
    metric("单日 VaR", before.var95Pct, after.var95Pct),
    metric("最大持仓占比", before.topWeight, after.topWeight),
  ];
  for (const name of events) {
    const from = before.scenarios.find(s => s.name === name);
    const to = after.scenarios.find(s => s.name === name);
    if (!from || !to) continue;
    const row = metric(name + "损失", from.lossPct, to.lossPct);
    if (name === "主导资产腰斩" && before.leader !== after.leader) {
      row.change = "—";
      notes.push(`腰斩对象由 ${before.leader} 变为 ${after.leader}，冲击不同，不计算差值。`);
    }
    rows.push(row);
  }
  return { rows, notes };
}
