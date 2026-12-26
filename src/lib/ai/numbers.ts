// Web 报告与工具轨迹共用。裸数字兼容旧白名单，带单位的引用必须另有同单位证据。
export const SAFE_NUMBERS = new Set(["1", "2", "3", "10", "30", "95", "100"]);
const ratios = new Set(["annualVol", "maxDrawdown", "var95Pct", "topWeight", "lossPct", "weight"]);
const digits = /\d+(?:,\d{3})*(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

function normalized(text: string) {
  return text.normalize("NFKC").replace(/−/g, "-");
}

export function collectNumbers(value: unknown, allow: Set<string>, field = ""): void {
  if (typeof value === "number" && Number.isFinite(value)) {
    const usd = field.endsWith("Usd");
    const precision = Math.abs(value) < 1 ? 4 : 2;
    for (let dp = 0; dp <= precision; dp++) {
      const raw = value.toFixed(dp);
      allow.add(raw);
      if (usd) allow.add("$" + raw);
      if (ratios.has(field)) {
        const percent = (value * 100).toFixed(dp);
        allow.add(percent);
        allow.add(percent + "%");
      }
    }
    if (usd && value !== 0 && Number.isInteger(value / 10000)) {
      allow.add(String(value / 10000));
      allow.add(value / 10000 + "万");
    }
  } else if (typeof value === "string") {
    for (const m of normalized(value).matchAll(digits)) allow.add(m[0].replace(/,/g, ""));
  } else if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, allow, field);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) collectNumbers(item, allow, key);
  }
}

export function numberViolations(text: string, allow: Set<string>): string[] {
  const violations: string[] = [];
  const input = normalized(text);
  for (const m of input.matchAll(digits)) {
    const before = input.slice(0, m.index).trimEnd();
    const after = input.slice(m.index + m[0].length).trimStart();
    // 日期和范围中的连字符不作为负号。
    const sign = /(?:^|[^\d])-$/.test(before) ? "-" : "";
    const n = sign + m[0].replace(/,/g, "");
    let key = n;
    if (/^[万亿千百]/.test(after)) key += after[0];
    else if (after.startsWith("%")) {
      if (n === "95" && /VaR\s*\(?$/i.test(before)) continue;
      key += "%";
    } else if (/(?:\$|USD)\s*-?$/i.test(before) || /^(?:美元|美金|USD)/i.test(after)) {
      key = "$" + n;
    }
    if (!allow.has(key)) violations.push(n);
  }
  return violations;
}
