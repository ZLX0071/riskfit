// RiskFit 共享类型。口径与规则见 docs/superpowers/specs/2026-10-06-riskfit-design.md §5。

export type AssetType = "HK" | "US" | "CRYPTO";

export interface Position {
  symbol: string;
  type: AssetType;
  amountUsd: number;
}

export interface PriceSeries {
  symbol: string;
  dates: string[]; // 升序 YYYY-MM-DD
  closes: number[];
}

export interface BenchmarkRef {
  symbol: string;
  annualVol: number;
}

/** 固定行情样本。仅传给浏览器沙盘，禁止放入报告、提示词和卡片。 */
export interface SimulationData {
  replay?: Record<"y2008" | "y2022", ReplayWindow>;
  sample: { start: string; end: string; returns: number };
  returns: Record<string, number[]>;
  benchmarkVol: { hsi: number; spx: number };
  perAssetVol: Record<string, number>;
  stressReturns: Record<string, { y2008?: number; y2022: number }>;
}

export interface EngineOutput {
  attribution?: { symbol: string; weight: number; contribution: number | null }[];
  positions: Position[];
  metrics: {
    annualVol: number;
    maxDrawdown: number;
    var95Pct: number;
    var95Usd: number;
    topWeight: number;
    hhi: number;
    avgPairwiseCorr: number;
    benchmarkVolMultiple: { hsi: number; spx: number };
  };
  correlation: { symbols: string[]; matrix: number[][] };
  scenarios: { name: string; lossPct: number; lossUsd: number }[];
  score: {
    total: number;
    detail: { metric: string; raw: number; score: number; weight: number }[];
  };
  dataMode: "live" | "cache" | "snapshot";
  generatedAt: string;
  sample?: SimulationData["sample"];
}

export interface AiReport {
  summary: string;
  riskPoints: string[];
  selfChecks: string[];
  source: "llm" | "template";
}

/** Web-only, date-aligned relative price paths. Missing symbols have no path. */
export interface ReplayWindow {
  dates: string[];
  factors: Record<string, number[]>;
  missing: string[];
  modes: Record<string, EngineOutput["dataMode"]>;
}
