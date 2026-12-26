import { expect, test } from "vitest";
import { POST } from "./route";

test("仅同主机来源通过来源校验，异常 JSON 返回 400", async () => {
  const request = (origin: string) => new Request("http://localhost:3000/api/check", {
    method: "POST", headers: { host: "localhost:3000", origin }, body: "{",
  });
  expect((await POST(request("https://other.vercel.app"))).status).toBe(403);
  expect((await POST(request("http://localhost:3000"))).status).toBe(400);
});

test("离线体验只读快照且不访问行情商和模型", async () => {
  const { vi } = await import("vitest");
  const fetchSpy = vi.fn().mockRejectedValue(new Error("unexpected request"));
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubEnv("RISKFIT_OFFLINE", "1");
  vi.stubEnv("AI_API_KEY", "demo");
  try {
    const response = await POST(new Request("http://localhost/api/check", {
      method: "POST", body: JSON.stringify({ positions: [
        { symbol: "AAPL", amountUsd: 10 }, { symbol: "BTC", amountUsd: 20 },
      ] }),
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({engine: {dataMode: "snapshot"}, ai: {source: "template"}});
    expect(fetchSpy).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

test("离线重复体验不会消耗在线额度，未知标的给出 400", async () => {
  const { vi } = await import("vitest");
  vi.stubEnv("RISKFIT_OFFLINE", "1");
  const request = (symbol: string) => new Request("http://localhost/api/check", {
    method: "POST", body: JSON.stringify({ positions: [
      { symbol, amountUsd: 10 }, { symbol: "BTC", amountUsd: 20 },
    ] }),
  });
  try {
    for (let i=0; i<7; i++) expect((await POST(request("AAPL"))).status).toBe(200);
    expect((await POST(request("UNKNOWN"))).status).toBe(400);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("托管预览和生产即使误配真机开关也不接通付费模型", async () => {
  const { vi } = await import("vitest");
  const { allowLocalInference } = await import("@/lib/api/model-policy");
  const request = (host: string, origin = "http://" + host) =>
    new Request("http://localhost/api/check", {headers: {host, origin}});
  try {
    for (const name of ["VERCEL", "VERCEL_ENV", "VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_TARGET_ENV", "VERCEL_DEPLOYMENT_ID", "RISKFIT_OFFLINE", "RISKFIT_LOCAL_AI"])
      vi.stubEnv(name, undefined);
    vi.stubEnv("AI_API_KEY", "test-only");
    expect(allowLocalInference(request("localhost"))).toBe(false);
    vi.stubEnv("RISKFIT_LOCAL_AI", "1");
    expect(allowLocalInference(request("127.0.0.1:3472"))).toBe(true);
    expect(allowLocalInference(request("localhost", "https://other.example"))).toBe(false);
    expect(allowLocalInference(request("localhost.example"))).toBe(false);
    for (const tier of ["preview","production"]) {
      vi.stubEnv("VERCEL_ENV", tier);
      expect(allowLocalInference(request("localhost"))).toBe(false);
    }
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("VERCEL", "1");
    expect(allowLocalInference(request("127.0.0.1"))).toBe(false);
  } finally { vi.unstubAllEnvs(); }
});

test("旧分享投影不包含原始或推算金额、叙述、持仓参数", async () => {
  const { vi } = await import("vitest");
  vi.stubEnv("RISKFIT_OFFLINE", "1");
  const network = vi.fn().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", network);
  try {
    const res = await POST(new Request("http://localhost/api/check", {
      method: "POST",
      body: JSON.stringify({ view: "card", positions: [
        { symbol: "AAPL", amountUsd: 76543.21 }, { symbol: "BTC", amountUsd: 23456.78 },
      ] }),
    }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const card = await res.json();
    expect(Object.keys(card).sort()).toEqual(["dataMode", "generatedAt", "holdings", "rows", "sample", "score", "shareUrl"]);
    expect(card.shareUrl).toBe("https://riskfit-liard.vercel.app/check");
    expect(JSON.stringify(card)).not.toMatch(/76543|23456|Usd|\$|[?#]/);
    expect(network).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

test("误配开关及测试密钥时，公开域、预览、转发和卡片仅走规则", async () => {
  const { vi } = await import("vitest");
  const requests: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    requests.push(String(url));
    throw new Error("simulated offline");
  }));
  for (const name of ["VERCEL", "VERCEL_URL", "VERCEL_ENV", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL",
    "VERCEL_TARGET_ENV", "VERCEL_DEPLOYMENT_ID", "RISKFIT_OFFLINE"]) vi.stubEnv(name, undefined);
  vi.stubEnv("RISKFIT_LOCAL_AI", "1");
  vi.stubEnv("AI_API_KEY", "test-only");
  vi.stubEnv("AI_BASE_URL", "https://model.invalid");
  const local = "127.0.0.1:3472";
  const cases: [string, Record<string, string>, string?, string?][] = [
    ["riskfit-liard.vercel.app", {host: "riskfit-liard.vercel.app"}],
    ["public.example", {host: local}],
    [local, {host: local, "x-forwarded-host": "preview.example"}],
    [local, {host: local, "x-forwarded-for": "192.0.2.1"}],
    [local, {host: local, forwarded: "for=192.0.2.1"}],
    [local, {host: local}, "VERCEL_ENV", "preview"],
    [local, {host: local}, "VERCEL_ENV", "production"],
    [local, {host: local}, "VERCEL_BRANCH_URL", "preview.example"],
    [local, {host: local}, "VERCEL_PROJECT_PRODUCTION_URL", "production.example"],
    [local, {host: local}, "VERCEL_URL", "public.example"],
    [local, {host: local}, "card"],
  ];
  try {
    for (const [i, [address, headers, flag, value]] of cases.entries()) {
      if (flag && flag !== "card") vi.stubEnv(flag, value);
      // Start each case with an empty in-memory limiter.
      vi.resetModules();
      const { POST: check } = await import("./route");
      const res = await check(new Request("http://" + address + "/api/check", {
        method: "POST", headers: { ...headers, "x-real-ip": "127.0.0.1" },
        body: JSON.stringify({ view: flag === "card" ? "card" : undefined, positions: [
          { symbol: "AAPL", amountUsd: 10 }, { symbol: "BTC", amountUsd: 20 },
        ] }),
      }));
      expect(res.headers.get("X-RiskFit-Mode"), String(i)).toBe("rules-only");
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject(flag === "card" ? { dataMode: "snapshot" } : { ai: {source: "template"} });
      if (flag && flag !== "card") vi.stubEnv(flag, undefined);
    }
    expect(requests.some(url => url.includes("model.invalid"))).toBe(false);
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});

test("只按权重恢复时不生成美元解读，模拟数据不进入卡片", async () => {
  const { vi } = await import("vitest");
  vi.stubEnv("RISKFIT_OFFLINE","1");
  try {
    const check = (view: string) => POST(new Request("http://localhost/api/check", {
      method: "POST", body: JSON.stringify({view,positions:[
        {symbol:"BTC",amountUsd:0.4},{symbol:"AAPL",amountUsd:0.6}
      ]})
    })).then(res=>res.json());
    const report = await check("weights");
    expect(report.simulation.sample).toEqual(report.engine.sample);
    expect(JSON.stringify(report.ai)).not.toMatch(/\$|美元/);
    expect(await check("card")).not.toHaveProperty("simulation");
  } finally {
    vi.unstubAllEnvs();
  }
});
