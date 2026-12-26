import { describe, expect, test } from "vitest";
import { alignSeries } from "./alignment";
import type { PriceSeries } from "@/lib/types";

function s(symbol: string, dates: string[], closes: number[]): PriceSeries {
  return { symbol, dates, closes };
}

const stock = s(
  "AAPL",
  ["2025-10-06", "2025-10-07", "2025-10-08", "2025-10-09", "2025-10-10"],
  [100, 102, 101, 103, 104],
);
const crypto = s(
  "BTC",
  [
    "2025-10-04",
    "2025-10-05",
    "2025-10-06",
    "2025-10-07",
    "2025-10-08",
    "2025-10-09",
    "2025-10-10",
  ],
  [50000, 50500, 51000, 52000, 51500, 53000, 54000],
);

describe("alignSeries", () => {
  test("股票+crypto：以股票交易日历为基准，crypto 前向填充，收益率有限", () => {
    const r = alignSeries([stock, crypto], new Set(["BTC"]));
    expect(r.dates).toEqual([
      "2025-10-06",
      "2025-10-07",
      "2025-10-08",
      "2025-10-09",
      "2025-10-10",
    ]);
    expect(r.returns["AAPL"]).toHaveLength(4);
    expect(r.returns["BTC"]).toHaveLength(4);
    // returns[i] = 对齐日历上第 i+1 天相对第 i 天
    expect(r.returns["AAPL"][0]).toBeCloseTo(0.02, 10);
    // 对齐后 BTC：10-06→51000（自身价），首个收益 = 10-07 的 52000 / 51000 - 1
    expect(r.returns["BTC"][0]).toBeCloseTo(52000 / 51000 - 1, 10);
    // 10-08 的 51500 / 10-07 的 52000 - 1（前向填充未污染，10-08 有自身报价）
    expect(r.returns["BTC"][1]).toBeCloseTo(51500 / 52000 - 1, 10);
    for (const arr of [r.returns["AAPL"], r.returns["BTC"]]) {
      for (const v of arr) expect(Number.isFinite(v)).toBe(true);
    }
  });

  test("纯 crypto 组合：以 crypto 日历为基准", () => {
    const eth = s(
      "ETH",
      ["2025-10-04", "2025-10-05", "2025-10-06", "2025-10-07"],
      [3000, 3100, 3050, 3200],
    );
    const r = alignSeries([crypto, eth], new Set(["BTC", "ETH"]));
    expect(r.dates).toEqual([
      "2025-10-04",
      "2025-10-05",
      "2025-10-06",
      "2025-10-07",
    ]);
    expect(r.returns["ETH"]).toHaveLength(3);
  });

  test("crypto 晚于股票起始：早于其首个报价的日期被裁掉", () => {
    const lateCrypto = s("BTC", ["2025-10-08", "2025-10-09", "2025-10-10"], [50000, 51000, 52000]);
    const r = alignSeries([stock, lateCrypto], new Set(["BTC"]));
    expect(r.dates).toEqual(["2025-10-08", "2025-10-09", "2025-10-10"]);
  });

  test("两序列无共同日期 → 抛 no common dates", () => {
    const a = s("X", ["2025-01-01", "2025-01-02"], [1, 2]);
    const b = s("Y", ["2025-02-01", "2025-02-02"], [1, 2]);
    expect(() => alignSeries([a, b])).toThrow("no common dates");
  });
});

test("只填补内部空洞，不把过期快照外推到最新股票日期", () => {
  const stale = s("BTC", ["2025-10-06", "2025-10-08"], [100, 150]);
  const result = alignSeries([stock, stale], new Set(["BTC"]));
  expect(result.dates).toEqual(stock.dates.slice(0, 3));
  expect(result.returns.BTC).toEqual([0, 0.5]);
});
