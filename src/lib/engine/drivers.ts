import type { EngineOutput, SimulationData } from "../types";
import { simulate } from "./index";
import { captureHistory, compareHistory, parseHistory, type HistorySnapshot } from "./history";

type Weight = { symbol: string; weight: number };

export interface DriverRow {
  label: string;
  before: string;
  bridge: string;
  after: string;
  other: string;
  weight: string;
  total: string;
}

function unavailable(reason: string) {
  return { reason, rows: [] as DriverRow[], movements: [] as string[] };
}

// The old snapshot contains no return series. Reprice its allocation on today's
// sample first. The first difference includes all effects outside the weight step.
export function analyzeDrivers(
  before: HistorySnapshot, oldRows: Weight[], engine: EngineOutput, simulation?: SimulationData,
) {
  const current = engine.attribution;
  const weights = new Map(oldRows.map(r => [r.symbol, r.weight]));
  if (!current?.length || weights.size !== oldRows.length || weights.size !== current.length ||
    current.some(row => !weights.has(row.symbol))) {
    return unavailable("两次标的不同，缺少部分资产的同一段行情。仅展示整体变化。");
  }
  const leader = oldRows.reduce((a,b) => b.weight > a.weight ? b : a);
  if (leader.symbol !== before.leader || Math.abs(leader.weight - before.topWeight) > 1e-10 ||
      oldRows.some(r => !Number.isFinite(r.weight) || r.weight <= 0 || r.weight >= 1) ||
      Math.abs(oldRows.reduce((sum,r) => sum + r.weight, 0) - 1) > 1e-10) {
    return unavailable("历史权重与基线不一致，无法可靠拆分。");
  }
  const after = captureHistory(engine, false);
  const changes = current.map(row => ({
    symbol: row.symbol,
    delta: Math.round(row.weight * 10000) - Math.round(weights.get(row.symbol)! * 10000),
  }));
  const movements = changes.filter(r => r.delta !== 0).sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta))
    .map(r => r.symbol + " " + (r.delta > 0 ? "+" : "") + (r.delta / 100).toFixed(2) + " 个百分点");
  const same = current.every(r => Math.abs(r.weight - weights.get(r.symbol)!) < 1e-12);
  let bridge = after;
  if (!same) {
    const missing = "本次缺少匹配的试算样本，无法单独估算权重影响。";
    if (!simulation || !engine.sample) return unavailable(missing);
    try {
      // Missing stress data otherwise silently uses zero in the generic simulator.
      for (const { symbol } of oldRows) {
        const stress = simulation.stressReturns[symbol];
        if (!Number.isFinite(stress?.y2022) ||
            (stress.y2008 !== undefined && !Number.isFinite(stress.y2008)) ||
            !Number.isFinite(simulation.perAssetVol[symbol]) || simulation.perAssetVol[symbol] < 0 ||
            !simulation.returns[symbol]?.every(Number.isFinite)) return unavailable(missing);
      }
      // Preserve the previous tie-break order for the largest-holding stress test.
      const positions = oldRows.map(row => engine.positions.find(p => p.symbol === row.symbol)!);
      const recalculated = simulate({ ...engine, positions }, simulation, oldRows.map(r => r.weight));
      bridge = captureHistory(recalculated, true);
      if (!parseHistory(bridge)) return unavailable(missing);
    } catch {
      return unavailable(missing);
    }
  }
  // Reuse the report's rounded endpoints, units and incomparable-scenario rule.
  const first = compareHistory(before, bridge, true).rows;
  const second = compareHistory(bridge, after, same).rows;
  const rows = compareHistory(before, after, same).rows.flatMap((item, i) => {
    if ([item.change, first[i]?.change, second[i]?.change].some(v => !v || v === "—")) return [];
    return [{
      label: item.label, before: item.before, bridge: first[i].after, after: item.after,
      other: first[i].change, weight: second[i].change, total: item.change,
    }];
  });
  return { reason: null, rows, movements };
}
