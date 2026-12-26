import { expect, test } from "vitest";
import { captureBaseline } from "./scenario-baseline";
import type { EngineOutput } from "@/lib/types";

test("情景对照仅保留来源、样本、代码和损失比例，不存金额", () => {
  const engine = {
    positions: [{ symbol: "BTC", amountUsd: 12345 }],
    correlation: { symbols: ["BTC"] },
    dataMode: "snapshot",
    sample: {start: "2025-01-01", end: "2025-04-01", returns: 90},
    scenarios: [{name: "主导资产腰斩", lossPct: 0.5, lossUsd: 6172.5}],
  } as EngineOutput;
  const baseline = captureBaseline(engine);
  expect(baseline).toEqual({
    leader: "BTC", symbols: ["BTC"], dataMode: "snapshot", sample: engine.sample,
    scenarios: [{name: "主导资产腰斩", lossPct: 0.5}],
  });
});

test("快速对照与引擎使用同一个并列首项，保留真实冲击对象", () => {
  const engine = {
    correlation: { symbols: ["BTC", "AAPL"] }, scenarios: [],
    attribution: [{symbol:"AAPL",weight:0.5},{symbol:"BTC",weight:0.5}],
    positions: [{symbol:"BTC",amountUsd:500},{symbol:"AAPL",amountUsd:500}],
  } as unknown as EngineOutput;
  expect(captureBaseline(engine).leader).toBe("AAPL");
});
