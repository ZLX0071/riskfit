import { stressLeader } from "@/lib/engine/history";
import type { EngineOutput } from "@/lib/types";

// 比较仅留在当前页面，不保留持仓市值、美元损失或报告全文。
export function captureBaseline(engine: EngineOutput) {
  return {
    leader: stressLeader(engine),
    symbols: engine.correlation.symbols,
    sample: engine.sample,
    dataMode: engine.dataMode,
    scenarios: engine.scenarios.map(({ name, lossPct }) => ({ name, lossPct })),
  };
}

export type Baseline = ReturnType<typeof captureBaseline>;

export const modeLabel = {
  snapshot: "含内置快照，仅作演示",
  cache: "含缓存行情",
  live: "在线行情",
};
