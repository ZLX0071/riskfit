import type { PriceSeries, ReplayWindow } from "../types";

export type Crisis = "y2008" | "y2022";
export type ReplaySources = Record<Crisis, Record<string, {
  series: PriceSeries;
  mode: ReplayWindow["modes"][string];
}>>;

const day = 86400000;
const bounds = {
  y2008: ["2007-10-01", "2009-03-31"],
  y2022: ["2022-01-01", "2022-12-31"],
};

// Allow holidays at either end, but not a partial listing or long data outage.
// Apply the same coverage check again after intersecting exchange calendars.
function covers(dates: string[], window: Crisis): boolean {
  const [first, last] = bounds[window].map(Date.parse);
  if (dates.length < (last - first) / (2 * day)) return false;
  let prev = first - day;
  for (const date of dates) {
    const t = Date.parse(date);
    if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== date ||
        t <= prev || t > last || t - prev > 14 * day) return false;
    prev = t;
  }
  return Date.parse(dates[0]) - first <= 7 * day && last - prev <= 7 * day;
}

export function replayWindow(symbols: string[], window: Crisis, sources: ReplaySources[Crisis]): ReplayWindow {
  const missing: string[] = [];
  const prices = new Map<string, Map<string, number>>();
  for (const symbol of symbols) {
    const series = sources[symbol]?.series;
    if (!series || !Array.isArray(series.dates) || !Array.isArray(series.closes) ||
        series.closes.length !== series.dates.length || !covers(series.dates, window) ||
        !series.closes.every(x => Number.isFinite(x) && x > 0)) {
      missing.push(symbol);
      continue;
    }
    prices.set(symbol, new Map(series.dates.map((date, i) => [date, series.closes[i]])));
  }

  const empty: ReplayWindow = { dates: [], factors: {}, modes: {}, missing };
  const [first, ...others] = prices.values();
  if (!first) return empty;
  const dates = [...first.keys()].filter(date => others.every(p => p.has(date)));
  if (!covers(dates, window)) return empty;
  const factors: ReplayWindow["factors"] = {};
  const modes: ReplayWindow["modes"] = {};
  for (const [symbol, values] of prices) {
    const base = values.get(dates[0])!;
    const path = dates.map(date => values.get(date)! / base);
    if (!path.every(x => Number.isFinite(x) && x > 0)) return empty;
    factors[symbol] = path;
    modes[symbol] = sources[symbol].mode;
  }
  return { dates, factors, missing, modes };
}
