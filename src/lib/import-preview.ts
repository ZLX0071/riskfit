import { normalizeHoldingRows } from "./api/positions";

type Draft = { symbol: string; amountUsd: string | number };
export const template = "\uFEFF资产代码,美元市值\r\n0700.HK,4000\r\nAAPL,3500\r\nBTC,2500\r\n";

export async function readHoldingsFile(file: File): Promise<string> {
  if (!/\.(csv|tsv)$/i.test(file.name)) throw new Error("请选择 CSV 或 TSV 文件。Excel 工作簿请先另存为 UTF-8 CSV。");
  if (file.size > 65536) throw new Error("文件超过 64 KiB，请缩小后再试。");
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    if (text.includes("\0")) throw Error();
    return text;
  } catch {
    throw new Error("无法读取文件，请检查文件权限或另存为 UTF-8 编码。");
  }
}

// Only the incoming file's duplicate amounts are summed. Reapplying the same
// import must not inflate an existing holding or silently change its order.
export function previewChanges(current: Draft[], incoming: Draft[], replace: boolean) {
  const old = new Map(current.map(r => [r.symbol,r]));
  const updates = new Map(incoming.map(r => [r.symbol,r]));
  const next = replace ? incoming : [
    ...current.map(row => updates.get(row.symbol) ?? row),
    ...incoming.filter(row => !old.has(row.symbol)),
  ];
  const removed = replace ? current.filter(row => !updates.has(row.symbol)) : [];
  const changes = [...next,...removed].map(({symbol}) => ({
    symbol, before:old.get(symbol)?.amountUsd,
    after: next.find(row => row.symbol === symbol)?.amountUsd,
    action: !old.has(symbol) ? "新增" : updates.has(symbol) ? "更新" : replace ? "移除" : "保留",
  }));
  // Keep unfinished manual rows editable while validating the eventual limit.
  const check = normalizeHoldingRows(next.filter(r=>r.amountUsd !== ""));
  const error = next.length > 8 ? "合并后超过 8 项，请减少持仓或改用整组替换。"
    : !check.ok ? check.error : null;
  return { next, changes, error };
}
