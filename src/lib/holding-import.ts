import { decimalSum } from "./engine/decimal";
import { normalizeHoldingRows } from "./api/positions";

interface ImportResult {
  rows: { symbol: string; amountUsd: number }[];
  errors: { line: number; message: string }[];
  duplicates: string[];
}

// A holding occupies one physical line. Never reinterpret an extra CSV column
// as a thousands group, or silently accept the remainder of a quoted record.
function columns(raw: string, separator: string): string[] | null {
  const fields: string[] = [];
  let index = 0;
  while (fields.length < 2) {
    let value = "";
    while (raw[index] === " ") index++;
    if (raw[index] === '"') {
      index++;
      while (index < raw.length) {
        if (raw[index] !== '"') value += raw[index++];
        else if (raw[index + 1] === '"') { value += '"'; index += 2; }
        else break;
      }
      if (raw[index] !== '"') return null;
      index++;
      while (raw[index] === " ") index++;
    } else {
      while (index < raw.length && raw[index] !== separator) {
        if (raw[index] === '"') return null;
        value += raw[index++];
      }
    }
    fields.push(value.trim());
    if (index === raw.length) return fields.length === 2 ? fields : null;
    if (raw[index++] !== separator) return null;
  }
  return null;
}

export function parseHoldings(text: string): ImportResult {
  const errors: ImportResult["errors"] = [];
  const fail = (line: number, message: string): ImportResult =>
    ({ rows: [], errors: [...errors, { line, message }], duplicates: [] });
  if (text.length > 65536 || new TextEncoder().encode(text).length > 65536)
    return fail(1, "内容超过 64 KiB，请拆分后导入。");

  const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
  const pending: { symbol: string; amountUsd: string; line: number }[] = [];
  let separator = "";
  let count = 0;
  for (const [i, raw] of lines.entries()) {
    if (!raw.trim() && !raw.includes("\t")) continue;
    const line = i + 1;
    const first = !separator;
    if (first) separator = raw.includes("\t") ? "\t" : ",";
    const pair = separator === "," && raw.includes("\t") ? null : columns(raw, separator);
    if (first && pair && /^(symbol|资产代码|代码)$/i.test(pair[0]) &&
        /^(amountUsd|美元市值|市值\s*[（(]USD[)）])$/i.test(pair[1])) continue;
    if (++count > 200) return fail(line, "最多导入 200 行数据，请拆分后导入。");
    if (!pair) {
      errors.push({ line, message: "请检查两列、引号和分隔符。CSV 千分位金额需要双引号。" });
      continue;
    }
    const [symbol, value] = pair;
    if (/^[=+@-]/.test(symbol) || /^[=+@]/.test(value)) {
      errors.push({ line, message: "不支持公式，请粘贴纯数值。" });
      continue;
    }
    const amount = value.replace(/^(?:USD|\$)\s*/i, "");
    if (!/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)$/.test(amount)) {
      errors.push({ line, message: "请输入大于 0 的美元市值，不支持其他币种或百分比。" });
      continue;
    }
    const row = { symbol, amountUsd: amount.replace(/,/g, ""), line };
    const validated = normalizeHoldingRows([row]);
    if (!validated.ok) {
      // The shared contract echoes unknown codes; file cells can contain unrelated private text.
      errors.push({ line, message: validated.error.startsWith("存在无法识别的代码")
        ? "无法识别资产代码，请从目录选择。" : validated.error });
      continue;
    }
    pending.push({ ...row, symbol: validated.positions[0].symbol });
  }
  if (errors.length) return { rows: [], errors, duplicates: [] };
  if (!pending.length) return fail(1, "没有持仓数据，请填写资产代码和美元市值。");
  const result = normalizeHoldingRows(pending);
  if (!result.ok) {
    // Only locate the first offending prefix on the error path.
    for (let i = 1; i < pending.length; i++) {
      const prefix = normalizeHoldingRows(pending.slice(0, i + 1));
      if (!prefix.ok) return fail(pending[i].line, prefix.error);
    }
    return fail(1, result.error);
  }
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { symbol } of pending) {
    if (seen.has(symbol)) duplicates.add(symbol);
    seen.add(symbol);
  }
  return {
    rows: result.positions.map(({ symbol, amountUsd }) => ({
      symbol, amountUsd: duplicates.has(symbol)
        ? decimalSum(pending.filter(row => row.symbol === symbol).map(row => row.amountUsd))
        : amountUsd,
    })),
    errors, duplicates: [...duplicates],
  };
}
