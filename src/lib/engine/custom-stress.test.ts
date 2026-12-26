import { expect, test } from "vitest";
import { customStress, parseShock, signedShock, displayedDifference, shockExplanation } from "./custom-stress";

test("涨跌幅按百分数输入，精确转换为有符号整数基点", () => {
  for (const [text, units] of [
    ["−100%", -10000], ["＋１００．００％", 10000], ["-29.99", -2999],
    [" －０．０１％ ", -1], ["0", 0], [".5", 50], ["+3.04%", 304],
  ] as const) expect(parseShock(text), text).toBe(units);
});

test("非法输入不截断、不补零、不自动钳制到边界", () => {
  for (const text of ["", " ", "+", "−", "%", "--1", "1%%", "1 2", "2e1", "NaN",
    "Infinity", "10美元", "0.001", "-0.001", "100.01", "−100.01%"]) {
    expect(parseShock(text), text).toBeNull();
  }
});

const original = [{ symbol: "AAPL", weight: 0.75 }, { symbol: "BTC", weight: 0.25 }];
const trial = [{ symbol: "BTC", weight: 0.5 }, { symbol: "AAPL", weight: 0.5 }];

test("同一冲击按代码匹配两组权重，正负贡献相抵，差值为模拟减原组合", () => {
  const shocks = { AAPL: -1000, BTC: 3000 };
  const copy = structuredClone([original, trial, shocks]);
  const result = customStress(original, trial, shocks)!;
  expect(result.original).toBeCloseTo(0, 12);
  expect(result.trial).toBeCloseTo(10, 12);
  expect(result.difference).toBeCloseTo(10, 12);
  expect(result.rows).toHaveLength(2);
  expect(result.rows.find(r => r.symbol === "AAPL")).toMatchObject({ original: -7.5, trial: -5 });
  expect(result.rows.find(r => r.symbol === "BTC")).toMatchObject({ original: 7.5, trial: 15 });
  expect([original, trial, shocks]).toEqual(copy);
});

test("全跌、全涨与零冲击不因调权而改变组合结果", () => {
  for (const units of [-10000, 0, 10000]) {
    const result = customStress(original, trial, { BTC: units, AAPL: units })!;
    expect(result.original).toBeCloseTo(units / 100, 12);
    expect(result.trial).toBeCloseTo(units / 100, 12);
    expect(result.difference).toBeCloseTo(0, 12);
  }
});

test("保留未舍入权重，亏损和负差值不归零", () => {
  const thirds = [{ symbol: "BTC", weight: 1/3 }, { symbol: "AAPL", weight: 2/3 }];
  const result = customStress(thirds, trial, { BTC: -10000, AAPL: 0 })!;
  expect(result.original).toBeCloseTo(-100/3, 12);
  expect(result.trial).toBeCloseTo(-50, 12);
  expect(result.difference).toBeCloseTo(-50/3, 12);
});

test("缺失冲击、非法基点、权重总和错误及标的错配均拒绝试算", () => {
  const shocks = { AAPL: 500, BTC: -1000 };
  expect(customStress(original, trial, { BTC: 0 })).toBeNull();
  for (const BTC of [NaN, Infinity, 2.5, -10001, 10001]) {
    expect(customStress(original, trial, { ...shocks, BTC })).toBeNull();
  }
  for (const invalid of [
    [], [trial[0], trial[0]], [trial[0], original[0]],
    [trial[0], { symbol: "ETH", weight: 0.5 }],
    [trial[0], { symbol: "AAPL", weight: NaN }],
  ]) {
    expect(customStress(original, invalid, shocks)).toBeNull();
    expect(customStress(invalid, trial, shocks)).toBeNull();
  }
});

test("显示结果对称舍入，差值与方向解释一致，避免负零", () => {
  expect(signedShock(-0.004)).toBe("0.00");
  expect(signedShock(1.005)).toBe("+1.01");
  expect(signedShock(-1.005)).toBe("-1.01");
  expect(displayedDifference(-1.005, 1.005)).toBe("+2.02");
  expect(shockExplanation(-0.004,0.004)).toContain("相同");
  expect(shockExplanation(-15,-12)).toContain("跌幅较小");
  expect(shockExplanation(1,-1)).toContain("模拟组合下跌");
  expect(shockExplanation(0,1)).toContain("原组合持平");
});
