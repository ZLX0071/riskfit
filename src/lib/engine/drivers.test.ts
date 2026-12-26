import { expect, test } from "vitest";
import type { Position, SimulationData } from "@/lib/types";
import { analyzeDrivers } from "./drivers";
import { captureHistory } from "./history";
import { composeFromSeries } from "./index";

function report(apple: number, past = false) {
  const dates = Array.from({ length: 6 }, (_, i) => `2026-01-0${i + (past ? 1 : 2)}`);
  const series = {
    AAPL: { symbol: "AAPL", dates, closes: past ? [100, 100.1, 100, 100.2, 100.1, 100.3] : [100, 101, 100, 102, 101, 103] },
    MSFT: { symbol: "MSFT", dates, closes: past ? [100, 99.8, 99.9, 100, 99.8, 99.9] : [100, 95, 97, 91, 96, 95] },
  };
  const positions: Position[] = [
    { symbol: "AAPL", type: "US", amountUsd: apple },
    { symbol: "MSFT", type: "US", amountUsd: 100 - apple },
  ];
  let data!: SimulationData;
  const engine = composeFromSeries(positions, series, { hsi: series.AAPL, spx: series.MSFT },
    { AAPL: { y2022: -0.2 }, MSFT: { y2022: -0.4 } }, sample => { data = sample; });
  return { engine, data, snapshot: captureHistory(engine, false), rows: engine.attribution! };
}

function delta(raw: string) {
  if (raw === "持平") return 0;
  expect(raw).toMatch(/^[+-]\d+\.(?:\d 分|\d\d 个百分点)$/);
  return parseFloat(raw);
}

test("旧权重按代码重排，中间读数与本次行情独立重建的旧组合一致，两段变化逐项闭合", () => {
  const old = report(72, true);
  const current = report(55);
  const reference = report(72);
  const inputs = [old.snapshot, old.rows, current.engine, current.data];
  const original = structuredClone(inputs);
  const result = analyzeDrivers(old.snapshot, [...old.rows].reverse(), current.engine, current.data);
  expect(result.reason).toBeNull();
  const vol = result.rows.find(r => r.label === "年化波动率")!;
  const pct = (x: number) => (x * 100).toFixed(2) + "%";
  expect(vol.before).toBe(pct(old.snapshot.annualVol));
  expect(vol.bridge).toBe(pct(reference.snapshot.annualVol));
  expect(vol.after).toBe(pct(current.snapshot.annualVol));
  expect(delta(vol.other)).toBeGreaterThan(0);
  expect(delta(vol.weight)).toBeGreaterThan(0);
  expect(result.rows.find(r => r.label === "最大持仓占比")).toMatchObject({
    other: "持平", weight: "-17.00 个百分点", total: "-17.00 个百分点",
  });
  expect(result.rows.some(r => r.label.includes("腰斩"))).toBe(true);
  for (const r of result.rows) {
    expect(delta(r.other)).toBeCloseTo(parseFloat(r.bridge) - parseFloat(r.before), 8);
    expect(delta(r.weight)).toBeCloseTo(parseFloat(r.after) - parseFloat(r.bridge), 8);
    expect(delta(r.other) + delta(r.weight)).toBeCloseTo(delta(r.total), 8);
  }
  expect(inputs).toEqual(original);
});

test("权重未变时行情差别不计入配置影响", () => {
  const old = report(72, true);
  const current = report(72);
  const { rows } = analyzeDrivers(old.snapshot, old.rows, current.engine, current.data);
  expect(rows.some(r => r.other !== "持平")).toBe(true);
  expect(rows.every(r => r.weight === "持平" && r.total === r.other)).toBe(true);
});

test("同样本主导资产切换时跳过腰斩情景，保留可比事件", () => {
  const old = report(72);
  const current = report(30);
  const { rows } = analyzeDrivers(old.snapshot, old.rows, current.engine, current.data);
  expect(rows.some(r => r.label.includes("腰斩"))).toBe(false);
  expect(rows.some(r => r.label.includes("2022"))).toBe(true);
  expect(rows.every(r => r.other === "持平")).toBe(true);
});

test("旧配置无法在本次样本上重建时给出原因，不编造差值", () => {
  const old = report(72, true);
  const { engine, data } = report(55);
  for (const result of [
    analyzeDrivers(old.snapshot, old.rows, engine),
    analyzeDrivers(old.snapshot, [old.rows[0], { symbol: "BTC", weight: 0.28 }], engine, data),
    analyzeDrivers(old.snapshot, old.rows, engine, { ...data, returns: {} }),
    analyzeDrivers(old.snapshot, old.rows, engine, { ...data, stressReturns: {} }),
    analyzeDrivers(old.snapshot, old.rows, engine, { ...data, perAssetVol: {} }),
    analyzeDrivers(old.snapshot, old.rows, engine, { ...data, returns: {
      ...data.returns, AAPL: data.returns.AAPL.map(() => NaN),
    } }),
  ]) {
    expect(result.reason).toBeTruthy();
    expect(result.rows).toEqual([]);
  }
});
