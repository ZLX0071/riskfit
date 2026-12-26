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
    for (const name of ["VERCEL", "VERCEL_ENV", "VERCEL_URL", "RISKFIT_OFFLINE", "RISKFIT_LOCAL_AI"])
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
