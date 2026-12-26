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

  const deepseek = /^deepseek-v4\.1(?:-|$)/i.test(model);
  const instructions = deepseek
    ? system + "\n本次采用定性解读。数值已由图表展示，不写任何数字、百分比、序号或含数字的代码。不提任何指数名称或代码，使用中文资产类别。只评述数据支持的事实，禁止推断单项资产的波动贡献。riskPoints 和 selfChecks 各严格三条。直接返回 JSON 对象。"
    : system;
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
          ...(deepseek ? { thinking: { type: "disabled" }, response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: instructions },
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
        riskPoints: Array.isArray(parsed.riskPoints) ? parsed.riskPoints.slice(0, deepseek ? 3 : undefined) : [],
        selfChecks: Array.isArray(parsed.selfChecks) ? parsed.selfChecks.slice(0, deepseek ? 3 : undefined) : [],
        source: "llm",
      };
      if (validateNumbers(report, engine)) return report;
    } catch {
      // 校验失败或请求失败：计入本次，重试
    }
  }
  return templateReport(engine);
}
