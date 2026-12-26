import type { PriceSeries } from "@/lib/types";
import snapshotJson from "./snapshots.json";

// 结构：{ [symbol]: { metrics: PriceSeries, y2008?: PriceSeries, y2022: PriceSeries } }
// Task 11 用 scripts/generate-snapshots.ts 重新生成全量数据。
const DATA = snapshotJson as Record<string, Record<string, PriceSeries | undefined>>;

export function loadSnapshot(symbol: string, window: "metrics" | "y2008" | "y2022"): PriceSeries | undefined {
  const series = DATA[symbol]?.[window];
  // 老版 Binance 快照包含下一年首日，按与实时请求一致的边界裁剪。
  if (window === "y2022" && series?.dates.at(-1) === "2023-01-01") {
    return { ...series, dates: series.dates.slice(0, -1), closes: series.closes.slice(0, -1) };
  }
  return series;
}
