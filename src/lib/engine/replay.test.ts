import { expect, test } from "vitest";
import type { ReplayWindow } from "../types";
import { buildReplay } from "./replay";
import { maxDrawdown } from "./metrics";

const original = [{ symbol: "AAPL", weight: 0.75 }, { symbol: "MSFT", weight: 0.25 }];
const trial = [{ symbol: "MSFT", weight: 0.5 }, { symbol: "AAPL", weight: 0.5 }];
const windowData: ReplayWindow = {
  dates: ["2022-01-03", "2022-01-04", "2022-01-05", "2022-01-06"],
  factors: { AAPL: [1, 2, 1, 2], MSFT: [1, 1, 0.5, 1.5] },
  missing: [], modes: { AAPL: "snapshot", MSFT: "snapshot" },
};

test("按代码匹配并持有期初份额，每日只累计到该日的最大回撤", () => {
  const inputs = structuredClone([windowData, original, trial]);
  const { reason, points } = buildReplay(windowData, original, trial, false);
  expect(reason).toBeNull();
  const a = [1, 1.75, 0.875, 1.875], b = [1, 1.5, 0.75, 1.75];
  expect(points).toEqual(windowData.dates.map((date, i) => ({
    date, original: a[i] - 1, trial: b[i] - 1,
    originalDrawdown: maxDrawdown(a.slice(0, i + 1)), trialDrawdown: maxDrawdown(b.slice(0, i + 1)),
  })));
  expect([windowData, original, trial]).toEqual(inputs);
});

test("缺失权重需明确许可才保持不变，不把其余权重放大，全缺失禁用", () => {
  const partial = { ...windowData, missing: ["MSFT"], factors: { AAPL: windowData.factors.AAPL } };
  const blocked = buildReplay(partial, original, trial, false);
  expect(blocked).toMatchObject({ originalMissing: 0.25, trialMissing: 0.5, points: [] });
  expect(blocked.reason).toBeTruthy();
  const result = buildReplay(partial, original, trial, true);
  expect(result.points[1]).toMatchObject({ original: 0.75, trial: 0.5 });
  expect(result.points[2].originalDrawdown).toBeCloseTo(0.75 / 1.75);
  expect(result.points[2].trialDrawdown).toBeCloseTo(0.5 / 1.5);
  const none = buildReplay({ ...partial, missing: ["AAPL", "MSFT"], factors: {} }, original, trial, true);
  expect(none.points).toEqual([]);
  expect(none.reason).toBeTruthy();
});

test("失配、异常、时间逆序或共同日不足时不保留残缺曲线", () => {
  for (const patch of [
    { dates: [] }, { dates: ["2022-01-03"] }, { dates: windowData.dates.slice().reverse() },
    { dates: [...windowData.dates.slice(0, 3), "2022-02-30"] },
    { missing: ["AAPL"] }, { missing: ["BTC"] },
    ...[[1], [2, 1, 1, 1], [1, 1, 1, NaN], [1, 1, 0, 1]].map(AAPL =>
      ({ factors: { ...windowData.factors, AAPL } })),
  ]) {
    const result = buildReplay({ ...windowData, ...patch }, original, trial, true);
    expect(result.points).toEqual([]);
    expect(result.reason).toBeTruthy();
  }
  for (const bad of [[trial[1], trial[1]], [original[0], trial[0]], [trial[0], { symbol: "BTC", weight: 0.5 }]])
    expect(buildReplay(windowData, original, bad, true).points).toEqual([]);
});
