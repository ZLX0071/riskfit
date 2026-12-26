type Weight = { symbol: string; weight: number };

// Parse user-entered percentage points into whole basis points, never clamp.
export function parseShock(text: string): number | null {
  const raw = text.normalize("NFKC").trim().replace(/^−/, "-").replace(/\s*%$/, "");
  if (!/^[+-]?(?:\d{1,3}(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.replace(/^[+-]/, "").split(".");
  const units = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (units > 10000) return null;
  return units && raw.startsWith("-") ? -units : units;
}

function valid(rows: Weight[]) {
  return rows.length >= 2 && rows.length <= 8 &&
    rows.every(r => r.symbol && Number.isFinite(r.weight) && r.weight > 0 && r.weight < 1) &&
    new Set(rows.map(r => r.symbol)).size === rows.length &&
    Math.abs(rows.reduce((sum,r) => sum + r.weight, 0) - 1) <= 1e-10;
}

// Signed returns in percent. Contributions and differences are percentage points.
export function customStress(original: Weight[], trial: Weight[], shocks: Record<string, number>) {
  if (!valid(original) || !valid(trial) || original.length !== trial.length ||
      Object.keys(shocks).length !== original.length) return null;
  const weights = new Map(trial.map(r => [r.symbol, r.weight]));
  const rows = [];
  let a = 0, b = 0;
  for (const { symbol, weight } of original) {
    const next = weights.get(symbol);
    const units = shocks[symbol];
    if (next === undefined || !Object.prototype.hasOwnProperty.call(shocks, symbol) ||
        !Number.isInteger(units) || Math.abs(units) > 10000) return null;
    const row = { symbol, original: weight * units / 100, trial: next * units / 100 };
    a += row.original;
    b += row.trial;
    rows.push(row);
  }
  return { original: a, trial: b, difference: b - a, rows };
}

function rounded(value: number) {
  // Round half away from zero, including floating point noise near a half unit.
  return Math.sign(value) * Math.round(Math.abs(value) * 100 + 1e-10);
}

export function signedShock(value: number) {
  const units = rounded(value);
  return (units > 0 ? "+" : "") + (units / 100).toFixed(2);
}

export function displayedDifference(original: number, trial: number) {
  return signedShock((rounded(trial) - rounded(original)) / 100);
}

export function shockExplanation(original: number, trial: number) {
  const a = rounded(original), b = rounded(trial);
  if (a === b) return "按显示精度，两组涨跌幅相同。";
  if (a < 0 && b > 0) return "此情景下，原组合下跌，模拟组合上涨。";
  if (a > 0 && b < 0) return "此情景下，原组合上涨，模拟组合下跌。";
  if (!a) return b > 0 ? "原组合持平，模拟组合上涨。" : "原组合持平，模拟组合下跌。";
  if (!b) return a > 0 ? "原组合上涨，模拟组合持平。" : "原组合下跌，模拟组合持平。";
  if (a < 0) return b > a ? "两组均下跌，模拟组合跌幅较小。" : "两组均下跌，模拟组合跌幅较大。";
  return b > a ? "两组均上涨，模拟组合涨幅较大。" : "两组均上涨，模拟组合涨幅较小。";
}
