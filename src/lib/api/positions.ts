// 持仓输入校验 + 归一：web API（/api/check）与 MCP 工具共用同一输入契约（spec §7）。
// 错误文案是产品契约的一部分：改这里要同步 check.test.ts / tools.test.ts / 面试手册口径。

import type { Position } from "@/lib/types";
import { findAsset } from "@/lib/assets";

export type NormalizeResult =
  | { ok: true; positions: Position[] }
  | { ok: false; error: string };

export function normalizePositions(raw: unknown): NormalizeResult {
  const result = normalizeHoldingRows(raw);
  if (result.ok && result.positions.length < 2) return { ok: false, error: "至少需要 2 个持仓才能做组合体检" };
  return result;
}

// 编辑中的持仓允许为空或仅有一项；提交体检时仍由 normalizePositions 限制下限。
export function normalizeHoldingRows(raw: unknown): NormalizeResult {
  const list = Array.isArray(raw) ? raw : [];
  const merged = new Map<string, Position>();
  let total = 0;
  for (const p of list) {
    const item = p as { symbol?: unknown; amountUsd?: unknown } | null;
    const symbol = typeof item?.symbol === "string" ? item.symbol.trim() : "";
    const asset = findAsset(symbol);
    if (!asset) return { ok: false, error: `存在无法识别的代码：${symbol || "空"}（请从预置资产中选择）` };
    const rawAmount = item?.amountUsd;
    const amount = typeof rawAmount === "number" ? rawAmount :
      typeof rawAmount === "string" && /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(rawAmount.trim())
        ? Number(rawAmount) : NaN;
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: `金额必须大于 0：${asset.symbol}` };
    total += amount;
    if (total > Number.MAX_SAFE_INTEGER) return { ok: false, error: "金额过大，请检查美元市值" };
    const prev = merged.get(asset.symbol);
    merged.set(asset.symbol, {
      symbol: asset.symbol,
      type: asset.type,
      amountUsd: (prev?.amountUsd ?? 0) + amount,
    });
  }
  const positions = [...merged.values()];
  if (positions.length > 8) return { ok: false, error: "最多支持 8 个持仓" };
  return { ok: true, positions };
}
