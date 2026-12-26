import { describe, expect, test, vi, type Mock } from "vitest";
import { handleCheck, type CheckDeps } from "./check";
import type { PriceSeries } from "@/lib/types";

function genSeries(symbol: string): PriceSeries {
  const dates: string[] = [];
  const closes: number[] = [];
  let c = 100;
  for (let i = 0; i < 60; i++) {
    dates.push(new Date(Date.UTC(2025, 0, 6) + i * 86400000).toISOString().slice(0, 10));
    closes.push(c);
    c *= 1.001;
  }
  return { symbol, dates, closes };
}

function makeDeps(): CheckDeps & { resolveSeries: Mock; compose: Mock; generateReport: Mock } {
  const series = genSeries("X");
  return {
    resolveSeries: vi.fn().mockImplementation((asset, window) => {
      if (window === "y2008" && asset.type === "CRYPTO") throw new Error("no data");
      return Promise.resolve({ series: { ...series, symbol: asset.symbol }, mode: "live" as const });
    }),
    compose: vi.fn().mockImplementation((positions) => ({
      positions,
      metrics: { annualVol: 0.2, maxDrawdown: 0.25, var95Pct: 0.02, var95Usd: 2000, topWeight: 0.4, hhi: 0.3, avgPairwiseCorr: 0.1, benchmarkVolMultiple: { hsi: 1, spx: 1 } },
      correlation: { symbols: positions.map((p: { symbol: string }) => p.symbol), matrix: [] },
      scenarios: [],
      score: { total: 4, detail: [] },
      dataMode: "live" as const,
      generatedAt: "now",
    })),
    generateReport: vi.fn().mockResolvedValue({ summary: "s", riskPoints: ["1", "2", "3"], selfChecks: ["1", "2", "3"], source: "template" as const }),
  };
}

describe("handleCheck", () => {
  test("合法组合 → 200，含 engine 与 ai，重复 symbol 合并", async () => {
    const deps = makeDeps();
    const res = await handleCheck(
      { positions: [{ symbol: "0700.HK", amountUsd: 20000 }, { symbol: "0700.hk", amountUsd: 20000 }, { symbol: "aapl", amountUsd: 40000 }] },
      deps,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.engine.positions).toHaveLength(2); // 0700.HK 重复自动合并
    expect(body.engine.positions[0].amountUsd).toBe(40000);
    expect(body.ai.source).toBe("template");
    expect(deps.generateReport).toHaveBeenCalled();
  });

  test("少于 2 个持仓 → 400 中文错误", async () => {
    const res = await handleCheck({ positions: [{ symbol: "AAPL", amountUsd: 1000 }] }, makeDeps());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("至少");
  });

  test("超过 8 个持仓 → 400", async () => {
    const positions = Array.from({ length: 9 }, (_, i) => ({ symbol: ["AAPL", "MSFT", "NVDA", "TSLA", "AMZN", "GOOGL", "SPY", "0700.HK", "9988.HK"][i], amountUsd: 1000 }));
    const res = await handleCheck({ positions }, makeDeps());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("最多");
  });

  test("金额 ≤ 0 → 400", async () => {
    const res = await handleCheck(
      { positions: [{ symbol: "AAPL", amountUsd: 1000 }, { symbol: "MSFT", amountUsd: 0 }] },
      makeDeps(),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("金额");
  });

  test("未知代码 → 400", async () => {
    const res = await handleCheck(
      { positions: [{ symbol: "AAPL", amountUsd: 1000 }, { symbol: "FAKE", amountUsd: 1000 }] },
      makeDeps(),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("FAKE");
  });

  test("行情全部不可得 → 502 中文错误", async () => {
    const deps = makeDeps();
    deps.resolveSeries.mockRejectedValue(new Error("no data"));
    const res = await handleCheck(
      { positions: [{ symbol: "AAPL", amountUsd: 1000 }, { symbol: "MSFT", amountUsd: 1000 }] },
      deps,
    );
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain("暂不可用");
  });

  test("限流命中 → 429 中文错误（滥用防护）", async () => {
    const deps = makeDeps();
    deps.limiter = { allow: () => ({ ok: false as const, reason: "minute" as const }) };
    deps.ip = "1.2.3.4";
    const res = await handleCheck(
      { positions: [{ symbol: "AAPL", amountUsd: 1000 }, { symbol: "MSFT", amountUsd: 1000 }] },
      deps,
    );
    expect(res.status).toBe(429);
    expect((await res.json()).error).toContain("频繁");
  });

  test("AI 日预算耗尽 → 报告仍 200 但回退模板（不烧 key）", async () => {
    const deps = makeDeps();
    deps.aiBudget = { spend: () => false };
    const res = await handleCheck(
      { positions: [{ symbol: "AAPL", amountUsd: 1000 }, { symbol: "MSFT", amountUsd: 1000 }] },
      deps,
    );
    expect(res.status).toBe(200);
    expect(deps.generateReport).toHaveBeenCalledWith(expect.anything(), { forceTemplate: true });
    const body = await res.json();
    expect(body.ai.source).toBe("template");
  });

  test("预算正常时 generateReport 不带 forceTemplate", async () => {
    const deps = makeDeps();
    deps.aiBudget = { spend: () => true };
    await handleCheck(
      { positions: [{ symbol: "AAPL", amountUsd: 1000 }, { symbol: "MSFT", amountUsd: 1000 }] },
      deps,
    );
    expect(deps.generateReport).toHaveBeenCalledWith(expect.anything(), { forceTemplate: false });
  });
});

const pair = [{ symbol: "BTC", amountUsd: 1 }, { symbol: "AAPL", amountUsd: 2 }];

test.each([true, [1], "0x10", Number.MAX_VALUE])("异常金额在取数前拦截 %j", async (amount) => {
  const deps = makeDeps();
  const res = await handleCheck({ positions: [{ ...pair[0], amountUsd: amount as number }, pair[1]] }, deps);
  expect(res.status).toBe(400);
  expect(deps.resolveSeries).not.toHaveBeenCalled();
});

test("仅基准使用快照也标记演示", async () => {
  const deps = makeDeps();
  deps.resolveSeries.mockImplementation(({symbol}) => ({series: genSeries(symbol), mode: symbol === "^HSI" ? "snapshot" : "live"}));
  expect((await (await handleCheck({positions: pair}, deps)).json()).engine.dataMode).toBe("snapshot");
});

test("引擎拒绝不完整行情后停止生成报告", async () => {
  const deps = makeDeps();
  deps.compose.mockImplementation(() => { throw new Error("alignment"); });
  expect((await handleCheck({positions: pair}, deps)).status).toBe(502);
  expect(deps.generateReport).not.toHaveBeenCalled();
});

test("模拟样本独立返回，不进模型和卡片，JSON 往返可复算", async () => {
  const { composeFromSeries, simulate } = await import("@/lib/engine");
  const deps = { ...makeDeps(), compose: composeFromSeries };
  const { simulation, engine } = await (await handleCheck({ positions: pair }, deps)).json();
  expect(simulation.returns.BTC).toHaveLength(engine.sample.returns);
  expect(JSON.stringify(simulation)).not.toMatch(/amount|usd|positions|closes/i);
  expect(simulate(engine, simulation, [1 / 3, 2 / 3])).toEqual(engine);
  expect(deps.generateReport.mock.calls[0][0]).not.toHaveProperty("simulation");
  const card = await (await handleCheck({ positions: pair }, { ...deps, cardOnly: true })).json();
  expect(card).not.toHaveProperty("simulation");
  expect(card).not.toHaveProperty("attribution");
  expect(deps.generateReport).toHaveBeenCalledTimes(1);
});

test("复用已有压力日线，网页返回相对路径，卡片及模型不接收回放", async () => {
  const { composeFromSeries } = await import("@/lib/engine");
  const { loadSnapshot } = await import("@/lib/data/snapshots");
  const deps = { ...makeDeps(), compose: composeFromSeries };
  deps.resolveSeries.mockImplementation(({symbol}, window) => ({
    series: window === "metrics" ? genSeries(symbol) : loadSnapshot(symbol, window),
    mode: "snapshot",
  }));
  const { simulation, engine } = await (await handleCheck({ positions: pair }, deps)).json();
  expect(deps.resolveSeries).toHaveBeenCalledTimes(7);
  expect(simulation.replay.y2022.factors.BTC[0]).toBe(1);
  expect(simulation.replay.y2022.dates.at(-1)).toBe("2022-12-30");
  expect(simulation.replay.y2008.missing).toEqual(["BTC"]);
  expect(simulation.replay.y2008.factors.AAPL).toHaveLength(378);
  expect(JSON.stringify(simulation.replay)).not.toMatch(/amount|usd|positions|closes|weight/i);
  expect(engine).not.toHaveProperty("replay");
  expect(deps.generateReport.mock.calls[0][0]).not.toHaveProperty("replay");
  const card = await (await handleCheck({ positions: pair }, { ...deps, cardOnly: true })).json();
  expect(card).not.toHaveProperty("replay");
  expect(card).not.toHaveProperty("simulation");
  expect(deps.generateReport).toHaveBeenCalledTimes(1);
});
