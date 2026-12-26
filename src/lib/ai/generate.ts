// AI 叙事层：GLM/Qwen 等 OpenAI 兼容接口。计算与叙述分离（spec §6；决策日志 D-03）。
// 环境变量：AI_API_KEY（必填才走 LLM）、AI_BASE_URL（默认智谱 GLM）、AI_MODEL（默认 glm-4-flash）。

import type { AiReport, EngineOutput } from "@/lib/types";
import { buildPrompt } from "./prompt";
import { validateNumbers } from "./validate";

export { templateReport } from "./fallback";
import { templateReport } from "./fallback";

export interface GenerateOpts {
  fetchImpl?: typeof fetch;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  maxAttempts?: number;
  /** 预算熔断：true 时跳过 LLM 直接用模板（滥用防护，spec §7 安全补丁）。 */
  forceTemplate?: boolean;
}

export async function generateReport(engine: EngineOutput, opts: GenerateOpts = {}): Promise<AiReport> {
  if (opts.forceTemplate) return templateReport(engine);
  const apiKey = opts.apiKey ?? process.env.AI_API_KEY;
  if (!apiKey) return templateReport(engine); // 未配置 key：直接模板，报告永不空白

  const baseUrl = (opts.baseUrl ?? process.env.AI_BASE_URL ?? "https://open.bigmodel.cn/api/paas/v4").replace(/\/$/, "");
  const model = opts.model ?? process.env.AI_MODEL ?? "glm-4-flash";
  const fetchImpl = opts.fetchImpl ?? fetch;
  const { system, user } = buildPrompt(engine);
  const attempts = Math.min(opts.maxAttempts ?? 3, 3); // 首发 + 重试 ≤2
  // DashScope 的 qwen3+ 默认开思考模式：报告生成不需要，关闭以省时延与 token
  const extra: Record<string, unknown> =
    baseUrl.includes("dashscope") ? { enable_thinking: false } : {};

  const deadline = AbortSignal.timeout(30_000);
  for (let i = 0; i < attempts && !deadline.aborted; i++) {
    try {
      const res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        signal: deadline, // 首次及重试共享时间预算
        redirect: "error",
        body: JSON.stringify({
          model,
          temperature: 0.2,
          ...extra,
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
        }),
      });
      if (res.status >= 400 && res.status < 500) break; // 配置错误或限额，避免立即重复扣费
      if (!res.ok) throw new Error(`llm: HTTP ${res.status}`);
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      let content = data.choices?.[0]?.message?.content ?? "";
      content = content.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
      const parsed = JSON.parse(content) as Record<string, unknown>;
      const report: AiReport = {
        summary: typeof parsed.summary === "string" ? parsed.summary : "",
        riskPoints: Array.isArray(parsed.riskPoints) ? parsed.riskPoints : [],
        selfChecks: Array.isArray(parsed.selfChecks) ? parsed.selfChecks : [],
        source: "llm",
      };
      if (validateNumbers(report, engine)) return report;
    } catch {
      // 校验失败或请求失败：计入本次，重试
    }
  }
  return templateReport(engine);
}
