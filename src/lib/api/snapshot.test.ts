import { test, expect } from "vitest";
import { ASSET_CATALOG } from "../assets";
import { loadSnapshot } from "../data/snapshots";
import { composeFromSeries } from "../engine";
import { templateReport } from "../ai/fallback";
import { validateNumbers } from "../ai/validate";
import { gatherEngineInputs } from "./engine-inputs";

test("全部目录资产的有序双持仓快照均可生成可校验报告", async () => {
  for (const first of ASSET_CATALOG) {
    for (const second of ASSET_CATALOG) {
      if (first === second) continue;
      const pair = [first, second].map(({symbol, type}, i) => ({symbol, type, amountUsd: i ? 200 : 300}));
      const inputs = await gatherEngineInputs(pair, async ({symbol}, window) => {
        const series = loadSnapshot(symbol, window);
        if (!series) throw new Error("missing snapshot");
        return {series, mode: "snapshot"};
      });
      const engine = composeFromSeries(pair, inputs.seriesBySymbol, inputs.benchmarks, inputs.stressReturns);
      expect(validateNumbers(templateReport(engine), engine), first.symbol + "/" + second.symbol).toBe(true);
      expect(engine.score.detail.every(d => d.score >= 1 && d.score <= 10)).toBe(true);
      expect(engine.scenarios.every(s => s.lossPct >= 0 && s.lossPct <= 1)).toBe(true);
    }
  }
});
