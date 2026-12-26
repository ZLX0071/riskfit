import { normalizePositions } from "./api/positions";

export interface SharePosition {
  symbol: string;
  amountUsd: number;
}

export function encodePositions(positions: SharePosition[]): string {
  return positions.map((p) => `${p.symbol}:${p.amountUsd}`).join(",");
}

export function decodePositions(p: string | null): SharePosition[] | null {
  if (typeof p !== "string" || !p) return null;
  const rows = p.split(",").map((part) => {
    const [symbol, amount, ...extra] = part.split(":");
    return { symbol, amountUsd: extra.length ? null : amount?.replace(/e /i, "e+") };
  });
  const result = normalizePositions(rows);
  return result.ok ? result.positions.map(({ symbol, amountUsd }) => ({ symbol, amountUsd })) : null;
}
