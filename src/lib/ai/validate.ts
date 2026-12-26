// 数字校验：报告里出现的每个数字都必须能溯源到引擎输出（spec §6；决策日志 D-03）。

import type { AiReport, EngineOutput } from "@/lib/types";

import { collectNumbers, numberViolations, SAFE_NUMBERS } from "./numbers";
export { SAFE_NUMBERS } from "./numbers";

export function validateNumbers(report: AiReport, engine: EngineOutput): boolean {
  // 结构校验
  if (typeof report.summary !== "string" || report.summary.trim().length === 0) return false;
  if (!Array.isArray(report.riskPoints) || report.riskPoints.length !== 3) return false;
  if (!report.riskPoints.every((s) => typeof s === "string" && s.trim().length > 0)) return false;
  if (!Array.isArray(report.selfChecks) || report.selfChecks.length !== 3) return false;
  if (!report.selfChecks.every((s) => typeof s === "string" && s.trim().length > 0)) return false;

  // 数字白名单：引擎所有数字的多精度形态 + 引擎字符串中的数字（年份、代码）+ 安全数字
  const allow = new Set(SAFE_NUMBERS);
  // 波动归因专供引擎图表，不在模型输入内，禁止借其数字扩大白名单。
  const { attribution: _attribution, ...narrative } = engine;
  collectNumbers(narrative, allow);
  const fields = [report.summary, ...report.riskPoints, ...report.selfChecks];
  const prohibited = /买入|卖出|清仓|加仓|减仓|建议.{0,8}(止损|止盈)|最大可能亏损|总资产|持仓总额/;
  return fields.every(field => !prohibited.test(field.replace(/\s/g, "")) && numberViolations(field, allow).length === 0);
}
