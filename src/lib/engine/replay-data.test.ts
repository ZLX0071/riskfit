import { expect, test } from "vitest";
import { replayWindow } from "./replay-data";
import { loadSnapshot } from "../data/snapshots";

function daily(symbol: string, keep = (_i: number) => true) {
  const days = Array.from({ length: 365 }, (_, i) => i).filter(keep);
  return {
    mode: "cache" as const,
    series: {
      symbol,
      dates: days.map(i => new Date(Date.UTC(2022, 0, 1 + i)).toISOString().slice(0, 10)),
      closes: days.map(i => 500 + i),
    },
  };
}

test("按严格共同日期归一，不以各自首日为基期，不向前填价", () => {
  const data = replayWindow(["BTC","AAPL"], "y2022", {
    BTC: daily("BTCUSDT"), AAPL: { ...daily("AAPL", i => i >= 2 && i !== 7), mode: "snapshot" },
  });
  expect(data.dates[0]).toBe("2022-01-03");
  expect(data.dates).not.toContain("2022-01-08");
  expect(data.factors.BTC[0]).toBe(1);
  expect(data.factors.BTC[1]).toBe(503/502);
  expect(data.factors.AAPL).toEqual(data.factors.BTC);
  expect(data.modes).toEqual({BTC:"cache", AAPL:"snapshot"});
});

test("无报价、上市晚、停牌过久、日期异常、无效价格均排除", () => {
  const data = daily("BTC");
  for (const excluded of [
    daily("BTC", i => i > 10), daily("BTC", i => i < 330),
    daily("BTC", i => i < 60 || i > 90),
    ...["2021-12-31", "2022-01-02", "bad"].map(s => ({
      ...data, series: { ...data.series, dates: [s, ...data.series.dates.slice(1)] },
    })),
    ...[NaN, 0, -1].map(n => ({
      ...data, series: { ...data.series, closes: [n, ...data.series.closes.slice(1)] },
    })),
  ]) {
    const result = replayWindow(["BTC","ETH"], "y2022", { BTC: excluded });
    expect(result).toEqual({dates:[], factors:{}, modes:{}, missing:["BTC","ETH"]});
  }
});

test("有效标的的交集过少时禁用回放", () => {
  const result = replayWindow(["A","B"], "y2022", {
    A: daily("A", i => i % 2 === 0), B: daily("B", i => i % 2 === 1),
  });
  expect(result.dates).toEqual([]);
  expect(result.factors).toEqual({});
});

test("金融危机只使用对应窗口快照，不向缺失标的填入 2022 序列", () => {
  const result = replayWindow(["BTC","AAPL","0700.HK"], "y2008", {
    BTC: {series:loadSnapshot("BTC","y2022")!,mode:"snapshot"},
    AAPL: {series:loadSnapshot("AAPL","y2008")!,mode:"snapshot"},
    "0700.HK": {series:loadSnapshot("0700.HK","y2008")!,mode:"snapshot"},
  });
  expect(result.dates[0]).toBe("2007-10-02");
  expect(result.dates.at(-1)).toBe("2009-03-31");
  expect(result.missing).toEqual(["BTC"]);
  expect(result.factors).not.toHaveProperty("BTC");
});
