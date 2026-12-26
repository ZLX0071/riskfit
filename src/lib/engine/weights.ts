// Slider units are basis points. Allocate residual units by largest remainder
// so the displayed controls add up to exactly 100%, even for thirds.
export const FULL = 10000;

function distribute(parts: number[], units: number, floor: number): number[] {
  const sum = parts.reduce((a, b) => a + b, 0);
  const quotas = parts.map(x => units * x / sum);
  const result = quotas.map(x => Math.max(floor, Math.floor(x)));
  let left = units - result.reduce((a, b) => a + b, 0);
  while (left !== 0) {
    const dir = Math.sign(left);
    let pick = -1;
    let best = -Infinity;
    quotas.forEach((quota, index) => {
      if (dir < 0 && result[index] <= floor) return;
      const gap = dir * (quota - result[index]);
      if (gap > best) { best = gap; pick = index; }
    });
    if (pick < 0) throw new Error("无法分配权重");
    result[pick] += dir;
    left -= dir;
  }
  return result;
}

export function displayUnits(weights: number[]) {
  return distribute(weights, FULL, 0);
}

export function adjustWeights(weights: number[], index: number, target: number): number[] {
  if (weights.length < 2 || weights.length > 8 || !weights.every(w => Number.isFinite(w) && w > 0 && w <= 1)
    || !Number.isInteger(index) || index < 0 || index >= weights.length || !Number.isFinite(target)) {
    throw new Error("权重无效");
  }
  const fixed = Math.min(maxWeightUnits(weights.length), Math.max(1, Math.round(target)));
  const others = distribute(weights.filter((_, i) => i !== index), FULL - fixed, 1);
  others.splice(index, 0, fixed);
  return others.map(x => x / FULL);
}

export function positionsFromWeights(rows: { symbol: string; weight: number }[], total?: number) {
  return rows.map(({ symbol, weight }) => ({ symbol, amountUsd: weight * (total ?? 1) }));
}

export function maxWeightUnits(count: number) {
  return FULL - count + 1;
}

// Parse decimal percent text directly into basis points, without rounding
// or silently clipping invalid manual entries to a slider endpoint.
export function parsePercent(raw: string, count: number): number | null {
  const value = raw.normalize("NFKC").trim().replace(/\s*%$/, "");
  if (!/^(?:\d{1,3}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const units = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return units >= 1 && units <= maxWeightUnits(count) ? units : null;
}
