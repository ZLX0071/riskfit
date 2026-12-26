import { afterEach, describe, expect, test, vi } from "vitest";
import { generateReport, templateReport } from "./generate";
import type { EngineOutput } from "@/lib/types";

const ENGINE: EngineOutput = {
  positions: [
    { symbol: "0700.HK", type: "HK", amountUsd: 40000 },
    { symbol: "BTC", type: "CRYPTO", amountUsd: 25000 },
  ],
  metrics: {
    annualVol: 0.214757,
    maxDrawdown: 0.2756,
    var95Pct: 0.0219,
    var95Usd: 2193,
    topWeight: 0.4,
    hhi: 0.345,
    avgPairwiseCorr: 0.103,
    benchmarkVolMultiple: { hsi: 0.93, spx: 1.33 },
  },
  correlation: { symbols: ["0700.HK", "BTC"], matrix: [[1, 0.2], [0.2, 1]] },
  scenarios: [
    { name: "2008级股灾", lossPct: 0.2062, lossUsd: 20616 },
    { name: "2022币灾", lossPct: 0.3598, lossUsd: 35980 },
    { name: "主导资产腰斩", lossPct: 0.2229, lossUsd: 22290 },
  ],
  score: {
    total: 3.9,
    detail: [
      { metric: "年化波动率", raw: 0.214757, score: 3.65, weight: 0.25 },
      { metric: "最大回撤", raw: 0.2756, score: 3.84, weight: 0.2 },
    ],
  },
  dataMode: "live",
  generatedAt: "2026-10-06T00:00:00Z",
};

afterEach(() => vi.restoreAllMocks());

function llmResponse(content: object) {
  return {
    ok: true,
    json: async () => ({ choices: [{ message: { content: JSON.stringify(content) } }] }),
  } as unknown as Response;
}

const VALID = {
  summary: "你的组合年化波动率约 21.48%，体质分 3.9/10。",
  riskPoints: ["年化波动率 21.48% 高于保守型组合。", "最大回撤 27.56% 提示历史上曾有明显亏损期。", "组合集中度 40.00% 偏高。"],
  selfChecks: ["你的现金储备能否扛住 27.56% 的回撤？", "第一大持仓 40.00% 是否超出你的承受意愿？", "若同时下跌，你会上移止损还是长期持有？"],
};

describe("templateReport", () => {
  test("确定性模板：数字来自引擎且含免责声明锚点", () => {
    const t = templateReport(ENGINE);
    expect(t.source).toBe("template");
    expect(t.summary).toContain("3.9");
    expect(t.riskPoints.length).toBe(3);
    expect(t.selfChecks.length).toBe(3);
    expect(validateTemplated(t, ENGINE)).toBe(true);
  });
});

// 模板数字必然来自引擎——用 validateNumbers 自证
import { validateNumbers } from "./validate";
function validateTemplated(t: { summary: string; riskPoints: string[]; selfChecks: string[] }, e: EngineOutput) {
  return validateNumbers({ ...t, source: "template" }, e);
}

describe("generateReport", () => {
  test("DashScope 端点：请求体带 enable_thinking:false（报告生成不需要思考模式）", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(llmResponse(VALID));
    await generateReport(ENGINE, { fetchImpl, apiKey: "k", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen3.7-plus" });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.enable_thinking).toBe(false);
  });

  test("其他端点（GLM）：请求体不带 enable_thinking", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(llmResponse(VALID));
    await generateReport(ENGINE, { fetchImpl, apiKey: "k", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-flash" });
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect("enable_thinking" in body).toBe(false);
  });

  test("首次编造数字→重试后合法 → source=llm 且恰调用 2 次", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(llmResponse({ ...VALID, summary: "年化波动率 99.9%，快逃。" }))
      .mockResolvedValueOnce(llmResponse(VALID));
    const r = await generateReport(ENGINE, { fetchImpl, apiKey: "k", baseUrl: "https://x", model: "m" });
    expect(r.source).toBe("llm");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  test("三次全编造 → 回退模板", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(llmResponse({ ...VALID, summary: "波动率 99.9%。" }));
    const r = await generateReport(ENGINE, { fetchImpl, apiKey: "k", baseUrl: "https://x", model: "m" });
    expect(r.source).toBe("template");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  test("无 API key → 直接模板，不发起请求", async () => {
    const fetchImpl = vi.fn();
    const r = await generateReport(ENGINE, { fetchImpl });
    expect(r.source).toBe("template");
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("LLM 返回非法 JSON → 计入失败并重试/回退", async () => {
    const bad = {
      ok: true,
      json: async () => ({ choices: [{ message: { content: "不是json{{" } }] }),
    } as unknown as Response;
    const fetchImpl = vi.fn().mockResolvedValue(bad);
    const r = await generateReport(ENGINE, { fetchImpl, apiKey: "k", baseUrl: "https://x", model: "m" });
    expect(r.source).toBe("template");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});

test("空白、非文本或越权数字均被拒绝，调用方也不能突破重试上限", async () => {
  const fetchImpl = vi.fn()
    .mockResolvedValueOnce(llmResponse({ ...VALID, riskPoints: ["  ", "A", "B"] }))
    .mockResolvedValueOnce(llmResponse({ ...VALID, summary: {} }))
    .mockResolvedValueOnce(llmResponse({ ...VALID, summary: "损失 ２ 万美元" }))
    .mockResolvedValue(llmResponse(VALID));
  const result = await generateReport(ENGINE, { apiKey: "k", fetchImpl, maxAttempts: 9 });
  expect(result.source).toBe("template");
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

test("DeepSeek 网关只接收标的和指标，拒绝授权时不重试", async () => {
  const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
  const report = await generateReport(ENGINE, {
    fetchImpl, apiKey: "test-only", baseUrl: "https://example.org/v1/", model: "deepseek-v4.1-flash",
  });
  expect(report.source).toBe("template");
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  const [url, request] = fetchImpl.mock.calls[0];
  expect(url).toBe("https://example.org/v1/chat/completions");
  expect(JSON.parse(request.body).model).toBe("deepseek-v4.1-flash");
  expect(request.body).not.toMatch(/amountUsd|lossUsd|var95Usd|40000|25000|2193|20616|35980|22290/);
  expect(request.body).toContain("0700.HK");
});

test("DeepSeek 4.1 请求结构化解读，异常数字仍被拒绝", async () => {
  const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    return Response.json({choices:[{message:{content:JSON.stringify({
      summary:"风险为987654321%", riskPoints:["甲","乙","丙"], selfChecks:["一","二","三"]
    })}}]});
  });
  const result = await generateReport(ENGINE, {apiKey:"test", model:"deepseek-v4.1-flash", fetchImpl, maxAttempts:1});
  expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))).toMatchObject({
    thinking:{type:"disabled"}, response_format:{type:"json_object"}
  });
  expect(result.source).toBe("template");
});

test("DeepSeek 多返回一项时只展示前三项并校验展示内容", async () => {
  const fetchImpl = async () => llmResponse({
    ...VALID, riskPoints: [...VALID.riskPoints, "额外说明"], selfChecks: [...VALID.selfChecks, "额外问题"],
  });
  const report = await generateReport(ENGINE, {apiKey:"test", model:"deepseek-v4.1-flash", fetchImpl});
  expect(report).toEqual({...VALID, source:"llm"});
});
