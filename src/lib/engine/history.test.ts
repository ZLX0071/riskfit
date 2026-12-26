import { expect, test } from "vitest";
import { captureHistory, compareHistory, parseHistory } from "./history";
import type { EngineOutput } from "@/lib/types";

function report(): EngineOutput {
  return {
    generatedAt: "2026-01-08T01:00:00.000Z",
    sample: { start: "2026-01-01", end: "2026-01-07", returns: 4 },
    dataMode: "snapshot",
    positions: [
      { symbol: "BTC", type: "CRYPTO", amountUsd: 75193 },
      { symbol: "AAPL", type: "US", amountUsd: 75193 },
    ],
    score: { total: 5.2, detail: [] },
    metrics: {
      annualVol: 0.23, maxDrawdown: 0.1, var95Pct: 0.02, var95Usd: 3007.72, topWeight: 0.5,
      hhi: 0.5, avgPairwiseCorr: 0.2, benchmarkVolMultiple: { hsi: 1, spx: 1 },
    },
    correlation: { symbols: [], matrix: [] },
    scenarios: ["2008级股灾", "2022币灾", "主导资产腰斩"].map((name, i) =>
      ({ name, lossPct: i / 10, lossUsd: i * 15038.6 })),
  };
}

test("基线独立于报告，读写都剥离金额和无关字段", () => {
  const output = report();
  const snap = captureHistory(output, true);
  output.sample!.returns++;
  output.scenarios[0].lossPct = 1;
  expect(snap.sample?.returns).toBe(4);
  expect(snap.scenarios[0].lossPct).toBe(0);
  expect(snap.leader).toBe("BTC");
  expect(JSON.stringify(snap)).not.toMatch(/Usd|75193|3007|15038|positions/);
  expect(parseHistory({ ...snap, positions: output.positions,
    sample: { ...snap.sample, amountUsd: 75193 },
    scenarios: snap.scenarios.map(s => ({ ...s, lossUsd: 100 })) })).toEqual(snap);
});

test("拒绝损坏日期、无效来源和被替换的情景", () => {
  const snap = captureHistory(report(), false);
  for (const patch of [
    { generatedAt: "2026-02-30T00:00:00.000Z" }, { dataMode: "remote" }, { simulated: 1 },
    { sample: { ...snap.sample, start: "2026-02-30" } }, { score: 11 }, { annualVol: Infinity },
    { leader: "未知" }, { maxDrawdown: 2 }, { var95Pct: -0.1 }, { scenarios: [null, null, null] },
    { scenarios: Array(3).fill(snap.scenarios[0]) },
  ]) expect(parseHistory({ ...snap, ...patch })).toBeNull();
});

test("跨日按名称对齐，用分值和百分点表示差异，日期变化不代表行情更新", () => {
  const snap = captureHistory(report(), false);
  const { rows, notes } = compareHistory(snap, {
    ...snap, generatedAt: "2026-01-09T00:00:00.000Z", score: 5.4, annualVol: 0.201,
    scenarios: [...snap.scenarios].reverse(),
  }, true);
  expect(rows[0].change).toBe("+0.2 分");
  expect(rows[1]).toMatchObject({ before: "23.00%", after: "20.10%", change: "-2.90 个百分点" });
  expect(rows.slice(2).every(row => row.change === "持平")).toBe(true);
  expect(notes.join("")).toContain("未变");
});

test("配置、来源和样本变化分开提示，腰斩对象变化不对比", () => {
  const snap = captureHistory(report(), false);
  const { rows, notes } = compareHistory(snap, {
    ...snap, dataMode: "cache", leader: "AAPL", sample: { ...snap.sample!, end: "2026-01-06" },
  }, false);
  expect(rows.find(r => r.label.includes("腰斩"))?.change).toBe("—");
  for (const word of ["权重", "更早", "来源", "BTC", "AAPL"]) expect(notes.join("")).toContain(word);
  expect(compareHistory(snap, { ...snap, sample: undefined }, true).notes.join("")).toContain("缺少");
});
