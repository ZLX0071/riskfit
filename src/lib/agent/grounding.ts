// 轨迹溯源（trajectory grounding）：agent 报告里的每个数字必须能溯源到工具调用的返回。
// 与 src/lib/ai/validate.ts 同一方法论（白名单多精度对照），区别是白名单来源从「单个引擎输出」
// 扩展为「整条轨迹中所有工具结果」——评测对象从输出文本升级为工具调用轨迹。
// 白名单边界：所有第一方工具返回（成功结果 + 错误契约文案——二者都是确定性文本，允许如实转述）；
// 用户问题文本永不进白名单——防止钓鱼问题里的数字被「洗白」成报告数字。

import { collectNumbers, numberViolations, SAFE_NUMBERS } from "@/lib/ai/numbers";

export interface ToolResultRecord {
  ok: boolean; // 语义保留：成功=引擎数据；失败=第一方契约文案（两者都进白名单，见文件头）
  text: string; // 工具返回原文（JSON 字符串或契约错误文案）
}

/** 白名单 = 所有第一方工具返回（成功与失败契约文案，多精度形态）+ 安全数字；用户问题永不进白名单。 */
export function buildAllowlist(toolResults: ToolResultRecord[]): Set<string> {
  const allow = new Set(SAFE_NUMBERS);
  for (const r of toolResults) {
    // 未识别代码的错误会原样回显用户输入，不能当作第一方数字。
    if (!r.ok && r.text.includes("无法识别的代码")) continue;
    if (r.ok) {
      try {
        collectNumbers(JSON.parse(r.text), allow);
        continue;
      } catch {
        // 非 JSON 成功响应和错误契约都只按文本收集。
      }
    }
    collectNumbers(r.text, allow);
  }
  return allow;
}

/** 报告全文提取数字逐一对照。返回违规数字列表（空数组 = 通过）。 */
export function checkGrounding(reportText: string, allow: Set<string>): { ok: boolean; violations: string[] } {
  const violations = numberViolations(reportText, allow);
  return { ok: violations.length === 0, violations };
}
